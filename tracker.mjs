import fs from "fs";
import { scanSymbol } from "./strategies.mjs";

const FILE = "/opt/baloch/trades.json";
const SESSION_LIMIT = 10;
const MAX_LOSS_STREAK = 5;
const OFF = 5 * 3600; // PKT
const SESS = [
  { s: 11 * 3600, len: 30 * 60 },
  { s: 15 * 3600, len: 30 * 60 },
  { s: 20 * 3600, len: 30 * 60 },
];

let db = {};
try { db = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) { db = {}; }
db.open ||= []; db.closed ||= []; db.sessions ||= {}; db.seen ||= {}; db.stopped ||= false;
const save = () => {
  const keys = Object.keys(db.seen);
  if (keys.length > 2000) keys.slice(0, keys.length - 1000).forEach(k => delete db.seen[k]);
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(db));
  fs.renameSync(FILE + ".tmp", FILE);
};

export function currentSession(nowMs = Date.now()) {
  const t = Math.floor(nowMs / 1000) + OFF;
  const day = Math.floor(t / 86400), sec = t % 86400;
  for (let i = 0; i < SESS.length; i++)
    if (sec >= SESS[i].s && sec < SESS[i].s + SESS[i].len) return { id: day + "-" + (i + 1), idx: i + 1 };
  return null;
}

export const isStopped = () => db.stopped;
export function resumeBot() { db.stopped = false; save(); }

function lossStreak(sid) {
  let n = 0;
  for (let i = db.closed.length - 1; i >= 0; i--) {
    if (sid && db.closed[i].sessionId !== sid) break;
    if (db.closed[i].result === "LOSS") n++;
    else if (db.closed[i].result === "WIN") break;
  }
  return n;
}

const watchBook = {};
const sigBook = {};
export const getPublicWatch = () => Object.values(watchBook).flat();
export const getPublicSignals = () => Object.values(sigBook).filter(s => Date.now() < s.until);

export function onNewCandle(symbol, candles1m) {
  const last = candles1m[candles1m.length - 1];
  const now = last.time + 60;

  db.open = db.open.filter(t => {
    if (t.symbol !== symbol || now < t.expiry) return true;
    t.exit = last.close;
    const diff = t.signal === "UP" ? t.exit - t.entry : t.entry - t.exit;
    t.result = diff > 0 ? "WIN" : diff < 0 ? "LOSS" : "DRAW";
    db.closed.push(t);
    return false;
  });
  if (db.closed.length > 3000) db.closed = db.closed.slice(-2000);

  const sess = currentSession();
  if (sess && lossStreak(sess.id) >= MAX_LOSS_STREAK) db.stoppedSid = sess.id;
  if (!sess || db.stoppedSid === sess.id) { watchBook[symbol] = []; save(); return; }

  const { watch, best } = scanSymbol(symbol, candles1m);
  watchBook[symbol] = watch;

  const used = db.sessions[sess.id] || 0;
  if (best && used < SESSION_LIMIT && !db.open.some(t => t.symbol === symbol)) {
    const key = symbol + "-" + best.tf + "-" + best.candleTime;
    if (!db.seen[key]) {
      db.seen[key] = 1;
      db.sessions[sess.id] = used + 1;
      db.open.push({ id: Date.now(), sessionId: sess.id, symbol, tf: best.tf, signal: best.signal, entry: best.entry, openTime: now, expiry: now + best.tf * 60 });
      sigBook[symbol] = { symbol, tf: best.tf, signal: best.signal, time: now, until: (now + 60) * 1000, idx: sess.idx, n: used + 1 };
    }
  }
  save();
}

export function getSessionInfo() {
  const s = currentSession();
  return s ? { live: true, idx: s.idx, used: db.sessions[s.id] || 0, max: SESSION_LIMIT, stoppedId: db.stoppedSid || "" } : { live: false, stoppedId: db.stoppedSid || "" };
}

function todayStats() {
  const dk = Math.floor((Date.now() / 1000 + OFF) / 86400);
  const td = db.closed.filter(t => Math.floor((t.openTime + OFF) / 86400) === dk);
  return {
    date: new Date(Date.now() + OFF * 1000).toISOString().slice(0, 10),
    total: td.length,
    wins: td.filter(t => t.result === "WIN").length,
    losses: td.filter(t => t.result === "LOSS").length,
  };
}

export function getStats() {
  const w = db.closed.filter(t => t.result === "WIN").length;
  const l = db.closed.filter(t => t.result === "LOSS").length;
  const d = db.closed.filter(t => t.result === "DRAW").length;
  return {
    total: db.closed.length, wins: w, losses: l, draws: d,
    winRate: w + l ? +((w / (w + l)) * 100).toFixed(1) : 0,
    stopped: db.stopped, lossStreak: lossStreak(),
    open: db.open.length,
    today: todayStats(),
    last20: db.closed.slice(-20).reverse(),
  };
}
