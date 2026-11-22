import fs from "fs";
import { onNewCandle, currentSession } from "./tracker.mjs";

const env = fs.readFileSync("/opt/baloch/.env", "utf8");
const KEY = ((env.match(/TWELVE_KEY=(.+)/) || [])[1] || "").trim();
const PAIRS = ["EUR/USD", "GBP/USD", "USD/JPY", "EUR/JPY", "GBP/JPY", "AUD/USD", "USD/CAD"];
const hist = {};
const loading = {};

function mktClosed(d = new Date()) {
  const w = d.getUTCDay(), h = d.getUTCHours();
  return w === 6 || (w === 5 && h >= 22) || (w === 0 && h < 22);
}

async function fetchCandles(p, size) {
  const u = "https://api.twelvedata.com/time_series?symbol=" + encodeURIComponent(p) +
    "&interval=1min&outputsize=" + size + "&timezone=UTC&apikey=" + KEY;
  const r = await fetch(u), j = await r.json();
  if (j.status === "error" || !j.values) throw new Error(j.message || "no data");
  return j.values.reverse().map(v => ({
    time: Math.floor(Date.parse(v.datetime.replace(" ", "T") + "Z") / 1000),
    open: +v.open, high: +v.high, low: +v.low, close: +v.close,
  }));
}

function closedOnly(c) {
  const nowSec = Math.floor(Date.now() / 1000);
  return c.filter(x => x.time + 60 <= nowSec);
}

async function loadHistory(p) {
  if (loading[p]) return;
  loading[p] = true;
  try {
    hist[p] = closedOnly(await fetchCandles(p, 600));
    console.log("feed: history ok", p, hist[p].length);
  } catch (e) { console.log("feed: history fail", p, e.message); }
  loading[p] = false;
}

async function tick(p) {
  try {
    if (!hist[p] || !hist[p].length) return loadHistory(p);
    const fresh = closedOnly(await fetchCandles(p, 3));
    const lastT = hist[p][hist[p].length - 1].time;
    const add = fresh.filter(x => x.time > lastT);
    if (!add.length) return;
    hist[p].push(...add);
    if (hist[p].length > 700) hist[p] = hist[p].slice(-650);
    onNewCandle(p.replace("/", ""), hist[p]);
  } catch (e) { console.log("feed: tick fail", p, e.message); }
}

export function startFeed() {
  if (!KEY) { console.log("feed: TWELVE_KEY نہیں ملی"); return; }
  setInterval(async () => {
    if (mktClosed()) return;
    const soon = currentSession(Date.now() + 120000);
    const now = currentSession();
    if (!now && !soon) return;
    if (!now && soon) {
      for (const p of PAIRS) if (!hist[p]) { await loadHistory(p); await new Promise(r => setTimeout(r, 8000)); }
      return;
    }
    for (const p of PAIRS) { tick(p); await new Promise(r => setTimeout(r, 150)); }
  }, 60000);
  console.log("feed: started", PAIRS.length, "pairs");
}
