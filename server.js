const http=require('http'),fs=require('fs'),path=require('path');
const env=fs.readFileSync(__dirname+'/.env','utf8');
const KEY=((env.match(/TWELVE_KEY=(.+)/)||[])[1]||'').trim();
const PAIRS=['EUR/USD','EUR/JPY','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','EUR/GBP','GBP/JPY'];
const cache={};
async function candles(p){
 const c=cache[p];if(c&&Date.now()-c.at<10000)return c.data;
 const u='https://api.twelvedata.com/time_series?symbol='+encodeURIComponent(p)+'&interval=1min&outputsize=60&timezone=UTC&apikey='+KEY;
 const r=await fetch(u),j=await r.json();
 if(j.status==='error'||!j.values)throw new Error(j.message||'no data');
 const data=j.values.reverse().map(v=>({t:Date.parse(v.datetime.replace(' ','T')+'Z'),o:+v.open,h:+v.high,l:+v.low,c:+v.close}));
 cache[p]={at:Date.now(),data};return data;
}
function lastClose(){const d=new Date();let t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),22,0,0));while(t.getUTCDay()!==5||t>d)t.setUTCDate(t.getUTCDate()-1);return t}
const fcache={};
async function frozen(p){const c=fcache[p];if(c&&Date.now()-c.at<6*3600000)return c.data;const e=new Date(lastClose().getTime()-60000).toISOString().slice(0,19).replace('T',' ');const u='https://api.twelvedata.com/time_series?symbol='+encodeURIComponent(p)+'&interval=1min&outputsize=60&timezone=UTC&end_date='+encodeURIComponent(e)+'&apikey='+KEY;const r=await fetch(u),j=await r.json();if(j.status==='error'||!j.values)throw new Error(j.message||'no data');const data=j.values.reverse().map(v=>({t:Date.parse(v.datetime.replace(' ','T')+'Z'),o:+v.open,h:+v.high,l:+v.low,c:+v.close}));fcache[p]={at:Date.now(),data};return data}
const crypto=require('crypto');
const DBF=__dirname+'/data.json';
let db={users:{},secret:'',config:{sessions:[{start:'11:00',len:30,max:10},{start:'15:00',len:30,max:10},{start:'20:00',len:30,max:10}]}};
try{const o=JSON.parse(fs.readFileSync(DBF,'utf8'));if(o.users)db.users=o.users;if(o.secret)db.secret=o.secret;if(o.config&&o.config.sessions)db.config=o.config}catch(e){}
if(!db.secret)db.secret=crypto.randomBytes(32).toString('hex');
function save(){fs.writeFileSync(DBF+'.tmp',JSON.stringify(db));fs.renameSync(DBF+'.tmp',DBF)}
save();
const OWNER=((env.match(/OWNER_PASS=(.+)/)||[])[1]||'').trim();
const OWNEREMAIL=((env.match(/OWNER_EMAIL=(.+)/)||[])[1]||'').trim().toLowerCase();
let TRK=null;
import('./tracker.mjs').then(function(m){TRK=m;return import('./feed.mjs')}).then(function(f){f.startFeed()}).catch(function(e){console.log('strategy load fail',e.message)});
const OL={};
function obad(ip){return (OL[ip]||[]).filter(t=>Date.now()-t<86400000).length>=5}
function ofail(ip){OL[ip]=(OL[ip]||[]).filter(t=>Date.now()-t<86400000).concat(Date.now())}
const IPLOCK=false;
function sign(x){return crypto.createHmac('sha256',db.secret).update(x).digest('hex')}
function mkTok(k,id,exp,did){const b=k+'|'+id+'|'+exp+'|'+did;return Buffer.from(b).toString('base64url')+'.'+sign(b)}
function chkTok(t){try{if(!t)return null;const i=t.indexOf('.');const b=Buffer.from(t.slice(0,i),'base64url').toString();const sg=t.slice(i+1),ex=sign(b);if(sg.length!==ex.length||!crypto.timingSafeEqual(Buffer.from(sg),Buffer.from(ex)))return null;const a=b.split('|');if(Date.now()>+a[2])return null;return{kind:a[0],id:a[1],exp:+a[2],did:a[3]}}catch(err){return null}}
function cookie(req,n){const m=(req.headers.cookie||'').match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?m[1]:''}
function nph(x){let d=String(x||'').replace(/\D/g,'');if(d.startsWith('0092'))d=d.slice(2);if(d.startsWith('92')&&d.length===12)d='0'+d.slice(2);return d}
function safeEq(a,b){const h=x=>crypto.createHash('sha256').update(String(x)).digest();return crypto.timingSafeEqual(h(a),h(b))}
const RL={};
function rlbad(ip){return (RL[ip]||[]).filter(t=>Date.now()-t<86400000).length>=7}
function rlfail(ip){RL[ip]=(RL[ip]||[]).filter(t=>Date.now()-t<86400000).concat(Date.now())}
function genKey5(){for(;;){const b=crypto.randomBytes(5);let k='';for(let i=0;i<5;i++)k+=(b[i]%10);if(k[0]==='0')continue;if(/(\d)\1\1/.test(k))continue;if(new Set(k).size<4)continue;let up=0,dn=0;for(let i=1;i<5;i++){const d=+k[i]-+k[i-1];if(d===1)up++;if(d===-1)dn++}if(up>=3||dn>=3)continue;return k}}
function genKey(){return genKey5()}
function genKeyOld(){const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',b=crypto.randomBytes(12);let k='';for(let i=0;i<12;i++)k+=A[b[i]%A.length];return k.slice(0,4)+'-'+k.slice(4,8)+'-'+k.slice(8)}
function body(req){return new Promise(r=>{let d='';req.on('data',c=>{d+=c;if(d.length>20000)req.destroy()});req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(err){r({})}})})}
function userOf(req,ip){const t=chkTok(cookie(req,'bt'));if(!t||t.kind!=='u')return null;const u=db.users[t.id];if(!u||u.blocked||Date.now()>u.exp||u.did!==t.did)return null;if(IPLOCK&&u.ip&&u.ip!==ip)return null;return{phone:t.id,u:u}}
async function bt(req,res,u){
 res.setHeader('X-Robots-Tag','noindex, nofollow');
 const p=u.pathname,_ra=req.socket.remoteAddress||'',ip=((_ra==='127.0.0.1'||_ra==='::1'||_ra==='::ffff:127.0.0.1')&&req.headers['x-real-ip'])?String(req.headers['x-real-ip']):_ra;
 const J=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o));return true};
 if(p==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain'});res.end('User-agent: *\nDisallow: /\n');return true}
 if(p==='/owner'){try{const h=fs.readFileSync(__dirname+'/owner.html');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(h)}catch(err){res.writeHead(404);res.end('no')}return true}
 if(p.startsWith('/owner/api/')){
  const a=p.slice(11);
  if(a==='login'&&req.method==='POST'){
   if(!OWNER)return J(503,{error:'OWNER_PASS not set in .env'});
   if(rlbad(ip))return J(429,{error:'Too many tries. Wait 10 minutes.'});
   const b=await body(req);
   if(obad(ip))return J(429,{error:'5 wrong tries. Blocked for 24 hours.'});if(OWNEREMAIL&&safeEq(String(b.email||'').trim().toLowerCase(),OWNEREMAIL)&&safeEq(b.pass||'',OWNER)){res.setHeader('Set-Cookie','bo='+mkTok('o','owner',Date.now()+12*3600000,'x')+'; Path=/owner; HttpOnly; SameSite=Strict; Max-Age=43200');return J(200,{ok:true})}
   ofail(ip);return J(401,{error:'Wrong email or password'});
  }
  const o=chkTok(cookie(req,'bo'));
  if(!o||o.kind!=='o')return J(401,{error:'login'});
  if(a==='stats'&&req.method==='GET')return J(200,TRK?TRK.getStats():{});
    if(a==='resume'&&req.method==='POST'){if(TRK)TRK.resumeBot();return J(200,{ok:true})}
    if(a==='users'){
   const q=nph(u.searchParams.get('q')||'');
   const list=Object.keys(db.users).filter(k=>!q||k.includes(q)).map(k=>{const v=db.users[k];return{phone:k,key:v.key,exp:v.exp,blocked:!!v.blocked,dev:!!v.did,lastIp:v.lastIp||'',created:v.created||0}}).sort((x,y)=>y.created-x.created).slice(0,50);
   return J(200,{users:list});
  }
  if(a==='config'&&req.method==='GET')return J(200,db.config);
  const b=await body(req),ph=nph(b.phone);
  if(a==='gen'){
   if(ph.length<7||ph.length>15)return J(400,{error:'Invalid number'});
   const days=Math.min(Math.max(+b.days||30,1),365),key=genKey(),exp=Date.now()+days*86400000;
   db.users[ph]={key:key,exp:exp,did:'',ip:'',lastIp:'',blocked:false,created:Date.now()};
   save();return J(200,{phone:ph,key:key,exp:exp});
  }
  if(a==='block'){if(!db.users[ph])return J(404,{error:'Not found'});db.users[ph].blocked=!!b.blocked;save();return J(200,{ok:true})}
  if(a==='reset'){if(!db.users[ph])return J(404,{error:'Not found'});db.users[ph].did='';db.users[ph].ip='';save();return J(200,{ok:true})}
  if(a==='del'){delete db.users[ph];save();return J(200,{ok:true})}
  if(a==='config'){
   const S=Array.isArray(b.sessions)?b.sessions:[];
   const out=S.slice(0,12).map(s=>({start:String(s.start||''),len:Math.round(+s.len),max:Math.round(+s.max)})).filter(s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start)&&s.len>=1&&s.len<=480&&s.max>=1&&s.max<=200);
   if(!out.length)return J(400,{error:'Add at least one valid session'});
   db.config={sessions:out};save();return J(200,{ok:true});
  }
  return J(404,{error:'no'});
 }
 if(p==='/api/login'&&req.method==='POST'){
  if(rlbad(ip))return J(429,{error:'Too many wrong tries. Blocked for 24 hours.'});
  const b=await body(req),ph=nph(b.phone),k=String(b.key||'').toUpperCase().replace(/[^A-Z0-9]/g,''),d=String(b.did||''),x=db.users[ph];
  if(!x||!safeEq(String(x.key).replace(/-/g,''),k)){rlfail(ip);return J(401,{error:'Wrong number or key'})}
  if(x.blocked)return J(403,{error:'Access blocked. Contact admin.'});
  if(Date.now()>x.exp)return J(403,{error:'Key expired. Contact admin for a new key.'});
  if(!/^[a-f0-9]{32}$/.test(d))return J(400,{error:'Device id missing. Reload the page.'});
  if(!x.did){x.did=d;x.ip=ip}
  else if(x.did!==d)return J(403,{error:'This number is active on another device. Contact admin.'});
  else if(IPLOCK&&x.ip!==ip)return J(403,{error:'Network changed. Contact admin.'});
  x.lastIp=ip;x.last=Date.now();save();
  res.setHeader('Set-Cookie','bt='+mkTok('u',ph,x.exp,d)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+Math.floor((x.exp-Date.now())/1000));
  return J(200,{ok:true});
 }
 if(p.startsWith('/api/')){
  const me=userOf(req,ip);
  if(!me)return J(401,{error:'login'});
  if(p==='/api/me')return J(200,{ok:true,phone:me.phone,exp:me.u.exp});
  if(p==='/api/config')return J(200,db.config);
  if(p==='/api/signals')return J(200,{session:TRK?TRK.getSessionInfo():{live:false},signals:TRK?TRK.getPublicSignals():[]});
  if(p==='/api/watch')return J(200,TRK?TRK.getPublicWatch():[]);
 }
 return false;
}

function mktClosed(){const d=new Date(),w=d.getUTCDay(),h=d.getUTCHours();return w===6||(w===5&&h>=22)||(w===0&&h<22)}
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 if(await bt(req,res,u))return;
 if(u.pathname==='/api/candles'){
  const p=u.searchParams.get('pair');
  if(!PAIRS.includes(p)){res.writeHead(400);return res.end('bad pair')}
  if(mktClosed()){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({pair:p,closed:true,candles:await frozen(p).catch(()=>[])}))}
  try{const d=await candles(p);res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({pair:p,candles:d}))}
  catch(e){res.writeHead(502,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}))}
  return}
 if(u.pathname==='/api/pairs'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(PAIRS))}
 const f=path.join(__dirname,'public',u.pathname==='/'?'index.html':u.pathname);
 if(!f.startsWith(path.join(__dirname,'public'))||!fs.existsSync(f)){res.writeHead(404);return res.end('not found')}
 res.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html':'text/plain'});res.end(fs.readFileSync(f));
}).listen(3100,'0.0.0.0',()=>console.log('Baloch up',KEY?'key ok':'NO KEY'));
