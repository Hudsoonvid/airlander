// Headless balance test: a simple bot plays the game and we print progression.
// Usage: node tools/sim-test.mjs [days] [difficulty]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const G = require('../js/sim.js');
const { AIRPORTS, AIRCRAFT } = G.D;

const DAYS = +(process.argv[2] || 365);
const diff = process.argv[3] || 'normal';
const s = G.newGame({ difficulty: diff });
const log = [];
G.on((type, d) => {
  if (type === 'levelup') log.push(`day ${Math.floor(s.time / 24)}: level ${d.level}`);
  if (type === 'goal') log.push(`day ${Math.floor(s.time / 24)}: goal ${d.g.id}`);
  if (type === 'bankrupt') log.push(`day ${Math.floor(s.time / 24)}: BANKRUPT`);
});

function bestType(maxKm) {
  const L = G.level();
  const ok = AIRCRAFT.filter(a => a.lvl <= L && a.range >= maxKm && a.id !== 'conc');
  return ok.sort((a, b) => b.seats - a.seats)[0];
}
function botDay() {
  // fares
  for (const r of s.routes) {
    const st = G.routeStats(r, 3);
    if (st.lf > 0.95) G.setFare(r.id, r.fare * 1.05);
    else if (st.lf < 0.7 && st.seats > 0) G.setFare(r.id, r.fare * 0.95);
  }
  if (G.level() >= 3 && s.license < 1 && s.cash > 6e6) G.buyLicense();
  if (G.level() >= 5 && s.license < 2 && s.cash > 40e6) G.buyLicense();
  // idle planes -> new routes
  for (const p of s.planes.filter(p => !p.route)) planRoute(p);
  // expand: buy the affordable type with best payback on its best new route
  const hubs = Object.keys(s.bases).filter(k => s.bases[k].hub).map(Number);
  for (let tries = 0; tries < 4 && !s.planes.some(p => !p.route); tries++) {
    const L = G.level();
    let best = null;
    for (const t of AIRCRAFT) {
      if (t.lvl > L || t.price > s.cash * 0.85 || t.id === 'conc') continue;
      for (const from of hubs) {
        const cand = bestDest(from, t);
        if (cand && t.price + (s.bases[cand.b] ? 0 : G.baseCost(cand.b)) > s.cash * 0.9) continue;
        if (cand && (!best || cand.e.perDay / t.price > best.score)) best = { t, from, b: cand.b, score: cand.e.perDay / t.price };
      }
    }
    if (!best || best.score < 0.004) break;
    const res = G.buyPlane(best.t.id, 'own', best.from);
    if (!res.ok) break;
    G.createRoute(best.from, best.b, [res.plane.id], 1.1);
  }
  // hubs
  if (G.hubCount() < G.maxHubs()) {
    const bases = Object.keys(s.bases).map(Number).filter(k => !s.bases[k].hub).sort((a, b) => AIRPORTS[b].size - AIRPORTS[a].size);
    if (bases.length && s.cash > G.hubCost(bases[0]) * 2) G.makeHub(bases[0]);
  }
}
function bestDest(from, t) {
  let best = null;
  for (const b of AIRPORTS) {
    if (b.i === from) continue;
    const d = G.dist(from, b.i);
    if (d > t.range || d < 150 || !G.routeAllowed(from, b.i)) continue;
    if (s.routes.some(r => G.pairKey(r.a, r.b) === G.pairKey(from, b.i))) continue;
    const e = G.estimate(from, b.i, t.id, 1.1);
    if (!best || e.perDay > best.e.perDay) best = { b: b.i, e };
  }
  return best;
}
function planRoute(p) {
  const t = G.D.AIRCRAFT_BY_ID[p.t];
  const from = p.at;
  let best = null, bs = 0;
  for (const b of AIRPORTS) {
    if (b.i === from) continue;
    const d = G.dist(from, b.i);
    if (d > t.range || d < 150 || !G.routeAllowed(from, b.i)) continue;
    if (s.routes.some(r => G.pairKey(r.a, r.b) === G.pairKey(from, b.i))) continue;
    const e = G.estimate(from, b.i, t.id, 1.2);
    if (e.perDay > bs) { bs = e.perDay; best = b; }
  }
  if (best) G.createRoute(from, best.i, [p.id], 1.2);
}

const t0 = Date.now();
for (let d = 1; d <= DAYS; d++) {
  for (let h = 0; h < 24; h++) G.tick(1);
  botDay();
  if (d % 30 === 0 || d === 7 || d === 14) {
    const lb = G.leaderboard();
    console.log(`day ${String(d).padStart(3)} | lvl ${G.level()} | cash ${G.money(s.cash).padStart(7)} | value ${G.money(G.companyValue()).padStart(7)} | fleet ${String(s.planes.length).padStart(3)} | routes ${String(s.routes.length).padStart(3)} | pax ${s.paxTotal.toLocaleString().padStart(11)} | rep ${s.rep.toFixed(0)} | rank ${lb.findIndex(x => x.player) + 1}/${lb.length} | last month net ${s.fin.months.length ? G.money(G.netOf(s.fin.months.at(-1))) : '-'}`);
  }
}
console.log(log.join('\n'));
console.log('leaderboard', G.leaderboard().map(x => `${x.name} ${G.money(x.value)}`).join(' | '));
console.log(`sim time ${Date.now() - t0}ms`);
