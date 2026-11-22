export const TIMEFRAMES = [1, 2, 5];

export function toTF(c1, n) {
  if (n === 1) return c1;
  const sec = n * 60, buckets = new Map();
  for (const c of c1) {
    const k = Math.floor(c.time / sec) * sec;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(c);
  }
  const out = [];
  for (const [k, g] of buckets) {
    if (g.length < n) continue;
    out.push({ time: k, open: g[0].open, high: Math.max(...g.map(x => x.high)), low: Math.min(...g.map(x => x.low)), close: g[g.length - 1].close });
  }
  return out;
}

function atr(c, p = 14) {
  const s = c.slice(-p - 1);
  let sum = 0;
  for (let i = 1; i < s.length; i++)
    sum += Math.max(s[i].high - s[i].low, Math.abs(s[i].high - s[i - 1].close), Math.abs(s[i].low - s[i - 1].close));
  return sum / Math.max(1, s.length - 1);
}

function swings(c, k = 3) {
  const H = [], L = [];
  for (let i = k; i < c.length - k; i++) {
    const w = c.slice(i - k, i + k + 1);
    if (c[i].high === Math.max(...w.map(x => x.high))) H.push({ i, p: c[i].high });
    if (c[i].low === Math.min(...w.map(x => x.low))) L.push({ i, p: c[i].low });
  }
  return { H, L };
}

function gapOpen(c, a) {
  for (let j = c.length - 3; j < c.length; j++) {
    const p = c[j - 1], q = c[j];
    if (!p || !q) continue;
    if (Math.abs(q.open - p.close) > 0.3 * a) {
      const filled = c.slice(j).some(x => x.low <= p.close && x.high >= p.close);
      if (!filled) return true;
    }
  }
  return false;
}

function pastWorked(c, level, a, minRangeATR, dir) {
  const { H, L } = swings(c);
  let worked = 0, tested = 0;
  const end = c.length - 6;
  for (let s = 1; s < H.length && s < L.length; s++) {
    const h = H[s], l = L[s];
    if (h.i >= end || l.i >= end) continue;
    const isDown = h.i < l.i, isUp = l.i < h.i;
    if ((dir === "DOWN" && !isDown) || (dir === "UP" && !isUp)) continue;
    const range = h.p - l.p;
    if (range < a * minRangeATR) continue;
    const lv = dir === "DOWN" ? l.p + range * level : h.p - range * level;
    const from = Math.max(h.i, l.i) + 1;
    for (let j = from; j < Math.min(from + 25, end); j++) {
      const k = c[j];
      const touch = dir === "DOWN" ? k.high >= lv - 0.1 * a : k.low <= lv + 0.1 * a;
      if (!touch) continue;
      tested++;
      const rej = dir === "DOWN" ? (k.close < lv && k.close < k.open) : (k.close > lv && k.close > k.open);
      const after = c[j + 1];
      if (rej && after && (dir === "DOWN" ? after.close < k.close : after.close > k.close)) worked++;
      break;
    }
  }
  return { worked, tested };
}

