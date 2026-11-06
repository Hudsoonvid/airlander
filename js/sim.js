// Airlander simulation core. No DOM access, so it also runs under Node for balance tests.
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.DATA;
  const { AIRPORTS, AIRCRAFT, AIRCRAFT_BY_ID, LEVELS, RIVALS, COUNTRIES, REGIONS, AIRPORT_BY_CODE } = D;

  const DEG = Math.PI / 180;
  const R_EARTH = 6371;
  const START_DATE = Date.UTC(2027, 0, 1, 0, 0, 0);
  const WEIGHT = [0, 1.2, 3.5, 9, 20, 40];
  const BASE_COST = [0, 25e3, 60e3, 150e3, 350e3, 800e3];
  const LANDING_FEE = [0, 2, 3, 4.5, 6, 8];
  const SEASON = [0.9, 0.88, 0.97, 1.0, 1.03, 1.1, 1.16, 1.13, 1.0, 0.98, 0.95, 1.12];
  const NEARBY_KM = 1500;
  const SERVICE = [
    { name: 'Budget', fare: 0.88, cost: 2, rep: -8, demand: 1.0, desc: 'Cheap seats, no frills. Lower fares accepted, weaker reputation.' },
    { name: 'Standard', fare: 1.0, cost: 5, rep: 0, demand: 1.0, desc: 'Snacks, drinks and a decent seat.' },
    { name: 'Premium', fare: 1.15, cost: 11, rep: 10, demand: 1.05, desc: 'Hot meals, lounges, extra legroom. Passengers pay more and talk about it.' }
  ];
  const LICENSES = [
    { name: 'Home & nearby', cost: 0, lvl: 1, desc: 'Your home country plus anywhere within 1,500 km of your first hub.' },
    { name: 'Continental', cost: 3e6, lvl: 3, desc: 'Fly anywhere in your home region.' },
    { name: 'Worldwide', cost: 25e6, lvl: 5, desc: 'Unrestricted traffic rights to every airport on Earth.' }
  ];
  const CAMPAIGNS = [
    { id: 'local', name: 'City billboards', desc: '+25% demand on every route touching one airport for 30 days.', lvl: 1 },
    { id: 'national', name: 'National TV campaign', desc: '+12% demand on all routes in your home country for 30 days.', lvl: 2 },
    { id: 'global', name: 'Global brand campaign', desc: '+10% demand everywhere and +4 reputation, 30 days.', lvl: 5 }
  ];

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = Math.random;
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  // ---------- geometry ----------
  function mercY(lat) {
    lat = clamp(lat, -85, 85);
    const s = Math.sin(lat * DEG);
    return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  }
  for (const a of AIRPORTS) {
    const p = a.lat * DEG, l = a.lon * DEG;
    a.v = [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
    a.mx = (a.lon + 180) / 360;
    a.my = mercY(a.lat);
  }
  const N = AIRPORTS.length;
  const DIST = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const A = AIRPORTS[i].v, B = AIRPORTS[j].v;
    const d = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)) * R_EARTH;
    DIST[i * N + j] = DIST[j * N + i] = d;
  }
  const dist = (a, b) => DIST[a * N + b];
  const pairKey = (a, b) => a < b ? a * 1000 + b : b * 1000 + a;

  // Great-circle polyline in Mercator world units [x0,y0,x1,y1,...] with unwrapped longitude.
  function gcPoints(a, b, n) {
    const A = AIRPORTS[a].v, B = AIRPORTS[b].v;
    const ang = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1));
    const s = Math.sin(ang);
    n = n || Math.max(8, Math.min(96, Math.ceil(ang / DEG / 1.5)));
    const out = new Float64Array((n + 1) * 2);
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      let x, y, z;
      if (s < 1e-9) { [x, y, z] = A; } else {
        const f1 = Math.sin((1 - t) * ang) / s, f2 = Math.sin(t * ang) / s;
        x = f1 * A[0] + f2 * B[0]; y = f1 * A[1] + f2 * B[1]; z = f1 * A[2] + f2 * B[2];
      }
      const lat = Math.asin(clamp(z, -1, 1)) / DEG;
      let lon = Math.atan2(y, x) / DEG;
      if (prev !== null) { while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360; }
      prev = lon;
      out[k * 2] = (lon + 180) / 360;
      out[k * 2 + 1] = mercY(lat);
    }
    return out;
  }

  // ---------- economics helpers ----------
  function refFare(km) {
    return km <= 3000 ? 30 + 0.105 * km : 30 + 315 + 0.075 * (km - 3000);
  }
  const marketCache = new Map();
  function marketDemand(a, b) {
    const k = pairKey(a, b);
    let v = marketCache.get(k);
    if (v !== undefined) return v;
    const A = AIRPORTS[a], B = AIRPORTS[b], d = dist(a, b);
    const f = (1 - Math.exp(-Math.pow(d / 350, 1.6))) / (1 + Math.pow(d / 4500, 1.4));
    const tour = (A.tourist || B.tourist) ? 1.3 : 1;
    const intl = A.country !== B.country ? 0.85 : 1;
    v = 2.0 * WEIGHT[A.size] * WEIGHT[B.size] * f * tour * intl;
    marketCache.set(k, v);
    return v;
  }
  const flightHours = (t, km) => km / t.speed + 0.35;
  const maintHour = t => t.mh || (40 + t.seats * 4);
  const SALES_PCT = 0.08;
  const CURFEW_START = 23, CURFEW_END = 5;
  function localHour(ap, t) { return ((t % 24) + AIRPORTS[ap].lon / 15 + 48) % 24; }
  // Legs per day for one aircraft, allowing for the night curfew on departures.
  function legsPerDay(t, km) {
    const fh = flightHours(t, km), th = 0.35 + t.seats * 0.0045;
    return Math.min(24, 24 - (24 - CURFEW_START + CURFEW_END) + fh) / (fh + th);
  }
  function turnHours(t, ap) {
    let h = 0.35 + t.seats * 0.0045;
    if (state && isHub(ap)) h *= 0.8;
    return h;
  }

  // ---------- state ----------
  let state = null;
  const listeners = [];
  function emit(type, data) { for (const fn of listeners) { try { fn(type, data); } catch (e) { console.error(e); } } }
  function on(fn) { listeners.push(fn); }

  let rivalIndex = new Map();  // pairKey -> [{r, cap}]
  const routeById = new Map();

  function blankFin() { return { rev: 0, fuel: 0, crew: 0, fees: 0, svc: 0, maint: 0, lease: 0, rent: 0, int: 0, mkt: 0, ovh: 0, ins: 0, bonus: 0, inv: 0, pax: 0, flights: 0 }; }
  const COST_KEYS = ['fuel', 'crew', 'fees', 'svc', 'maint', 'lease', 'rent', 'int', 'mkt', 'ovh', 'ins'];
  const netOf = f => f.rev + f.bonus - COST_KEYS.reduce((s, k) => s + f[k], 0);

  function date(t) { return new Date(START_DATE + (t === undefined ? state.time : t) * 3600e3); }
  function monthKey(t) { const d = date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }

  function isHub(ap) { const b = state.bases[ap]; return !!(b && b.hub); }
  function hasBase(ap) { return !!state.bases[ap]; }
  function levelIndex(pax) {
    pax = pax === undefined ? state.paxTotal : pax;
    let l = 0;
    for (let i = 0; i < LEVELS.length; i++) if (pax >= LEVELS[i].pax) l = i;
    return l;
  }
  const level = () => levelIndex() + 1;
  const maxHubs = () => 1 + Math.floor((level() - 1) / 2);
  const hubCount = () => Object.values(state.bases).filter(b => b.hub).length;
  const repMult = () => 0.7 + 0.6 * state.rep / 100;
  const homeAp = () => AIRPORTS[state.airline.home];

  function baseCost(ap) { return BASE_COST[AIRPORTS[ap].size]; }
  function hubCost(ap) { return BASE_COST[AIRPORTS[ap].size] * 8; }

  function homeAllowed(ap) {
    const h = homeAp();
    return AIRPORTS[ap].country === h.country || dist(ap, h.i) <= NEARBY_KM;
  }
  function apAllowed(ap) {
    if (state.license >= 2) return true;
    if (homeAllowed(ap)) return true;
    if (state.license >= 1) return AIRPORTS[ap].region === homeAp().region;
    return false;
  }
  const routeAllowed = (a, b) => apAllowed(a) && apAllowed(b);

  function newGame(opts) {
    opts = opts || {};
    marketCache.clear();
    const home = opts.home !== undefined ? opts.home : AIRPORT_BY_CODE.ORD.i;
    const diff = opts.difficulty || 'normal';
    const cash = { easy: 2.5e6, normal: 1.2e6, hard: 0.55e6 }[diff];
    state = {
      v: 1, time: 6, nid: 1,
      airline: { name: opts.name || 'Kestrel Airways', code: (opts.code || 'KA').toUpperCase().slice(0, 3), color: opts.color || '#f5c518', home },
      difficulty: diff,
      cash, loan: 0, rep: 50, service: 1, license: 0, paxTotal: 0, fuel: 0.8,
      bases: {}, planes: [], routes: [], rivals: [], events: [], campaigns: [], news: [],
      fin: { today: blankFin(), days: [], mon: blankFin(), months: [] },
      fuelHist: [0.8], done: {}, stats: { flights: 0, breakdowns: 0, maxDist: 0, regions: [], countries: [] },
      settings: { autoService: 55, popups: true, rivals: true, labels: true },
      negDays: 0, lastMonth: null, lastLevel: 1, startedAt: Date.now()
    };
    // start at 06:00 local time at the home hub
    state.time = Math.round((((6 - AIRPORTS[home].lon / 15) % 24) + 24) % 24);
    state.lastMonth = monthKey();
    state.bases[home] = { hub: true, t: 0, invested: 0 };
    // Starter route to a random nearby city.
    const cands = AIRPORTS.filter(a => a.i !== home && a.size >= 2 && dist(home, a.i) >= 150 && dist(home, a.i) <= 750);
    let dest;
    if (cands.length) {
      const w = cands.map(a => a.size * a.size);
      let r = rand() * w.reduce((s, x) => s + x, 0);
      dest = cands.find((a, k) => (r -= w[k]) <= 0) || cands[0];
    } else {
      dest = AIRPORTS.filter(a => a.i !== home && dist(home, a.i) > 80).sort((a, b) => dist(home, a.i) - dist(home, b.i))[0];
    }
    state.bases[dest.i] = { hub: false, t: 0, invested: 0 };
    const p = addPlane('b190', 'own', home, 360e3);
    const r = addRoute(home, dest.i);
    assignPlane(p.id, r.id, true);
    r.fare = suggestFare(r.a, r.b, routeCapacity(r));
    initRivals(diff);
    rebuildRivalIndex();
    for (const rt of state.routes) updateRouteDemand(rt, true);
    news(`${state.airline.name} is cleared for takeoff at ${AIRPORTS[home].city}. First service: ${AIRPORTS[home].code}–${dest.code}.`, 'good');
    trackNetwork();
    emit('reset');
    return state;
  }

  function load(s) {
    state = s;
    marketCache.clear();
    routeById.clear();
    for (const r of state.routes) routeById.set(r.id, r);
    rebuildRivalIndex();
    for (const r of state.routes) updateRouteDemand(r, false);
    emit('reset');
    return state;
  }

  // ---------- registration ----------
  function makeReg() {
    const pre = COUNTRIES[homeAp().country][2];
    const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    for (let tries = 0; tries < 50; tries++) {
      let reg;
      if (pre === 'N') reg = 'N' + (100 + Math.floor(rand() * 900)) + state.airline.code.slice(0, 2);
      else reg = pre + L[Math.floor(rand() * L.length)] + L[Math.floor(rand() * L.length)] + L[Math.floor(rand() * L.length)];
      if (!state.planes.some(p => p.reg === reg)) return reg;
    }
    return 'X-' + state.nid;
  }

  function addPlane(typeId, own, at, paid) {
    const p = {
      id: state.nid++, t: typeId, reg: makeReg(), own, bought: state.time, paid: paid || 0,
      cond: 100, st: 'idle', at, from: at, to: at, prog: 0, dur: 0, timer: 0, route: null,
      pax: 0, kind: 'rev', hours: 0, d: [0], profit: 0, paxTotal: 0, flights: 0, holdReason: null
    };
    state.planes.push(p);
    return p;
  }

  function addRoute(a, b) {
    const r = {
      id: state.nid++, a, b, fare: 1.0, pool: [0, 0], demand: 0, opened: state.time,
      d: [{ pax: 0, seats: 0, rev: 0, cost: 0, fl: 0 }], tot: { pax: 0, rev: 0, cost: 0, fl: 0 }
    };
    state.routes.push(r);
    routeById.set(r.id, r);
    return r;
  }

  // ---------- money ----------
  function cost(cat, amt) { state.cash -= amt; state.fin.today[cat] += amt; state.fin.mon[cat] += amt; }
  function income(cat, amt) { state.cash += amt; state.fin.today[cat] += amt; state.fin.mon[cat] += amt; }
  function invest(amt) { state.cash -= amt; state.fin.today.inv += amt; state.fin.mon.inv += amt; }

  function planeValue(p) {
    if (p.own !== 'own') return 0;
    const t = AIRCRAFT_BY_ID[p.t];
    const years = (state.time - p.bought) / (24 * 365);
    return t.price * Math.pow(0.9, years) * (0.62 + 0.38 * p.cond / 100);
  }
  function assets() {
    let v = state.cash;
    for (const p of state.planes) v += planeValue(p);
    for (const k in state.bases) v += (state.bases[k].invested || 0) * 0.5;
    return v;
  }
  const companyValue = () => assets() - state.loan;
  const loanRate = () => clamp(0.09 - (state.rep - 50) * 0.0006, 0.05, 0.13);
  const creditLimit = () => Math.max(0, 1.5e6 + 0.4 * Math.max(0, assets()) - state.loan);

  // ---------- route demand ----------
  function evMult(ap) {
    let m = 1;
    for (const e of state.events) if (e.ap === ap && e.mult) m *= e.mult;
    for (const c of state.campaigns) if (c.type === 'local' && c.ap === ap) m *= 1.25;
    return m;
  }
  function globalMult() {
    let m = SEASON[date().getUTCMonth()];
    for (const e of state.events) if (e.ap === undefined && e.mult) m *= e.mult;
    for (const c of state.campaigns) if (c.type === 'global') m *= 1.10;
    return m;
  }
  function routesAt(ap) { let n = 0; for (const r of state.routes) if (r.a === ap || r.b === ap) n++; return n; }
  function hubMult(ap) { return isHub(ap) ? 1.12 + Math.min(0.3, 0.015 * routesAt(ap)) : 1; }

  function planesOn(r) { return state.planes.filter(p => p.route === r.id); }
  // seats per day per direction offered by the player on a route
  function routeCapacity(r) {
    const d = dist(r.a, r.b);
    let c = 0;
    for (const p of state.planes) {
      if (p.route !== r.id) continue;
      const t = AIRCRAFT_BY_ID[p.t];
      c += t.seats * legsPerDay(t, d) / 2;
    }
    return c;
  }
  function rivalCap(a, b) {
    const l = rivalIndex.get(pairKey(a, b));
    if (!l) return 0;
    let c = 0;
    for (const x of l) c += x.cap;
    return c;
  }
  function rivalsOn(a, b) { return (rivalIndex.get(pairKey(a, b)) || []).map(x => x.r); }

  function demandFor(a, b, fare, capacity) {
    const A = AIRPORTS[a];
    let base = marketDemand(a, b) * globalMult() * evMult(a) * evMult(b) * repMult() * Math.max(hubMult(a), hubMult(b)) * SERVICE[state.service].demand;
    if (state.campaigns.some(c => c.type === 'national') && A.country === homeAp().country && AIRPORTS[b].country === homeAp().country) base *= 1.12;
    const elastic = clamp(Math.exp(-1.8 * (fare - 1)), 0.05, 2.6);
    const rc = rivalCap(a, b);
    let share = 1;
    if (rc > 0) {
      const Ap = Math.sqrt(Math.max(30, capacity)) * Math.pow(fare, -1.3) * repMult();
      const Ar = Math.sqrt(rc);
      share = Ap / (Ap + Ar);
    }
    return base * elastic * share;
  }
  function updateRouteDemand(r, init) {
    r.demand = demandFor(r.a, r.b, r.fare, routeCapacity(r));
    if (init) { r.pool[0] = r.pool[1] = r.demand * 0.3; }
  }
  // Fare multiplier at which demand roughly fills the seats on offer.
  function suggestFare(a, b, capacity) {
    let lo = 0.5, hi = 2.5;
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) / 2;
      if (demandFor(a, b, m, capacity) > capacity * 0.97) lo = m; else hi = m;
    }
    return Math.round(clamp((lo + hi) / 2, 0.6, 2.2) * 20) / 20;
  }
  const fareOf = (r, t) => refFare(dist(r.a, r.b)) * SERVICE[state.service].fare * r.fare * ((t && t.premium) || 1);

  // ---------- planes ----------
  function assignPlane(pid, rid, silent) {
    const p = state.planes.find(x => x.id === pid);
    const r = routeById.get(rid);
    if (!p || !r) return { ok: false, msg: 'Not found' };
    const t = AIRCRAFT_BY_ID[p.t];
    if (dist(r.a, r.b) > t.range) return { ok: false, msg: `${t.name} can't fly ${Math.round(dist(r.a, r.b))} km (range ${t.range} km).` };
    p.route = r.id;
    if (p.st === 'idle') { p.st = 'ground'; p.timer = silent ? 0.2 : 0.5; p.holdReason = null; }
    updateRouteDemand(r);
    if (!silent) emit('change');
    return { ok: true };
  }
  function unassignPlane(pid) {
    const p = state.planes.find(x => x.id === pid);
    if (!p) return;
    const r = routeById.get(p.route);
    p.route = null;
    if (p.st === 'ground') p.st = 'idle';
    if (r) updateRouteDemand(r);
    emit('change');
  }

  function closedAp(ap) { return state.events.find(e => e.closed && e.ap === ap); }

  function depart(p) {
    const t = AIRCRAFT_BY_ID[p.t];
    const r = routeById.get(p.route);
    if (!r) { p.st = 'idle'; return; }
    // auto maintenance
    if (p.cond < state.settings.autoService) { startMaint(p, false); return; }
    let dest, kind = 'rev';
    if (p.at === r.a) dest = r.b;
    else if (p.at === r.b) dest = r.a;
    else { dest = dist(p.at, r.a) <= dist(p.at, r.b) ? r.a : r.b; kind = 'ferry'; }
    const cl = closedAp(p.at) || closedAp(dest);
    if (cl) { p.timer = 1; p.holdReason = cl.text; return; }
    const lh = localHour(p.at, state.time);
    if (lh >= CURFEW_START || lh < CURFEW_END) {
      p.timer = ((CURFEW_END - lh) + 24) % 24 + 0.05; p.holdReason = 'Night curfew'; return;
    }
    p.holdReason = null;
    // breakdown check
    if (p.cond < 50 && rand() < (50 - p.cond) / 120) {
      p.st = 'maint'; p.repair = true; p.timer = 6 + rand() * 8;
      const c = t.price * 0.012;
      cost('maint', c);
      state.rep = clamp(state.rep - 1.5, 0, 100);
      state.stats.breakdowns++;
      news(`${p.reg} (${t.name}) went technical at ${AIRPORTS[p.at].code}. Repairs cost ${money(c)}.`, 'bad');
      emit('breakdown', { p });
      return;
    }
    const km = dist(p.at, dest);
    let pax = 0;
    if (kind === 'rev') {
      const dir = p.at === r.a ? 0 : 1;
      pax = Math.min(t.seats, Math.floor(r.pool[dir]));
      r.pool[dir] -= pax;
    }
    p.st = 'fly'; p.from = p.at; p.to = dest; p.prog = 0; p.dur = flightHours(t, km); p.pax = pax; p.kind = kind;
  }

  function arrive(p) {
    const t = AIRCRAFT_BY_ID[p.t];
    const r = routeById.get(p.route);
    const km = dist(p.from, p.to);
    const dest = AIRPORTS[p.to];
    const fuel = t.burn * km * state.fuel;
    const crew = t.crew * p.dur;
    const fees = t.seats * LANDING_FEE[dest.size] * 1.5 * (isHub(p.to) ? 0.7 : 1) + km * 0.1 * Math.sqrt(t.seats);
    const mnt = maintHour(t) * p.dur;
    let rev = 0, svc = 0;
    if (p.kind === 'rev' && r) {
      rev = p.pax * fareOf(r, t);
      svc = p.pax * SERVICE[state.service].cost * (1 + km / 2500) + rev * SALES_PCT;
    }
    income('rev', rev);
    cost('fuel', fuel); cost('crew', crew); cost('fees', fees); cost('svc', svc); cost('maint', mnt);
    const c = fuel + crew + fees + svc + mnt;
    const profit = rev - c;
    state.fin.today.pax += p.pax; state.fin.mon.pax += p.pax; state.fin.today.flights++; state.fin.mon.flights++;
    state.paxTotal += p.pax;
    state.stats.flights++;
    p.paxTotal += p.pax; p.flights++; p.profit += profit; p.d[0] += profit; p.hours += p.dur;
    const years = (state.time - p.bought) / 8760;
    p.cond = clamp(p.cond - p.dur * (0.3 + years * 0.06), 0, 100);
    if (r && p.kind === 'rev') {
      const day = r.d[0];
      day.pax += p.pax; day.seats += t.seats; day.rev += rev; day.cost += c; day.fl++;
      r.tot.pax += p.pax; r.tot.rev += rev; r.tot.cost += c; r.tot.fl++;
    } else if (r) { r.d[0].cost += c; r.tot.cost += c; }
    p.at = p.to; p.st = 'ground'; p.timer = turnHours(t, p.at); p.prog = 0;
    const lvlBefore = state.lastLevel || 1;
    emit('landed', { p, profit, pax: p.pax, ap: p.at });
    const L = level();
    if (L > lvlBefore) { state.lastLevel = L; onLevelUp(L); }
  }

  function startMaint(p, manual) {
    const t = AIRCRAFT_BY_ID[p.t];
    const hub = isHub(p.at);
    const c = (t.price * 0.0035 + 800) * (hub ? 0.6 : 1);
    cost('maint', c);
    p.st = 'maint'; p.repair = false; p.timer = hub ? 5 : 8; p.maintCost = c;
    if (manual) emit('change');
  }
  function serviceNow(pid) {
    const p = state.planes.find(x => x.id === pid);
    if (!p) return { ok: false };
    if (p.st === 'fly') { p.forceService = true; return { ok: true, msg: `${p.reg} will go in for service after landing.` }; }
    if (p.st === 'maint') return { ok: false, msg: 'Already in the hangar.' };
    startMaint(p, true);
    return { ok: true, msg: `${p.reg} is in the hangar at ${AIRPORTS[p.at].code}.` };
  }

  function advancePlanes(dt) {
    for (const p of state.planes) {
      let rem = dt, guard = 0;
      while (rem > 1e-9 && guard++ < 20) {
        if (p.st === 'idle') break;
        if (p.st === 'fly') {
          const left = (1 - p.prog) * p.dur;
          if (rem >= left) {
            rem -= left; arrive(p);
            if (p.forceService) { p.forceService = false; startMaint(p, false); }
          } else { p.prog += rem / p.dur; rem = 0; }
        } else if (p.st === 'ground' || p.st === 'maint') {
          if (rem >= p.timer) {
            rem -= p.timer; p.timer = 0;
            if (p.st === 'maint') {
              p.cond = p.repair ? Math.min(100, p.cond + 25) : 100;
              p.repair = false;
              p.st = p.route ? 'ground' : 'idle';
              p.timer = 0.3;
              continue;
            }
            if (!p.route) { p.st = 'idle'; break; }
            depart(p);
          } else { p.timer -= rem; rem = 0; }
        } else break;
      }
    }
  }

  // ---------- time ----------
  function tick(hours) {
    let remaining = hours;
    while (remaining > 1e-9) {
      const next = Math.floor(state.time + 1e-9) + 1;
      const step = Math.min(remaining, next - state.time);
      advancePlanes(step);
      state.time += step;
      remaining -= step;
      if (state.time >= next - 1e-9) { state.time = next; onHour(); }
    }
  }

  function onHour() {
    const h = Math.round(state.time) % 24;
    if (state.events.length) {
      const before = state.events.length;
      state.events = state.events.filter(e => e.until > state.time);
      if (state.events.length !== before) emit('change');
    }
    for (const r of state.routes) {
      updateRouteDemand(r);
      const add = r.demand / 24, cap = r.demand * 1.25;
      r.pool[0] = Math.min(cap, r.pool[0] + add);
      r.pool[1] = Math.min(cap, r.pool[1] + add);
    }
    if (h === 0) onDay();
  }

  function onDay() {
    const s = state;
    s.fin.days.push(s.fin.today);
    if (s.fin.days.length > 120) s.fin.days.shift();
    s.fin.today = blankFin();
    for (const r of s.routes) { r.d.unshift({ pax: 0, seats: 0, rev: 0, cost: 0, fl: 0 }); if (r.d.length > 8) r.d.pop(); }
    for (const p of s.planes) { p.d.unshift(0); if (p.d.length > 8) p.d.pop(); }
    // fuel random walk
    const z = (rand() + rand() + rand() - 1.5) * 0.03;
    s.fuel = clamp(s.fuel * Math.exp(z) + (0.8 - s.fuel) * 0.03, 0.42, 1.7);
    s.fuelHist.push(+s.fuel.toFixed(3));
    if (s.fuelHist.length > 120) s.fuelHist.shift();
    // reputation drifts toward a target
    const planes = s.planes;
    const avgCond = planes.length ? planes.reduce((a, p) => a + p.cond, 0) / planes.length : 80;
    const avgFare = s.routes.length ? s.routes.reduce((a, r) => a + r.fare, 0) / s.routes.length : 1;
    const avgAge = planes.length ? planes.reduce((a, p) => a + (s.time - p.bought) / 8760, 0) / planes.length : 0;
    let target = 52 + SERVICE[s.service].rep + (avgCond - 75) * 0.35 + (1 - avgFare) * 22
      + Math.min(14, Object.keys(s.bases).length * 0.6) - avgAge * 0.8;
    for (const c of s.campaigns) if (c.type === 'global') target += 4;
    target = clamp(target, 5, 99);
    s.rep = clamp(s.rep + (target - s.rep) * 0.05, 0, 100);
    s.campaigns = s.campaigns.filter(c => c.until > s.time);
    rollEvents();
    rivalsDaily();
    // cash trouble
    if (s.cash < 0) {
      const need = -s.cash + 50e3;
      const lim = creditLimit();
      if (lim > 0) {
        const amt = Math.min(lim, need);
        s.loan += amt; s.cash += amt;
        news(`Bank covered an overdraft with an emergency loan of ${money(amt)}.`, 'bad');
      }
    }
    s.negDays = s.cash < 0 ? s.negDays + 1 : 0;
    if (s.negDays === 7) emit('warning', { text: 'You have been in the red for a week. Cut losing routes or sell aircraft before the creditors arrive.' });
    if (s.negDays >= 21) { s.negDays = 0; emit('bankrupt'); }
    const mk = monthKey();
    if (mk !== s.lastMonth) { onMonth(); s.lastMonth = mk; }
    checkGoals();
    trackNetwork();
    emit('day');
  }

  function onMonth() {
    const s = state;
    // fixed monthly costs
    let rent = 0;
    for (const k in s.bases) { const c = BASE_COST[AIRPORTS[k].size] * 0.04; rent += s.bases[k].hub ? c * 2 : c; }
    cost('rent', rent);
    let lease = 0, ins = 0;
    for (const p of s.planes) {
      const t = AIRCRAFT_BY_ID[p.t];
      if (p.own === 'lease') lease += t.price * 0.013; else ins += t.price * 0.002;
    }
    cost('lease', lease); cost('ins', ins);
    cost('ovh', 12e3 + 1200 * s.planes.length + 800 * s.routes.length);
    if (s.loan > 0) cost('int', s.loan * loanRate() / 12);
    const m = s.fin.mon;
    m.key = s.lastMonth;
    s.fin.months.push(m);
    if (s.fin.months.length > 36) s.fin.months.shift();
    s.fin.mon = blankFin();
    emit('month', { m, net: netOf(m) });
    if (netOf(m) >= 1e6) unlock('profit1m');
  }

  // ---------- events ----------
  function servedAirports() {
    const set = new Set();
    for (const r of state.routes) { set.add(r.a); set.add(r.b); }
    return [...set];
  }
  function rollEvents() {
    const s = state;
    if (rand() > 0.2) return;
    const served = servedAirports();
    const month = date().getUTCMonth();
    const roll = rand();
    if (roll < 0.34 && served.length) {
      const ap = AIRPORTS[pick(served)];
      const winter = (ap.lat > 30 && (month <= 2 || month >= 10)) || (ap.lat < -30 && month >= 5 && month <= 8);
      let kind;
      if (winter && Math.abs(ap.lat) > 35) kind = 'Snowstorm';
      else if (ap.region === 'me') kind = 'Sandstorm';
      else if ((ap.region === 'as' || ap.region === 'oc') && month >= 6 && month <= 9 && Math.abs(ap.lat) < 35) kind = 'Typhoon';
      else if (ap.region === 'na' && ap.lat < 32 && month >= 7 && month <= 9) kind = 'Hurricane';
      else kind = pick(['Thunderstorms', 'Dense fog', 'Air traffic control strike']);
      const hrs = kind === 'Typhoon' || kind === 'Hurricane' ? 14 + rand() * 14 : 3 + rand() * 8;
      const text = `${kind} at ${ap.code}`;
      s.events.push({ kind: 'closed', closed: true, ap: ap.i, until: s.time + hrs, text });
      news(`${kind} shuts ${ap.city} (${ap.code}) for about ${Math.round(hrs)} hours. Departures are holding.`, 'bad');
    } else if (roll < 0.52) {
      const pool = AIRPORTS.filter(a => a.tourist && (served.includes(a.i) || rand() < 0.15));
      const ap = pick(pool.length ? pool : AIRPORTS.filter(a => a.tourist));
      s.events.push({ kind: 'boom', ap: ap.i, mult: 1.5, until: s.time + 24 * 14, text: `Tourism boom in ${ap.city}` });
      news(`Travel influencers can't stop posting about ${ap.city}. Demand to ${ap.code} is up 50% for two weeks.`, 'good');
    } else if (roll < 0.68) {
      const up = rand() < 0.55;
      s.fuel = clamp(s.fuel * (up ? 1.22 : 0.82), 0.42, 1.7);
      news(up ? `Oil markets jump on supply fears. Jet fuel now $${s.fuel.toFixed(2)}/kg.` : `Crude slides on weak demand. Jet fuel drops to $${s.fuel.toFixed(2)}/kg.`, up ? 'bad' : 'good');
    } else if (roll < 0.78) {
      const big = AIRPORTS.filter(a => a.size >= 4);
      const ap = pick(big);
      const ev = pick(['World Expo', 'Champions League final', 'Tech summit', 'Music festival', 'Grand Prix weekend', 'Olympic qualifiers']);
      s.events.push({ kind: 'boom', ap: ap.i, mult: 1.45, until: s.time + 24 * 6, text: `${ev} in ${ap.city}` });
      news(`${ev} in ${ap.city}. Expect packed flights to ${ap.code} this week.`, 'good');
    } else if (roll < 0.84) {
      if (!s.events.some(e => e.kind === 'recession')) {
        s.events.push({ kind: 'recession', mult: 0.85, until: s.time + 24 * 30, text: 'Economic slowdown' });
        news('Economists confirm a slowdown. Global travel demand is down 15% for a month.', 'bad');
      }
    } else if (roll < 0.9) {
      if (!s.events.some(e => e.kind === 'rush')) {
        s.events.push({ kind: 'rush', mult: 1.2, until: s.time + 24 * 10, text: 'Holiday travel rush' });
        news('School holidays start across several countries. Demand is up 20% for ten days.', 'good');
      }
    } else if (roll < 0.95) {
      const d = s.service === 0 ? -4 : 3;
      s.rep = clamp(s.rep + d, 0, 100);
      news(d > 0 ? `A travel magazine praises ${s.airline.name}'s cabin crew. Reputation +${d}.` : `A passenger's video of a cramped ${s.airline.name} cabin goes viral. Reputation ${d}.`, d > 0 ? 'good' : 'bad');
    } else {
      // rival price war on one of your busiest routes
      const r = [...s.routes].sort((a, b) => b.demand - a.demand)[0];
      const alive = s.rivals.filter(x => x.alive);
      if (r && alive.length && level() >= 2) rivalCompete(pick(alive), r, true);
    }
  }

  // ---------- rivals ----------
  function nearestFree(ap, exclude, minSize, maxKm) {
    return AIRPORTS.filter(a => a.size >= minSize && !exclude.has(a.i) && dist(ap, a.i) <= maxKm)
      .sort((a, b) => dist(ap, a.i) - dist(ap, b.i))[0];
  }
  function initRivals(diff) {
    const home = state.airline.home;
    const used = new Set([home]);
    state.rivals = RIVALS.map(def => {
      let hubs = def.hubs.map(c => AIRPORT_BY_CODE[c].i).filter(i => i !== home && dist(i, home) > 300);
      if (def.local) {
        const n = nearestFree(home, used, 2, 900) || nearestFree(home, used, 1, 2000);
        hubs = n ? [n.i] : [];
      } else hubs = hubs.slice(0, def.hubs.length > 3 ? 3 : 2);
      hubs.forEach(h => used.add(h));
      const r = {
        id: def.id, name: def.name, code: def.code, color: def.color, hubs, types: def.types,
        value: def.value * (diff === 'hard' ? 1.25 : diff === 'easy' ? 0.8 : 1),
        growth: def.growth * (diff === 'hard' ? 1.3 : diff === 'easy' ? 0.8 : 1),
        rep: def.rep, maxRoutes: def.maxRoutes, routes: [], alive: hubs.length > 0, local: !!def.local
      };
      return r;
    });
    for (const r of state.rivals) {
      if (!r.alive) continue;
      const def = RIVALS.find(d => d.id === r.id);
      for (let k = 0; k < def.routes * 3 && r.routes.length < def.routes; k++) rivalExpand(r, true);
    }
  }
  function rivalMaxRange(r) { return Math.max(...r.types.map(t => AIRCRAFT_BY_ID[t].range)); }
  function rivalAddRoute(r, a, b, capShare) {
    const d = dist(a, b);
    const types = r.types.map(t => AIRCRAFT_BY_ID[t]).filter(t => t.range >= d).sort((x, y) => x.seats - y.seats);
    if (!types.length) return null;
    const mk = marketDemand(a, b);
    const t = mk > 1500 && types.length > 1 ? types[types.length - 1] : types[0];
    const cap = Math.max(40, mk * capShare);
    const legsDir = legsPerDay(t, d) / 2;
    const n = clamp(Math.round(cap / (t.seats * legsDir)), 1, 4);
    const route = { a, b, cap, type: t.id, n, ph: rand() };
    r.routes.push(route);
    return route;
  }
  function rivalExpand(r, quiet) {
    if (!r.hubs.length) return;
    const from = pick(r.hubs);
    const range = r.local ? Math.min(1800, rivalMaxRange(r)) : rivalMaxRange(r);
    const have = new Set(r.routes.filter(x => x.a === from || x.b === from).map(x => x.a === from ? x.b : x.a));
    let best = null, bestScore = 0;
    for (let k = 0; k < 24; k++) {
      const c = AIRPORTS[Math.floor(rand() * N)];
      if (c.i === from || have.has(c.i)) continue;
      const d = dist(from, c.i);
      if (d > range || d < 150) continue;
      if (quiet && state.routes.some(x => pairKey(x.a, x.b) === pairKey(from, c.i))) continue;
      const sc = marketDemand(from, c.i) * (0.6 + rand());
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    if (!best) return;
    const route = rivalAddRoute(r, from, best.i, r.local ? 0.25 : 0.32);
    if (!route) return;
    if (!quiet) {
      rebuildRivalIndex();
      const yours = state.routes.some(x => pairKey(x.a, x.b) === pairKey(from, best.i));
      news(`${r.name} launches ${AIRPORTS[from].code}–${best.code}${yours ? ', competing with your service' : ''}.`, yours ? 'bad' : 'info');
    }
  }
  function rivalCompete(r, route, war) {
    if (!r.alive) return;
    const d = dist(route.a, route.b);
    if (d > rivalMaxRange(r)) return;
    if (r.local && d > 1800) return;
    const existing = r.routes.find(x => pairKey(x.a, x.b) === pairKey(route.a, route.b));
    if (existing) { existing.cap *= 1.35; }
    else if (!rivalAddRoute(r, route.a, route.b, war ? 0.4 : 0.3)) return;
    rebuildRivalIndex();
    news(`${r.name} ${existing ? 'adds flights on' : 'moves into'} ${AIRPORTS[route.a].code}–${AIRPORTS[route.b].code}. Your share of that market will shrink.`, 'bad');
    emit('change');
  }
  function rivalsDaily() {
    const s = state;
    const playerVal = companyValue();
    for (const r of s.rivals) {
      if (!r.alive) continue;
      r.value *= 1 + r.growth * (0.5 + rand()) * SEASON[date().getUTCMonth()];
      const p = 0.035 + r.growth * 12;
      if (rand() < p && r.routes.length < r.maxRoutes) rivalExpand(r, false);
      // occasionally attack the player's most profitable route
      if (level() >= 2 && rand() < 0.012 && s.routes.length >= 2) {
        const best = [...s.routes].sort((a, b) => routeProfit7(b) - routeProfit7(a))[0];
        if (best && routeProfit7(best) > 0 && !rivalsOn(best.a, best.b).includes(r)) rivalCompete(r, best, false);
      }
    }
    // overtaking news
    const sorted = leaderboard();
    const myRank = sorted.findIndex(x => x.player) + 1;
    if (s.lastRank && myRank < s.lastRank) {
      const passed = sorted[myRank];
      news(`${s.airline.name} overtakes ${passed ? passed.name : 'a rival'} and is now #${myRank} by company value.`, 'good');
      emit('rank', { rank: myRank });
    }
    s.lastRank = myRank;
    void playerVal;
  }
  function rebuildRivalIndex() {
    rivalIndex = new Map();
    for (const r of state.rivals) {
      if (!r.alive) continue;
      for (const rt of r.routes) {
        const k = pairKey(rt.a, rt.b);
        if (!rivalIndex.has(k)) rivalIndex.set(k, []);
        rivalIndex.get(k).push({ r, cap: rt.cap });
      }
    }
  }
  function leaderboard() {
    const rows = state.rivals.filter(r => r.alive).map(r => ({ id: r.id, name: r.name, color: r.color, value: r.value, routes: r.routes.length, hubs: r.hubs.map(h => AIRPORTS[h].code), player: false }));
    rows.push({ id: 'me', name: state.airline.name, color: state.airline.color, value: companyValue(), routes: state.routes.length, hubs: Object.keys(state.bases).filter(k => state.bases[k].hub).map(k => AIRPORTS[k].code), player: true });
    return rows.sort((a, b) => b.value - a.value);
  }
  function acquirePrice(r) { return r.value * 1.3; }
  function acquireRival(id) {
    const r = state.rivals.find(x => x.id === id);
    if (!r || !r.alive) return { ok: false, msg: 'Not available.' };
    if (level() < 5) return { ok: false, msg: 'Reach level 5 (Major) before regulators will approve a takeover.' };
    const price = acquirePrice(r);
    if (state.cash < price) return { ok: false, msg: `You need ${money(price)} in cash.` };
    invest(price);
    r.alive = false;
    const t = r.types[0];
    const count = Math.min(14, Math.max(2, Math.round(r.routes.length / 3)));
    const at = r.hubs[0];
    for (const h of r.hubs) if (!state.bases[h]) state.bases[h] = { hub: false, t: state.time, invested: baseCost(h) };
    for (let i = 0; i < count; i++) addPlane(t, 'own', at, AIRCRAFT_BY_ID[t].price * 0.6).bought = state.time - 8760 * 4;
    state.rep = clamp(state.rep + 3, 0, 100);
    rebuildRivalIndex();
    news(`${state.airline.name} completes its takeover of ${r.name}. ${count} ${AIRCRAFT_BY_ID[t].name}s join the fleet at ${AIRPORTS[at].code}.`, 'good');
    unlock('acquire');
    emit('change');
    return { ok: true, msg: `${r.name} is now part of ${state.airline.name}.` };
  }

  // ---------- player actions ----------
  function buyPlane(typeId, mode, at) {
    const t = AIRCRAFT_BY_ID[typeId];
    if (!t) return { ok: false, msg: 'Unknown aircraft.' };
    if (t.lvl > level()) return { ok: false, msg: `Unlocks at level ${t.lvl} (${LEVELS[t.lvl - 1].name}).` };
    if (!state.bases[at]) return { ok: false, msg: 'Deliver to an airport where you have a base.' };
    const up = mode === 'lease' ? t.price * 0.08 : t.price;
    if (state.cash < up) return { ok: false, msg: `Not enough cash. You need ${money(up)}.` };
    invest(up);
    const p = addPlane(typeId, mode === 'lease' ? 'lease' : 'own', at, up);
    news(`New ${t.name} ${p.reg} delivered to ${AIRPORTS[at].code}${mode === 'lease' ? ' on lease' : ''}.`, 'info');
    checkGoals();
    emit('change');
    return { ok: true, plane: p, msg: `${t.name} ${p.reg} is waiting at ${AIRPORTS[at].code}.` };
  }
  function sellPlane(pid) {
    const p = state.planes.find(x => x.id === pid);
    if (!p) return { ok: false };
    const t = AIRCRAFT_BY_ID[p.t];
    if (p.st === 'fly') return { ok: false, msg: 'Wait until it lands.' };
    const r = routeById.get(p.route);
    state.planes = state.planes.filter(x => x !== p);
    let msg;
    if (p.own === 'lease') {
      const fee = t.price * 0.013;
      cost('lease', fee);
      msg = `${p.reg} returned to the lessor. Early return fee ${money(fee)}.`;
    } else {
      const v = planeValue(p);
      state.cash += v; state.fin.today.inv -= v; state.fin.mon.inv -= v;
      msg = `${p.reg} sold for ${money(v)}.`;
    }
    if (r) updateRouteDemand(r);
    news(msg, 'info');
    emit('change');
    return { ok: true, msg };
  }
  function openBase(ap) {
    if (state.bases[ap]) return { ok: false, msg: 'You already operate here.' };
    const c = baseCost(ap);
    if (state.cash < c) return { ok: false, msg: `Opening a base at ${AIRPORTS[ap].code} costs ${money(c)}.` };
    invest(c);
    state.bases[ap] = { hub: false, t: state.time, invested: c };
    news(`Gates leased at ${AIRPORTS[ap].city} (${AIRPORTS[ap].code}).`, 'info');
    checkGoals();
    emit('change');
    return { ok: true };
  }
  function makeHub(ap) {
    const b = state.bases[ap];
    if (!b) return { ok: false, msg: 'Open a base here first.' };
    if (b.hub) return { ok: false, msg: 'Already a hub.' };
    if (hubCount() >= maxHubs()) return { ok: false, msg: `Your level allows ${maxHubs()} hub${maxHubs() > 1 ? 's' : ''}. Level up to add more.` };
    const c = hubCost(ap);
    if (state.cash < c) return { ok: false, msg: `Upgrading to a hub costs ${money(c)}.` };
    invest(c);
    b.hub = true; b.invested = (b.invested || 0) + c;
    news(`${AIRPORTS[ap].city} becomes a ${state.airline.name} hub.`, 'good');
    checkGoals();
    emit('change');
    return { ok: true };
  }
  function closeBase(ap) {
    if (+ap === state.airline.home) return { ok: false, msg: "You can't close your home hub." };
    if (state.routes.some(r => r.a === +ap || r.b === +ap)) return { ok: false, msg: 'Close the routes that use this airport first.' };
    if (state.planes.some(p => p.at === +ap && p.st !== 'fly' && !p.route)) {
      // move idle planes home instantly would be odd; require reassignment
      return { ok: false, msg: 'Idle aircraft are parked here. Assign or sell them first.' };
    }
    delete state.bases[ap];
    emit('change');
    return { ok: true };
  }
  function createRoute(a, b, planeIds, fare) {
    if (a === b) return { ok: false, msg: 'Pick two different airports.' };
    if (!routeAllowed(a, b)) return { ok: false, msg: 'Your operating license does not cover this route. Upgrade it in HQ.' };
    if (state.routes.some(r => pairKey(r.a, r.b) === pairKey(a, b))) return { ok: false, msg: 'You already fly this route.' };
    const need = [a, b].filter(x => !state.bases[x]);
    const c = need.reduce((s, x) => s + baseCost(x), 0);
    if (state.cash < c) return { ok: false, msg: `You need ${money(c)} to open gates at ${need.map(x => AIRPORTS[x].code).join(' & ')}.` };
    for (const x of need) openBase(x);
    const r = addRoute(a, b);
    r.fare = fare || 1;
    for (const pid of planeIds || []) assignPlane(pid, r.id, true);
    updateRouteDemand(r, true);
    news(`New route: ${AIRPORTS[a].code}–${AIRPORTS[b].code} (${Math.round(dist(a, b)).toLocaleString('en-US')} km).`, 'good');
    trackNetwork();
    checkGoals();
    emit('change');
    return { ok: true, route: r };
  }
  function closeRoute(rid) {
    const r = routeById.get(rid);
    if (!r) return;
    for (const p of state.planes) if (p.route === rid) { p.route = null; if (p.st === 'ground') p.st = 'idle'; }
    state.routes = state.routes.filter(x => x !== r);
    routeById.delete(rid);
    news(`Route ${AIRPORTS[r.a].code}–${AIRPORTS[r.b].code} closed.`, 'info');
    emit('change');
  }
  function setFare(rid, f) {
    const r = routeById.get(rid);
    if (!r) return;
    r.fare = clamp(Math.round(f * 100) / 100, 0.5, 2.5);
    updateRouteDemand(r);
  }
  function setService(lvl) { state.service = clamp(lvl, 0, 2); for (const r of state.routes) updateRouteDemand(r); emit('change'); }
  function buyLicense() {
    const next = state.license + 1;
    const L = LICENSES[next];
    if (!L) return { ok: false, msg: 'You already hold worldwide rights.' };
    if (level() < L.lvl) return { ok: false, msg: `Requires level ${L.lvl} (${LEVELS[L.lvl - 1].name}).` };
    if (state.cash < L.cost) return { ok: false, msg: `Costs ${money(L.cost)}.` };
    invest(L.cost);
    state.license = next;
    news(`${L.name} operating certificate granted. ${L.desc}`, 'good');
    checkGoals();
    emit('change');
    return { ok: true };
  }
  function campaignCost(type, ap) {
    const rev30 = state.fin.days.slice(-30).reduce((s, d) => s + d.rev, 0);
    if (type === 'local') return 15e3 + WEIGHT[AIRPORTS[ap].size] * 6e3;
    if (type === 'national') return 150e3 + rev30 * 0.04;
    return 1e6 + rev30 * 0.06;
  }
  function runCampaign(type, ap) {
    const C = CAMPAIGNS.find(c => c.id === type);
    if (!C) return { ok: false };
    if (level() < C.lvl) return { ok: false, msg: `Unlocks at level ${C.lvl}.` };
    if (type === 'local' && (ap === undefined || ap === null)) return { ok: false, msg: 'Pick an airport.' };
    if (state.campaigns.some(c => c.type === type && (type !== 'local' || c.ap === ap))) return { ok: false, msg: 'That campaign is already running.' };
    const c = campaignCost(type, ap);
    if (state.cash < c) return { ok: false, msg: `Costs ${money(c)}.` };
    cost('mkt', c);
    state.campaigns.push({ type, ap, until: state.time + 24 * 30 });
    if (type === 'global') state.rep = clamp(state.rep + 2, 0, 100);
    news(`${C.name}${type === 'local' ? ' in ' + AIRPORTS[ap].city : ''} is live for 30 days.`, 'info');
    for (const r of state.routes) updateRouteDemand(r);
    emit('change');
    return { ok: true };
  }
  function borrow(amt) {
    amt = Math.min(amt, creditLimit());
    if (amt <= 0) return { ok: false, msg: 'The bank says no. Grow your assets first.' };
    state.loan += amt; state.cash += amt;
    emit('change');
    return { ok: true, msg: `Borrowed ${money(amt)} at ${(loanRate() * 100).toFixed(1)}%.` };
  }
  function repay(amt) {
    amt = Math.min(amt, state.loan, Math.max(0, state.cash));
    if (amt <= 0) return { ok: false, msg: 'Nothing to repay, or no cash.' };
    state.loan -= amt; state.cash -= amt;
    emit('change');
    return { ok: true, msg: `Repaid ${money(amt)}.` };
  }

  // ---------- estimates for planning ----------
  function estimate(a, b, typeId, fare, extraPlanes) {
    const t = AIRCRAFT_BY_ID[typeId];
    const d = dist(a, b);
    const fh = flightHours(t, d);
    const legs = legsPerDay(t, d);
    const capDir = t.seats * legs / 2 * (extraPlanes || 1);
    const existing = state.routes.find(r => pairKey(r.a, r.b) === pairKey(a, b));
    const capTotal = capDir + (existing ? routeCapacity(existing) : 0);
    const dem = demandFor(a, b, fare, capTotal);
    const share = capTotal > 0 ? capDir / capTotal : 1;
    const paxDir = Math.min(capDir, dem * share);
    const lf = capDir > 0 ? paxDir / capDir : 0;
    const fareUsd = refFare(d) * SERVICE[state.service].fare * fare * (t.premium || 1);
    const B = AIRPORTS[b];
    const perLegRev = lf * t.seats * fareUsd;
    const perLegCost = t.burn * d * state.fuel + t.crew * fh + maintHour(t) * fh + t.seats * LANDING_FEE[B.size] * 1.5 + d * 0.1 * Math.sqrt(t.seats)
      + lf * t.seats * SERVICE[state.service].cost * (1 + d / 2500) + perLegRev * SALES_PCT;
    const perDay = (perLegRev - perLegCost) * legs * (extraPlanes || 1);
    return { d, fh, legsPerDay: legs, capDir, demand: dem, lf, fareUsd, perLegRev, perLegCost, perDay, inRange: d <= t.range, market: marketDemand(a, b) };
  }
  function legCost(t, d, b, lf, rev) {
    return t.burn * d * state.fuel + (t.crew + maintHour(t)) * flightHours(t, d) + t.seats * LANDING_FEE[AIRPORTS[b].size] * 1.5
      + d * 0.1 * Math.sqrt(t.seats) + lf * t.seats * SERVICE[state.service].cost * (1 + d / 2500) + rev * SALES_PCT;
  }
  // Combined estimate for a set of aircraft types flying a route together.
  function estimateFleet(a, b, typeIds, fare) {
    const d = dist(a, b);
    let cap = 0;
    const legs = typeIds.map(id => { const t = AIRCRAFT_BY_ID[id]; const l = legsPerDay(t, d); cap += t.seats * l / 2; return [t, l]; });
    const dem = cap > 0 ? demandFor(a, b, fare, cap) : 0;
    const lf = cap > 0 ? Math.min(1, dem / cap) : 0;
    let perDay = 0;
    for (const [t, l] of legs) {
      const rev = lf * t.seats * refFare(d) * SERVICE[state.service].fare * fare * (t.premium || 1);
      perDay += (rev - legCost(t, d, b, lf, rev)) * l;
    }
    return { cap, demand: dem, lf, pax: Math.min(dem, cap), perDay };
  }
  function routeStats(r, days) {
    days = days || 7;
    const s = { pax: 0, seats: 0, rev: 0, cost: 0, fl: 0 };
    const n = Math.min(days, r.d.length);
    // use completed days if available, else today
    const arr = r.d.length > 1 ? r.d.slice(1, 1 + days) : r.d;
    for (const d of arr) { s.pax += d.pax; s.seats += d.seats; s.rev += d.rev; s.cost += d.cost; s.fl += d.fl; }
    s.days = Math.max(1, arr.length);
    s.lf = s.seats ? s.pax / s.seats : 0;
    s.profitDay = (s.rev - s.cost) / s.days;
    void n;
    return s;
  }
  function routeProfit7(r) { return routeStats(r).profitDay; }
  function planeProfitDay(p) {
    const arr = p.d.length > 1 ? p.d.slice(1, 8) : p.d;
    return arr.reduce((s, x) => s + x, 0) / Math.max(1, arr.length);
  }

  // ---------- goals ----------
  const GOALS = [
    { id: 'plane2', title: 'Grow the fleet', desc: 'Own or lease 2 aircraft.', reward: 100e3, check: s => s.planes.length >= 2 },
    { id: 'routes3', title: 'Build a network', desc: 'Operate 3 routes.', reward: 150e3, check: s => s.routes.length >= 3 },
    { id: 'pax5k', title: 'Commuter airline', desc: 'Carry 5,000 passengers.', reward: 200e3, check: s => s.paxTotal >= 5000 },
    { id: 'seats70', title: 'Go bigger', desc: 'Fly an aircraft with 70+ seats.', reward: 150e3, check: s => s.planes.some(p => AIRCRAFT_BY_ID[p.t].seats >= 70) },
    { id: 'cities8', title: 'On the map', desc: 'Serve 8 airports.', reward: 250e3, check: s => servedAirports().length >= 8 },
    { id: 'intl', title: 'Passport, please', desc: 'Launch an international route.', reward: 300e3, check: s => s.routes.some(r => AIRPORTS[r.a].country !== AIRPORTS[r.b].country) },
    { id: 'jet', title: 'Jet age', desc: 'Operate a jet (E175 or bigger).', reward: 300e3, check: s => s.planes.some(p => AIRCRAFT_BY_ID[p.t].speed >= 800) },
    { id: 'fleet10', title: 'Double digits', desc: 'Grow your fleet to 10 aircraft.', reward: 500e3, check: s => s.planes.length >= 10 },
    { id: 'hub2', title: 'Second hub', desc: 'Upgrade another airport to a hub.', reward: 500e3, check: s => hubCount() >= 2 },
    { id: 'cont', title: 'Continental ambitions', desc: 'Buy a Continental operating license.', reward: 500e3, check: s => s.license >= 1 },
    { id: 'profit1m', title: 'Seven figures', desc: 'Make $1M net profit in one month.', reward: 750e3, check: s => !!s.done.profit1m },
    { id: 'cities20', title: 'Twenty cities', desc: 'Serve 20 airports.', reward: 1e6, check: s => servedAirports().length >= 20 },
    { id: 'beat1', title: 'Pecking order', desc: 'Overtake a rival in company value.', reward: 1e6, check: s => { const lb = leaderboard(); return lb.findIndex(x => x.player) < lb.length - 1; } },
    { id: 'atlantic', title: 'Across the pond', desc: 'Fly a route across the Atlantic.', reward: 2e6, check: s => s.routes.some(r => crosses(r, ['na', 'sa'], ['eu', 'af', 'me'])) },
    { id: 'pacific', title: 'Pacific crossing', desc: 'Fly a route across the Pacific.', reward: 2e6, check: s => s.routes.some(r => crosses(r, ['na', 'sa'], ['as', 'oc'])) },
    { id: 'pax1m', title: 'One million', desc: 'Carry 1,000,000 passengers.', reward: 2e6, check: s => s.paxTotal >= 1e6 },
    { id: 'longhaul', title: 'Ultra long haul', desc: 'Fly a route longer than 10,000 km.', reward: 3e6, check: s => s.routes.some(r => dist(r.a, r.b) >= 10000) },
    { id: 'fleet50', title: 'Fleet of fifty', desc: 'Operate 50 aircraft.', reward: 5e6, check: s => s.planes.length >= 50 },
    { id: 'regions', title: 'Seven regions', desc: 'Serve every region of the world.', reward: 8e6, check: s => s.stats.regions.length >= 7 },
    { id: 'top3', title: 'Podium', desc: 'Reach the top 3 by company value.', reward: 5e6, check: s => leaderboard().findIndex(x => x.player) <= 2 },
    { id: 'a380', title: 'Superjumbo', desc: 'Operate an Airbus A380.', reward: 5e6, check: s => s.planes.some(p => p.t === 'a388') },
    { id: 'concorde', title: 'Mach 2', desc: 'Put a Concorde on a route.', reward: 5e6, check: s => s.planes.some(p => p.t === 'conc' && p.route) },
    { id: 'acquire', title: 'Hostile takeover', desc: 'Acquire a rival airline.', reward: 10e6, check: s => !!s.done.acquire },
    { id: 'value1b', title: 'Billion-dollar airline', desc: 'Reach a company value of $1B.', reward: 10e6, check: s => companyValue() >= 1e9 },
    { id: 'number1', title: 'World’s largest airline', desc: 'Become #1 on the leaderboard.', reward: 25e6, check: s => leaderboard()[0].player }
  ];
  function crosses(r, g1, g2) {
    const A = AIRPORTS[r.a].region, B = AIRPORTS[r.b].region;
    return (g1.includes(A) && g2.includes(B)) || (g1.includes(B) && g2.includes(A));
  }
  function unlock(id) { if (!state.done[id]) { state.done[id] = state.time; } }
  function checkGoals() {
    for (const g of GOALS) {
      if (state.done['_r_' + g.id]) continue;
      if (g.check(state)) {
        state.done[g.id] = state.done[g.id] || state.time;
        state.done['_r_' + g.id] = true;
        income('bonus', g.reward);
        news(`Goal complete: ${g.title}. Bonus ${money(g.reward)}.`, 'good');
        emit('goal', { g });
      }
    }
  }
  function activeGoals(n) { return GOALS.filter(g => !state.done['_r_' + g.id]).slice(0, n || 3); }
  function onLevelUp(L) {
    const unlocked = AIRCRAFT.filter(a => a.lvl === L).map(a => a.name);
    news(`Level up! ${state.airline.name} is now a ${LEVELS[L - 1].name} airline.${unlocked.length ? ' New aircraft: ' + unlocked.join(', ') + '.' : ''}`, 'good');
    emit('levelup', { level: L, unlocked });
    checkGoals();
  }
  function trackNetwork() {
    const regions = new Set(state.stats.regions), countries = new Set(state.stats.countries);
    for (const r of state.routes) for (const ap of [r.a, r.b]) { regions.add(AIRPORTS[ap].region); countries.add(AIRPORTS[ap].country); }
    state.stats.regions = [...regions];
    state.stats.countries = [...countries];
  }

  // ---------- misc ----------
  function news(text, kind) {
    state.news.unshift({ t: state.time, text, kind: kind || 'info' });
    if (state.news.length > 80) state.news.pop();
    emit('news', { text, kind });
  }
  function money(v, plain) {
    const sign = v < 0 ? '-' : '';
    const a = Math.abs(v);
    let s;
    if (a >= 1e9) s = (a / 1e9).toFixed(a >= 1e10 ? 1 : 2) + 'B';
    else if (a >= 1e6) s = (a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2) + 'M';
    else if (a >= 1e4) s = (a / 1e3).toFixed(0) + 'k';
    else if (a >= 1e3) s = (a / 1e3).toFixed(1) + 'k';
    else s = a.toFixed(0);
    return plain ? sign + s : sign + '$' + s;
  }

  const G = {
    D, SERVICE, LICENSES, CAMPAIGNS, GOALS, LEVELS, WEIGHT, BASE_COST, NEARBY_KM,
    get state() { return state; },
    on, emit, newGame, load, tick, date, dist, pairKey, gcPoints, mercY, refFare, marketDemand,
    flightHours, turnHours, isHub, hasBase, level, levelIndex, maxHubs, hubCount, baseCost, hubCost,
    apAllowed, routeAllowed, homeAllowed, planeValue, companyValue, assets, creditLimit, loanRate,
    routeCapacity, rivalCap, rivalsOn, demandFor, fareOf, planesOn, routeById: id => routeById.get(id),
    assignPlane, unassignPlane, serviceNow, buyPlane, sellPlane, openBase, makeHub, closeBase,
    createRoute, closeRoute, setFare, setService, buyLicense, campaignCost, runCampaign, borrow, repay,
    estimate, estimateFleet, suggestFare, localHour, legsPerDay, maintHour, routeStats, routeProfit7, planeProfitDay, activeGoals, leaderboard, acquirePrice, acquireRival,
    servedAirports, netOf, COST_KEYS, money, repMult, closedAp, hubMult, routesAt
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G;
  else root.G = G;
})(typeof window !== 'undefined' ? window : globalThis);