export function fib78(c, { level = 0.78, tol = 0.35, minRangeATR = 1.5, minWick = 0.25, minPastWorked = 1 } = {}) {
  const NONE = reason => ({ state: "NONE", reason });
  if (c.length < 60) return NONE("کینڈلز کم ہیں");
  const a = atr(c), last = c[c.length - 1];
  const { H, L } = swings(c);
  if (H.length < 2 || L.length < 2) return NONE("سوئنگ نہیں ملا");
  const h0 = H[H.length - 2], h1 = H[H.length - 1];
  const l0 = L[L.length - 2], l1 = L[L.length - 1];
  const down = h1.p < h0.p && l1.p < l0.p && h1.i < l1.i;
  const up = h1.p > h0.p && l1.p > l0.p && l1.i < h1.i;
  if (!down && !up) return NONE("ٹرینڈ واضح نہیں");
  const range = h1.p - l1.p;
  if (range < a * minRangeATR) return NONE("رینج چھوٹی");
  const dir = down ? "DOWN" : "UP";
  const lv = down ? l1.p + range * level : h1.p - range * level;
  const snr = down
    ? L.slice(0, -1).some(s => s.p > l1.p && Math.abs(s.p - lv) <= tol * a)
    : H.slice(0, -1).some(s => s.p < h1.p && Math.abs(s.p - lv) <= tol * a);
  const past = pastWorked(c, level, a, minRangeATR, dir);
  if (!snr && past.worked < minPastWorked) return NONE("اس لیول پر پہلے کام نہیں کیا");
  if (gapOpen(c, a)) return { state: "WATCH", signal: dir, level: lv, reason: "گیپ فِل کا انتظار" };
  const cr = last.high - last.low || 1e-9;
  const bonus = Math.min(range / a, 5) / 5 + (snr ? 0.3 : 0) + Math.min(past.worked, 3) * 0.1;
  if (down) {
    if (last.high >= h1.p) return NONE("پچھلا ہائی ٹوٹ گیا");
    if (last.high < lv - 0.6 * a) return NONE("لیول دور ہے");
    if (last.close > lv) return NONE("لیول ٹوٹ گیا");
    const wick = (last.high - Math.max(last.open, last.close)) / cr;
    if (last.high >= lv - 0.1 * a && last.close < last.open && wick >= minWick)
      return { state: "SIGNAL", signal: "DOWN", entry: last.close, level: lv, snr, score: wick + bonus, candleTime: last.time };
    return { state: "WATCH", signal: "DOWN", level: lv, reason: "لیول کے قریب" };
  } else {
    if (last.low <= l1.p) return NONE("پچھلا لو ٹوٹ گیا");
    if (last.low > lv + 0.6 * a) return NONE("لیول دور ہے");
    if (last.close < lv) return NONE("لیول ٹوٹ گیا");
    const wick = (Math.min(last.open, last.close) - last.low) / cr;
    if (last.low <= lv + 0.1 * a && last.close > last.open && wick >= minWick)
      return { state: "SIGNAL", signal: "UP", entry: last.close, level: lv, snr, score: wick + bonus, candleTime: last.time };
    return { state: "WATCH", signal: "UP", level: lv, reason: "لیول کے قریب" };
  }
}

export function backtest(c1, tf) {
  const c = toTF(c1, tf);
  let w = 0, l = 0;
  for (let i = 60; i < c.length - 1; i++) {
    const r = fib78(c.slice(0, i + 1));
    if (r.state !== "SIGNAL") continue;
    const d = r.signal === "UP" ? c[i + 1].close - r.entry : r.entry - c[i + 1].close;
    if (d > 0) w++; else if (d < 0) l++;
  }
  return { w, l, n: w + l, rate: w + l ? w / (w + l) : 0 };
}

const cache = {};
function formOf(symbol, tf, c1) {
  const k = symbol + tf, now = Date.now();
  if (!cache[k] || now - cache[k].t > 30 * 60 * 1000)
    cache[k] = { t: now, v: backtest(c1.slice(-600), tf) };
  return cache[k].v;
}

export function scanSymbol(symbol, c1, { minRate = 0.55, minN = 3 } = {}) {
  const now = c1[c1.length - 1].time + 60;
  const watch = [];
  let best = null;
  for (const tf of TIMEFRAMES) {
    const r = fib78(toTF(c1, tf));
    if (r.state === "WATCH") watch.push({ symbol, tf, dir: r.signal, reason: r.reason });
    if (r.state === "SIGNAL" && r.candleTime + tf * 60 === now) {
      const bt = formOf(symbol, tf, c1);
      if (bt.n >= minN && bt.rate < minRate) continue;
      const score = r.score + (bt.n >= minN ? bt.rate : 0.5);
      if (!best || score > best.score) best = { ...r, symbol, tf, score, form: bt };
    }
  }
  return { watch, best };
}
