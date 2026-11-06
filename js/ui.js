// DOM user interface: HUD, panel tabs, map cards, route planner, modals, toasts.
(function (root) {
  'use strict';
  const G = root.G, MV = root.MapView;
  const { AIRPORTS, AIRCRAFT, AIRCRAFT_BY_ID, LEVELS, COUNTRIES, REGIONS, SIZE_NAMES, LIVERY_COLORS, AIRLINE_NAMES } = root.DATA;

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const int = n => Math.round(n).toLocaleString('en-US');
  const money = v => G.money(v);
  const pct = v => Math.round(v * 100) + '%';
  const km = d => int(d) + ' km';
  const hm = h => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
  const AP = i => AIRPORTS[i];
  const S = () => G.state;
  const signed = v => (v >= 0 ? '+' : '') + money(v);
  const cls = v => v >= 0 ? 'pos' : 'neg';

  const ui = {
    tab: 'hq', fleetFilter: 'all', routeSort: 'profit', openRoute: null, pending: null, pendingAt: 0,
    market: { locked: false, deliver: null }, search: '', card: null, planner: null, panelOpen: window.innerWidth > 860,
    lastPanel: 0, pointerInPanel: false, speed: 1
  };

  const TABS = [
    ['hq', 'HQ'], ['fleet', 'Fleet'], ['routes', 'Routes'], ['market', 'Buy'], ['airports', 'Airports'],
    ['finance', 'Money'], ['world', 'World'], ['settings', 'Options']
  ];

  // ---------- helpers ----------
  function toast(html, kind, ms) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.innerHTML = html;
    $('#toasts').appendChild(el);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms || 4200);
  }
  function result(r) {
    if (!r) return;
    if (r.msg) toast(esc(r.msg), r.ok ? 'good' : 'bad');
    refresh(true);
  }
  function askConfirm(key) {
    if (ui.pending === key && performance.now() - ui.pendingAt < 4000) { ui.pending = null; return true; }
    ui.pending = key; ui.pendingAt = performance.now();
    refresh(true);
    setTimeout(() => { if (ui.pending === key) { ui.pending = null; refresh(true); } }, 4100);
    return false;
  }
  const isPending = key => ui.pending === key && performance.now() - ui.pendingAt < 4000;
  function apLabel(i) { const a = AP(i); return `<b class="code">${a.code}</b> ${esc(a.city)}`; }
  function bar(v, kind) { return `<span class="bar ${kind || ''}"><i style="width:${Math.max(0, Math.min(100, v * 100)).toFixed(1)}%"></i></span>`; }
  function condKind(c) { return c >= 70 ? 'good' : c >= 50 ? 'warn' : 'bad'; }
  function planeStatus(p) {
    const t = AIRCRAFT_BY_ID[p.t];
    if (p.st === 'fly') {
      const left = (1 - p.prog) * p.dur;
      return `<span class="st fly">${p.kind === 'ferry' ? 'Ferrying' : 'Flying'}</span> ${AP(p.from).code} → ${AP(p.to).code} · ${p.kind === 'ferry' ? 'empty' : int(p.pax) + '/' + t.seats + ' pax'} · lands in ${hm(left)}`;
    }
    if (p.st === 'maint') return `<span class="st maint">${p.repair ? 'Repairs' : 'Hangar'}</span> at ${AP(p.at).code} · ${hm(p.timer)} left`;
    if (p.st === 'ground') return `<span class="st ground">${p.holdReason ? 'Holding' : 'Turnaround'}</span> at ${AP(p.at).code}${p.holdReason ? ' · ' + esc(p.holdReason) : ''}`;
    return `<span class="st idle">Idle</span> at ${AP(p.at).code}`;
  }
  function routeName(r) { return `${AP(r.a).code} ⇄ ${AP(r.b).code}`; }
  function localTime(i) {
    const h = G.localHour(i, S().time);
    return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  }
  function typeTag(t) { return `<span class="tag">${esc(t.cls)}</span>`; }

  // ---------- HUD ----------
  let hudLast = 0;
  function updateHud(force) {
    const now = performance.now();
    if (!force && now - hudLast < 200) return;
    hudLast = now;
    const s = S();
    const d = G.date();
    const L = G.levelIndex();
    $('#hud-name').textContent = s.airline.name;
    $('#hud-level').textContent = `Lv ${L + 1} · ${LEVELS[L].name}`;
    $('#hud-dot').style.background = s.airline.color;
    setText('#hud-cash', money(s.cash), s.cash < 0 ? 'neg' : '');
    setText('#hud-value', money(G.companyValue()));
    setText('#hud-rep', s.rep.toFixed(0) + '/100');
    setText('#hud-fuel', '$' + s.fuel.toFixed(2) + '/kg');
    $('#hud-date').textContent = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    $('#hud-time').textContent = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
    const next = LEVELS[L + 1];
    const prog = next ? (s.paxTotal - LEVELS[L].pax) / (next.pax - LEVELS[L].pax) : 1;
    $('#hud-xp').style.width = (prog * 100).toFixed(1) + '%';
    document.documentElement.style.setProperty('--livery', s.airline.color);
  }
  function setText(sel, text, c) { const el = $(sel); if (el.textContent !== text) el.textContent = text; if (c !== undefined) el.className = c; }

  function setSpeed(n) {
    ui.speed = n;
    document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', +b.dataset.speed === n));
  }

  // ---------- goals card ----------
  function renderGoals() {
    const el = $('#goals');
    const goals = G.activeGoals(3);
    const doneN = G.GOALS.filter(g => S().done['_r_' + g.id]).length;
    el.innerHTML = `<div class="goals-head"><span>Goals</span><span class="dim">${doneN}/${G.GOALS.length}</span></div>` +
      goals.map(g => `<div class="goal"><div><b>${esc(g.title)}</b><div class="dim">${esc(g.desc)}</div></div><span class="reward">${money(g.reward)}</span></div>`).join('') +
      (goals.length ? '' : '<div class="goal"><b>Every goal complete.</b></div>');
  }

  // ---------- panel ----------
  function renderTabs() {
    $('#tabs').innerHTML = TABS.map(([id, label]) => `<button data-tab="${id}" class="${ui.tab === id ? 'on' : ''}" aria-pressed="${ui.tab === id}">${label}</button>`).join('');
  }
  function refresh(force) {
    renderGoals();
    renderPanel(force);
    if (force || !ui.pointerDown) renderCard();
    if (ui.planner && force) renderPlanner();
  }
  function interacting() {
    const a = document.activeElement;
    return ui.pointerInPanel || ui.pointerDown || (a && $('#panel').contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName));
  }
  function renderPanel(force) {
    if (!force && interacting()) return;
    ui.lastPanel = performance.now();
    const body = $('#panel-body');
    const top = body.scrollTop;
    const fn = { hq: tabHQ, fleet: tabFleet, routes: tabRoutes, market: tabMarket, airports: tabAirports, finance: tabFinance, world: tabWorld, settings: tabSettings }[ui.tab];
    body.innerHTML = fn();
    body.scrollTop = top;
    if (ui.tab === 'finance') drawFinanceChart();
    if (ui.tab === 'world') drawFuelChart();
  }

  // ---- HQ
  function tabHQ() {
    const s = S();
    const L = G.levelIndex(), next = LEVELS[L + 1];
    const prog = next ? (s.paxTotal - LEVELS[L].pax) / (next.pax - LEVELS[L].pax) : 1;
    const unlocks = next ? AIRCRAFT.filter(a => a.lvl === L + 2).map(a => a.name) : [];
    const flying = s.planes.filter(p => p.st === 'fly').length;
    const idle = s.planes.filter(p => p.st === 'idle');
    const days7 = s.fin.days.slice(-7);
    const net7 = days7.length ? days7.reduce((a, d) => a + G.netOf(d), 0) / days7.length : 0;
    const losing = s.routes.filter(r => r.d.length > 2 && G.routeProfit7(r) < 0);
    const worn = s.planes.filter(p => p.cond < 50);
    const lic = G.LICENSES[s.license], nextLic = G.LICENSES[s.license + 1];
    const alerts = [];
    if (idle.length) alerts.push(`<div class="alert warn"><b>${idle.length} idle aircraft</b> earning nothing. <button class="link" data-tab="fleet">Assign them</button></div>`);
    if (losing.length) alerts.push(`<div class="alert bad"><b>${losing.length} route${losing.length > 1 ? 's' : ''} losing money:</b> ${losing.slice(0, 4).map(routeName).join(', ')}. Try a lower fare, a smaller plane, or close it.</div>`);
    if (worn.length) alerts.push(`<div class="alert warn"><b>${worn.length} aircraft below 50% condition.</b> They can break down. Service them in Fleet.</div>`);
    if (s.cash < 0) alerts.push(`<div class="alert bad"><b>You are overdrawn.</b> Borrow in Money, sell aircraft, or cut losing routes.</div>`);
    for (const e of s.events.filter(e => e.closed && G.servedAirports().includes(e.ap))) alerts.push(`<div class="alert bad"><b>${esc(e.text)}.</b> Flights are holding for about ${Math.ceil(e.until - s.time)}h.</div>`);
    return `
      <section class="block level-block">
        <div class="level-row"><div class="lv-badge">${L + 1}</div><div><div class="eyebrow">Airline level</div><div class="lv-name">${LEVELS[L].name}</div></div></div>
        ${bar(prog, 'signal')}
        <div class="dim small">${next ? `${int(s.paxTotal)} / ${int(next.pax)} passengers to <b>${next.name}</b>${unlocks.length ? `. Unlocks ${esc(unlocks.join(', '))}.` : '.'}` : `${int(s.paxTotal)} passengers carried. Top level reached.`}</div>
      </section>
      ${alerts.length ? `<section class="block">${alerts.join('')}</section>` : ''}
      <section class="block">
        <h3>Right now</h3>
        <div class="kpis">
          <div><label>In the air</label><b>${flying}<small>/${s.planes.length}</small></b></div>
          <div><label>Passengers today</label><b>${int(s.fin.today.pax)}</b></div>
          <div><label>Net per day (7d)</label><b class="${cls(net7)}">${signed(net7)}</b></div>
          <div><label>Routes · airports</label><b>${s.routes.length}<small> · ${Object.keys(s.bases).length}</small></b></div>
        </div>
      </section>
      <section class="block">
        <h3>Goals <span class="dim">${G.GOALS.filter(g => s.done['_r_' + g.id]).length} of ${G.GOALS.length}</span></h3>
        ${G.activeGoals(4).map(g => `<div class="row-goal"><div><b>${esc(g.title)}</b><div class="dim small">${esc(g.desc)}</div></div><span class="reward">${money(g.reward)}</span></div>`).join('') || '<div class="dim">All goals complete. You run the skies.</div>'}
      </section>
      <section class="block">
        <h3>Cabin service</h3>
        <div class="seg">${G.SERVICE.map((sv, i) => `<button data-act="service" data-v="${i}" class="${s.service === i ? 'on' : ''}">${sv.name}</button>`).join('')}</div>
        <div class="dim small">${esc(G.SERVICE[s.service].desc)} Fares ×${G.SERVICE[s.service].fare.toFixed(2)}, about $${G.SERVICE[s.service].cost} per passenger on short hops.</div>
      </section>
      <section class="block">
        <h3>Traffic rights</h3>
        <div class="lic"><span class="tag signal">${esc(lic.name)}</span> <span class="dim small">${esc(lic.desc)}</span></div>
        ${nextLic ? `<div class="lic-next"><div><b>${esc(nextLic.name)}</b><div class="dim small">${esc(nextLic.desc)} Needs level ${nextLic.lvl}.</div></div>
          <button class="btn ${G.level() >= nextLic.lvl ? 'primary' : ''}" data-act="license" ${G.level() < nextLic.lvl ? 'disabled' : ''}>${money(nextLic.cost)}</button></div>` : ''}
      </section>
      <section class="block">
        <h3>Marketing</h3>
        ${G.CAMPAIGNS.map(c => {
          const running = s.campaigns.filter(x => x.type === c.id);
          const locked = G.level() < c.lvl;
          const costTxt = c.id === 'local' ? 'from ' + money(G.campaignCost('local', s.airline.home) * 0.5) : money(G.campaignCost(c.id));
          return `<div class="camp"><div><b>${esc(c.name)}</b><div class="dim small">${esc(c.desc)}${running.length ? ` <span class="good">Running${c.id === 'local' ? ' in ' + running.map(x => AP(x.ap).code).join(', ') : ''}: ${Math.ceil((running[0].until - s.time) / 24)} days left.</span>` : ''}</div></div>
          ${c.id === 'local' ? `<div class="camp-local"><select id="camp-ap" aria-label="Airport for billboards">${Object.keys(s.bases).map(k => `<option value="${k}">${AP(k).code} · ${money(G.campaignCost('local', +k))}</option>`).join('')}</select><button class="btn" data-act="campaign" data-v="local">Run</button></div>`
            : `<button class="btn" data-act="campaign" data-v="${c.id}" ${locked ? 'disabled' : ''}>${locked ? 'Lv ' + c.lvl : costTxt}</button>`}</div>`;
        }).join('')}
      </section>`;
  }

  // ---- Fleet
  function tabFleet() {
    const s = S();
    const counts = { all: s.planes.length, idle: 0, fly: 0, ground: 0, maint: 0 };
    for (const p of s.planes) counts[p.st]++;
    let list = s.planes.slice();
    if (ui.fleetFilter !== 'all') list = list.filter(p => p.st === ui.fleetFilter);
    list.sort((a, b) => (a.route ? 1 : 0) - (b.route ? 1 : 0) || AIRCRAFT_BY_ID[b.t].seats - AIRCRAFT_BY_ID[a.t].seats || a.id - b.id);
    const chips = [['all', 'All'], ['idle', 'Idle'], ['fly', 'Flying'], ['ground', 'On ground'], ['maint', 'Hangar']];
    return `
      <section class="block">
        <div class="row-between"><h3>${s.planes.length} aircraft</h3><button class="btn primary" data-tab="market">Buy aircraft</button></div>
        <div class="chips">${chips.map(([k, l]) => `<button data-act="fleetFilter" data-v="${k}" class="${ui.fleetFilter === k ? 'on' : ''}">${l} <span>${counts[k] || 0}</span></button>`).join('')}</div>
        <div class="dim small">Auto-service at ${s.settings.autoService}% condition. Hubs service faster and cheaper.</div>
      </section>
      <section class="list">
        ${list.length ? list.map(planeRow).join('') : '<div class="empty">No aircraft here.</div>'}
      </section>`;
  }
  function planeRow(p) {
    const s = S();
    const t = AIRCRAFT_BY_ID[p.t];
    const r = p.route ? G.routeById(p.route) : null;
    const opts = s.routes.filter(x => G.dist(x.a, x.b) <= t.range);
    const prof = G.planeProfitDay(p);
    const sellKey = 'sell' + p.id;
    const val = G.planeValue(p);
    return `<article class="item plane ${p.st}">
      <div class="item-head"><div><b class="reg">${esc(p.reg)}</b> <span>${esc(t.name)}</span></div><span class="tag ${p.own === 'lease' ? '' : 'own'}">${p.own === 'lease' ? 'Leased' : 'Owned'}</span></div>
      <div class="status">${planeStatus(p)}</div>
      <div class="metrics">
        <div><label>Route</label>${r ? `<b>${routeName(r)}</b>` : '<b class="dim">none</b>'}</div>
        <div><label>Condition</label><b>${Math.round(p.cond)}%</b>${bar(p.cond / 100, condKind(p.cond))}</div>
        <div><label>Net/day</label><b class="${cls(prof)}">${signed(prof)}</b></div>
      </div>
      <div class="actions">
        <select data-act="assign" data-id="${p.id}" aria-label="Assign ${esc(p.reg)} to a route">
          <option value="">${r ? 'Unassign' : 'Assign to route…'}</option>
          ${opts.map(x => `<option value="${x.id}" ${x.id === p.route ? 'selected' : ''}>${routeName(x)} · ${km(G.dist(x.a, x.b))}</option>`).join('')}
        </select>
        <button class="btn" data-act="servicePlane" data-id="${p.id}" ${p.st === 'maint' ? 'disabled' : ''}>Service</button>
        <button class="btn ${isPending(sellKey) ? 'danger' : ''}" data-act="sell" data-id="${p.id}" ${p.st === 'fly' ? 'disabled' : ''}>${isPending(sellKey) ? 'Confirm' : p.own === 'lease' ? 'Return' : 'Sell ' + money(val)}</button>
      </div>
    </article>`;
  }

  // ---- Routes
  function tabRoutes() {
    const s = S();
    let list = s.routes.map(r => ({ r, st: G.routeStats(r) }));
    const sorts = { profit: (a, b) => b.st.profitDay - a.st.profitDay, lf: (a, b) => b.st.lf - a.st.lf, dist: (a, b) => G.dist(b.r.a, b.r.b) - G.dist(a.r.a, a.r.b), new: (a, b) => b.r.opened - a.r.opened };
    list.sort(sorts[ui.routeSort]);
    const total = list.reduce((a, x) => a + x.st.profitDay, 0);
    return `
      <section class="block">
        <div class="row-between"><h3>${s.routes.length} routes <span class="dim">${signed(total)}/day</span></h3><button class="btn primary" data-act="plan">New route</button></div>
        <div class="chips">${[['profit', 'Most profitable'], ['lf', 'Fullest'], ['dist', 'Longest'], ['new', 'Newest']].map(([k, l]) => `<button data-act="routeSort" data-v="${k}" class="${ui.routeSort === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="dim small">Load factor and profit use the last 7 full days. Fare multiplier 1.00× is the market rate for the distance.</div>
      </section>
      <section class="list">${list.length ? list.map(x => routeRow(x.r, x.st)).join('') : '<div class="empty">No routes yet. Click any airport on the map, or press New route.</div>'}</section>`;
  }
  function routeRow(r, st) {
    const s = S();
    const planes = G.planesOn(r);
    const d = G.dist(r.a, r.b);
    const cap = G.routeCapacity(r);
    const rivals = G.rivalsOn(r.a, r.b);
    const open = ui.openRoute === r.id;
    const idle = s.planes.filter(p => !p.route && AIRCRAFT_BY_ID[p.t].range >= d);
    const fare = G.fareOf(r, null);
    const lfNow = cap > 0 ? Math.min(1, r.demand / cap) : 0;
    const closeKey = 'close' + r.id;
    const sug = G.suggestFare(r.a, r.b, Math.max(cap, 1));
    return `<article class="item route ${open ? 'open' : ''}">
      <div class="item-head" data-act="toggleRoute" data-id="${r.id}"><div><b class="route-name">${routeName(r)}</b> <span class="dim">${km(d)} · ${planes.length} aircraft</span></div><span class="${cls(st.profitDay)}">${signed(st.profitDay)}/d</span></div>
      <div class="metrics">
        <div><label>Load factor</label><b>${st.seats ? pct(st.lf) : '–'}</b>${bar(st.lf, st.lf > 0.85 ? 'good' : st.lf > 0.6 ? 'warn' : 'bad')}</div>
        <div><label>Pax/day</label><b>${int(st.pax / st.days)}</b></div>
        <div><label>Demand vs seats</label><b class="${lfNow >= 1 ? 'good' : ''}">${int(r.demand)}<small>/${int(cap)}</small></b></div>
      </div>
      <div class="fare">
        <label>Fare</label>
        <button class="btn sq" data-act="fare" data-id="${r.id}" data-v="-0.05" aria-label="Lower fare">−</button>
        <b class="fare-val">$${int(fare)}</b><span class="dim">×${r.fare.toFixed(2)}</span>
        <button class="btn sq" data-act="fare" data-id="${r.id}" data-v="0.05" aria-label="Raise fare">+</button>
        <button class="btn" data-act="fareSet" data-id="${r.id}" data-v="${sug}" title="Fare that roughly fills your seats">Fill seats ×${sug.toFixed(2)}</button>
      </div>
      ${open ? `<div class="route-detail">
        <div class="dim small">Waiting now: ${int(r.pool[0])} at ${AP(r.a).code}, ${int(r.pool[1])} at ${AP(r.b).code}. Market ${int(G.marketDemand(r.a, r.b))}/day each way before price and competition.</div>
        <div class="small">${rivals.length ? 'Competing: ' + rivals.map(x => `<span class="rival" style="--c:${x.color}">${esc(x.name)}</span>`).join(' ') : '<span class="good">No competition on this route.</span>'}</div>
        <div class="chips small">${planes.map(p => `<button data-act="unassign" data-id="${p.id}" title="Remove from route">${esc(p.reg)} · ${esc(AIRCRAFT_BY_ID[p.t].name)} ✕</button>`).join('') || '<span class="dim">No aircraft on this route.</span>'}</div>
        <div class="actions">
          <select data-act="addPlane" data-id="${r.id}" aria-label="Add an idle aircraft"><option value="">Add idle aircraft…</option>${idle.map(p => `<option value="${p.id}">${esc(p.reg)} · ${esc(AIRCRAFT_BY_ID[p.t].name)} at ${AP(p.at).code}</option>`).join('')}</select>
          <button class="btn" data-act="buyFor" data-id="${r.id}">Buy for route</button>
          <button class="btn" data-act="showRoute" data-id="${r.id}">Map</button>
          <button class="btn ${isPending(closeKey) ? 'danger' : ''}" data-act="closeRoute" data-id="${r.id}">${isPending(closeKey) ? 'Confirm close' : 'Close'}</button>
        </div>
        <div class="dim small">Lifetime: ${int(r.tot.pax)} passengers, ${int(r.tot.fl)} flights, ${signed(r.tot.rev - r.tot.cost)} net.</div>
      </div>` : ''}
    </article>`;
  }

  // ---- Market
  function tabMarket() {
    const s = S();
    const L = G.level();
    const bases = Object.keys(s.bases).map(Number);
    if (ui.market.deliver === null || !s.bases[ui.market.deliver]) ui.market.deliver = s.airline.home;
    const list = AIRCRAFT.filter(a => ui.market.locked || a.lvl <= L + 1);
    return `
      <section class="block">
        <h3>Aircraft market</h3>
        <div class="field"><label for="deliver">Deliver to</label><select id="deliver" data-act="deliver">${bases.map(b => `<option value="${b}" ${b === ui.market.deliver ? 'selected' : ''}>${AP(b).code} · ${esc(AP(b).city)}${G.isHub(b) ? ' (hub)' : ''}</option>`).join('')}</select></div>
        <div class="dim small">Buy outright, or lease for 8% up front plus 1.3% of the list price every month. Leased aircraft can be returned any time for one month's fee.</div>
        <label class="check"><input type="checkbox" id="mk-locked" data-act="mkLocked" ${ui.market.locked ? 'checked' : ''}> Show every aircraft, including far-off unlocks</label>
      </section>
      <section class="list">${list.map(a => marketCard(a, L)).join('')}</section>`;
  }
  function marketCard(a, L) {
    const s = S();
    const locked = a.lvl > L;
    const owned = s.planes.filter(p => p.t === a.id).length;
    const perSeat = a.burn * 100 / a.seats;
    return `<article class="item ac ${locked ? 'locked' : ''}">
      <div class="item-head"><div><b>${esc(a.name)}</b> ${typeTag(a)}</div>${owned ? `<span class="tag own">${owned} in fleet</span>` : ''}</div>
      <div class="specs">
        <div><label>Seats</label><b>${a.seats}</b></div>
        <div><label>Range</label><b>${int(a.range)}<small> km</small></b></div>
        <div><label>Speed</label><b>${int(a.speed)}<small> km/h</small></b></div>
        <div><label>Fuel/seat</label><b>${perSeat.toFixed(1)}<small> kg/100km</small></b></div>
      </div>
      ${a.premium ? '<div class="dim small">Supersonic. Passengers pay 2.6× fares, and it burns fuel like nothing else.</div>' : ''}
      <div class="actions">
        ${locked ? `<span class="dim">Unlocks at level ${a.lvl} · ${LEVELS[a.lvl - 1].name}</span><span class="price">${money(a.price)}</span>`
          : `<button class="btn primary" data-act="buy" data-v="${a.id}" ${s.cash < a.price ? 'disabled' : ''}>Buy ${money(a.price)}</button>
             <button class="btn" data-act="lease" data-v="${a.id}" ${s.cash < a.price * 0.08 ? 'disabled' : ''}>Lease ${money(a.price * 0.08)} + ${money(a.price * 0.013)}/mo</button>`}
      </div>
    </article>`;
  }

  // ---- Airports
  function tabAirports() {
    const s = S();
    const bases = Object.keys(s.bases).map(Number).sort((a, b) => (G.isHub(b) - G.isHub(a)) || AP(b).size - AP(a).size);
    const q = ui.search.trim().toLowerCase();
    const results = q ? AIRPORTS.filter(a => a.code.toLowerCase().includes(q) || a.city.toLowerCase().includes(q) || COUNTRIES[a.country][0].toLowerCase().includes(q)).slice(0, 14) : [];
    return `
      <section class="block">
        <h3>Find an airport</h3>
        <input id="ap-search" type="search" placeholder="City, code or country" value="${esc(ui.search)}" data-act="search" autocomplete="off">
        ${results.length ? `<div class="results">${results.map(a => `<button class="result" data-act="gotoAp" data-id="${a.i}"><b class="code">${a.code}</b><span>${esc(a.city)}, ${esc(COUNTRIES[a.country][0])}</span><span class="dim">${SIZE_NAMES[a.size]}</span></button>`).join('')}</div>` : q ? '<div class="dim small">No airport matches.</div>' : `<div class="dim small">${AIRPORTS.length} airports worldwide.</div>`}
      </section>
      <section class="block"><div class="row-between"><h3>Your airports</h3><span class="dim">${G.hubCount()}/${G.maxHubs()} hubs</span></div>
        <div class="dim small">Hubs add 12% demand plus 1.5% per route there (up to +30% more), cut landing fees by 30%, and turn aircraft around faster.</div></section>
      <section class="list">${bases.map(b => {
        const a = AP(b), hub = G.isHub(b), n = G.routesAt(b);
        const rent = G.BASE_COST[a.size] * 0.04 * (hub ? 2 : 1);
        const closeKey = 'base' + b;
        return `<article class="item">
          <div class="item-head" data-act="gotoAp" data-id="${b}"><div>${apLabel(b)} ${hub ? '<span class="tag signal">Hub</span>' : ''}</div><span class="dim">${SIZE_NAMES[a.size]}</span></div>
          <div class="metrics"><div><label>Routes</label><b>${n}</b></div><div><label>Rent</label><b>${money(rent)}<small>/mo</small></b></div><div><label>Local time</label><b>${localTime(b)}</b></div></div>
          <div class="actions">
            ${hub ? '' : `<button class="btn" data-act="hub" data-id="${b}">Make hub ${money(G.hubCost(b))}</button>`}
            <button class="btn" data-act="planFrom" data-id="${b}">Route from here</button>
            ${b === s.airline.home ? '' : `<button class="btn ${isPending(closeKey) ? 'danger' : ''}" data-act="closeBase" data-id="${b}">${isPending(closeKey) ? 'Confirm' : 'Close'}</button>`}
          </div></article>`;
      }).join('')}</section>`;
  }

  // ---- Finance
  function tabFinance() {
    const s = S();
    const last30 = s.fin.days.slice(-30);
    const sum = k => last30.reduce((a, d) => a + d[k], 0);
    const mon = s.fin.mon;
    const rows = [['Ticket revenue', 'rev', 1], ['Goal bonuses', 'bonus', 1], ['Fuel', 'fuel'], ['Crew', 'crew'], ['Maintenance', 'maint'], ['Airport & nav fees', 'fees'], ['Service & sales', 'svc'], ['Leases', 'lease'], ['Gate rent', 'rent'], ['Insurance', 'ins'], ['Head office', 'ovh'], ['Marketing', 'mkt'], ['Interest', 'int']];
    const credit = G.creditLimit();
    const months = s.fin.months.slice(-12).reverse();
    return `
      <section class="block">
        <div class="kpis">
          <div><label>Cash</label><b class="${cls(s.cash)}">${money(s.cash)}</b></div>
          <div><label>Company value</label><b>${money(G.companyValue())}</b></div>
          <div><label>Loan</label><b>${money(s.loan)}</b></div>
          <div><label>Credit left</label><b>${money(credit)}</b></div>
        </div>
      </section>
      <section class="block">
        <h3>Bank <span class="dim">${(G.loanRate() * 100).toFixed(1)}% a year, interest paid monthly</span></h3>
        <div class="btn-row">${[250e3, 1e6, 10e6, 100e6].filter(v => v <= credit).map(v => `<button class="btn" data-act="borrow" data-v="${v}">Borrow ${money(v)}</button>`).join('')}${credit > 0 ? `<button class="btn" data-act="borrow" data-v="${credit}">Max ${money(credit)}</button>` : '<span class="dim small">No credit available.</span>'}</div>
        ${s.loan > 0 ? `<div class="btn-row">${[250e3, 1e6, 10e6].filter(v => v < s.loan).map(v => `<button class="btn" data-act="repay" data-v="${v}">Repay ${money(v)}</button>`).join('')}<button class="btn" data-act="repay" data-v="${s.loan}">Repay all</button></div>` : ''}
        <div class="dim small">Better reputation means cheaper money. Your limit grows with your assets.</div>
      </section>
      <section class="block">
        <h3>Daily net profit <span class="dim">last 60 days</span></h3>
        <canvas id="fin-chart" height="120" aria-label="Bar chart of daily net profit"></canvas>
      </section>
      <section class="block">
        <h3>Profit and loss</h3>
        <table class="pl"><thead><tr><th></th><th>Last 30 days</th><th>This month</th></tr></thead><tbody>
        ${rows.map(([l, k, inc]) => `<tr><td>${l}</td><td class="${inc && sum(k) ? 'pos' : ''}">${inc || !sum(k) ? '' : '−'}${money(sum(k))}</td><td class="${inc && mon[k] ? 'pos' : ''}">${inc || !mon[k] ? '' : '−'}${money(mon[k])}</td></tr>`).join('')}
        <tr class="total"><td>Net</td><td class="${cls(last30.reduce((a, d) => a + G.netOf(d), 0))}">${money(last30.reduce((a, d) => a + G.netOf(d), 0))}</td><td class="${cls(G.netOf(mon))}">${money(G.netOf(mon))}</td></tr>
        <tr><td class="dim">Investments</td><td class="dim">${money(sum('inv'))}</td><td class="dim">${money(mon.inv)}</td></tr>
        </tbody></table>
        <div class="dim small">Gate rent, leases, insurance, head office and interest are charged on the 1st of each month. Investments (aircraft, gates, hubs, licenses) are not counted as costs.</div>
      </section>
      ${months.length ? `<section class="block"><h3>Monthly results</h3><table class="pl"><thead><tr><th>Month</th><th>Passengers</th><th>Revenue</th><th>Net</th></tr></thead><tbody>
        ${months.map(m => `<tr><td>${new Date(Date.UTC(Math.floor(m.key / 12), m.key % 12, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</td><td>${int(m.pax)}</td><td>${money(m.rev)}</td><td class="${cls(G.netOf(m))}">${money(G.netOf(m))}</td></tr>`).join('')}
      </tbody></table></section>` : ''}`;
  }
  function drawFinanceChart() {
    const c = $('#fin-chart');
    if (!c) return;
    const days = S().fin.days.slice(-60).map(d => G.netOf(d));
    days.push(G.netOf(S().fin.today));
    const w = c.clientWidth, h = 120, dpr = Math.min(2, devicePixelRatio || 1);
    c.width = w * dpr; c.height = h * dpr;
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    const st = getComputedStyle(document.documentElement);
    const max = Math.max(1, ...days.map(Math.abs));
    const zero = days.some(v => v < 0) ? h / 2 : h - 14;
    const scale = (days.some(v => v < 0) ? h / 2 - 10 : h - 24) / max;
    x.strokeStyle = st.getPropertyValue('--line'); x.lineWidth = 1;
    x.beginPath(); x.moveTo(0, zero + 0.5); x.lineTo(w, zero + 0.5); x.stroke();
    const bw = w / Math.max(30, days.length);
    days.forEach((v, i) => {
      x.fillStyle = v >= 0 ? st.getPropertyValue('--good') : st.getPropertyValue('--bad');
      x.globalAlpha = i === days.length - 1 ? 0.5 : 0.9;
      const bh = Math.abs(v) * scale;
      x.fillRect(i * bw + 1, v >= 0 ? zero - bh : zero, Math.max(1, bw - 2), bh);
    });
    x.globalAlpha = 1;
    x.fillStyle = st.getPropertyValue('--ink-dim');
    x.font = `11px ${root.FONT_MONO}`;
    x.fillText('max ' + money(Math.max(...days)), 4, 12);
    if (days.some(v => v < 0)) x.fillText('min ' + money(Math.min(...days)), 4, h - 4);
  }

  // ---- World
  function tabWorld() {
    const s = S();
    const lb = G.leaderboard();
    const L = G.level();
    return `
      <section class="block">
        <h3>Leaderboard <span class="dim">by company value</span></h3>
        <table class="lb"><tbody>
        ${lb.map((r, i) => {
          const rv = !r.player && s.rivals.find(x => x.id === r.id);
          const key = 'acq' + r.id;
          return `<tr class="${r.player ? 'me' : ''}"><td class="rank">${i + 1}</td><td><span class="dot" style="background:${r.color}"></span><b>${esc(r.name)}</b><div class="dim small">${r.routes} routes · hubs ${r.hubs.join(', ') || '–'}</div></td><td class="num">${money(r.value)}</td>
            <td>${rv ? `<button class="btn ${isPending(key) ? 'danger' : ''}" data-act="acquire" data-v="${r.id}" ${L < 5 ? 'disabled title="Needs level 5"' : ''}>${isPending(key) ? 'Confirm' : 'Buy ' + money(G.acquirePrice(rv))}</button>` : ''}</td></tr>`;
        }).join('')}
        </tbody></table>
        <div class="dim small">Rivals grow on their own and will move into your best routes. From level 5 you can buy one out: you get its aircraft and gates, and its routes stop competing with you.</div>
      </section>
      <section class="block">
        <h3>Jet fuel <span class="dim">$${s.fuel.toFixed(2)}/kg</span></h3>
        <canvas id="fuel-chart" height="70" aria-label="Line chart of jet fuel price over the last 120 days"></canvas>
      </section>
      <section class="block">
        <h3>Happening now</h3>
        ${s.events.length ? s.events.map(e => `<div class="event ${e.closed || (e.mult && e.mult < 1) ? 'bad' : 'good'}">${esc(e.text)}<span class="dim"> · ${Math.ceil((e.until - s.time) / 24 * 10) / 10} days</span></div>`).join('') : '<div class="dim">Clear skies everywhere.</div>'}
      </section>
      <section class="block">
        <h3>News</h3>
        <div class="news">${s.news.slice(0, 40).map(n => `<div class="n ${n.kind}"><span class="t">${G.date(n.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>${esc(n.text)}</div>`).join('')}</div>
      </section>`;
  }
  function drawFuelChart() {
    const c = $('#fuel-chart');
    if (!c) return;
    const h = S().fuelHist;
    const w = c.clientWidth, ht = 70, dpr = Math.min(2, devicePixelRatio || 1);
    c.width = w * dpr; c.height = ht * dpr;
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    const st = getComputedStyle(document.documentElement);
    const lo = Math.min(...h, 0.6), hi = Math.max(...h, 1.0);
    const px = i => h.length > 1 ? i / (h.length - 1) * (w - 4) + 2 : w / 2;
    const py = v => ht - 6 - (v - lo) / (hi - lo) * (ht - 14);
    x.strokeStyle = st.getPropertyValue('--line'); x.setLineDash([3, 3]);
    x.beginPath(); x.moveTo(0, py(0.8)); x.lineTo(w, py(0.8)); x.stroke(); x.setLineDash([]);
    x.beginPath(); h.forEach((v, i) => i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v)));
    x.strokeStyle = st.getPropertyValue('--signal'); x.lineWidth = 2; x.stroke();
    x.fillStyle = st.getPropertyValue('--signal');
    x.beginPath(); x.arc(px(h.length - 1), py(h[h.length - 1]), 3, 0, 7); x.fill();
    x.fillStyle = st.getPropertyValue('--ink-dim'); x.font = `11px ${root.FONT_MONO}`;
    x.fillText('$0.80 baseline', 4, py(0.8) - 4);
  }

  // ---- Settings
  function tabSettings() {
    const s = S();
    const ngKey = 'newgame';
    return `
      <section class="block">
        <h3>Airline</h3>
        <div class="field"><label for="set-name">Name</label><input id="set-name" maxlength="32" value="${esc(s.airline.name)}" data-act="rename"></div>
        <div class="field"><label>Livery</label><div class="swatches">${LIVERY_COLORS.map(c => `<button class="sw ${c === s.airline.color ? 'on' : ''}" style="background:${c}" data-act="color" data-v="${c}" aria-label="Livery color ${c}"></button>`).join('')}</div></div>
      </section>
      <section class="block">
        <h3>Map</h3>
        <label class="check"><input type="checkbox" id="opt-rivals" data-act="opt" data-v="rivals" ${s.settings.rivals ? 'checked' : ''}> Show rival routes and aircraft</label>
        <label class="check"><input type="checkbox" id="opt-labels" data-act="opt" data-v="labels" ${s.settings.labels ? 'checked' : ''}> Airport labels</label>
        <label class="check"><input type="checkbox" id="opt-popups" data-act="opt" data-v="popups" ${s.settings.popups ? 'checked' : ''}> Profit pop-ups when flights land</label>
      </section>
      <section class="block">
        <h3>Operations</h3>
        <div class="field"><label for="opt-auto">Send aircraft for service below</label><select id="opt-auto" data-act="autoService">${[40, 55, 70, 85].map(v => `<option value="${v}" ${s.settings.autoService === v ? 'selected' : ''}>${v}% condition</option>`).join('')}</select></div>
      </section>
      <section class="block">
        <h3>Save</h3>
        <div class="dim small">The game saves itself in this browser every game day. ${ui.lastSave ? 'Last saved ' + new Date(ui.lastSave).toLocaleTimeString() + '.' : ''}</div>
        <div class="btn-row"><button class="btn" data-act="save">Save now</button><button class="btn" data-act="export">Copy save code</button></div>
        <textarea id="import-box" rows="3" placeholder="Paste a save code here to load it"></textarea>
        <div class="btn-row"><button class="btn" data-act="import">Load save code</button></div>
      </section>
      <section class="block">
        <h3>New game</h3>
        <div class="dim small">Starts over with a fresh airline. Your current save is replaced.</div>
        <button class="btn ${isPending(ngKey) ? 'danger' : ''}" data-act="newgame">${isPending(ngKey) ? 'Confirm: start over' : 'Start a new airline'}</button>
      </section>
      <section class="block">
        <h3>Controls</h3>
        <div class="keys small"><span><kbd>Space</kbd> pause</span><span><kbd>1</kbd>–<kbd>4</kbd> speed</span><span><kbd>R</kbd> new route</span><span><kbd>H</kbd> home hub</span><span><kbd>+</kbd>/<kbd>−</kbd> zoom</span><span><kbd>Esc</kbd> close</span></div>
        <div class="dim small">Drag to pan, scroll or pinch to zoom. Click airports and aircraft for details. Map data: Natural Earth.</div>
      </section>`;
  }

  // ---------- map card ----------
  function showAirport(i) { ui.card = { type: 'ap', id: i }; MV.selected = i; renderCard(); }
  function showPlane(id) { ui.card = { type: 'plane', id }; MV.selected = 'p' + id; renderCard(); }
  function closeCard() { ui.card = null; MV.selected = null; MV.demandFrom = null; $('#card').hidden = true; }
  function renderCard() {
    const el = $('#card');
    if (!ui.card) { el.hidden = true; return; }
    const s = S();
    let html = '';
    if (ui.card.type === 'ap') {
      const i = ui.card.id, a = AP(i), b = s.bases[i];
      const routes = s.routes.filter(r => r.a === i || r.b === i);
      const rivals = s.rivals.filter(r => r.alive && (r.hubs.includes(i) || r.routes.some(x => x.a === i || x.b === i)));
      const evs = s.events.filter(e => e.ap === i);
      const allowed = G.apAllowed(i);
      const top = AIRPORTS.filter(x => x.i !== i).map(x => ({ x, d: G.marketDemand(i, x.i) })).sort((p, q) => q.d - p.d).slice(0, 5);
      html = `
        <div class="card-head"><div><div class="eyebrow">${esc(COUNTRIES[a.country][0])} · ${REGIONS[a.region]}</div><h2><span class="code">${a.code}</span> ${esc(a.city)}</h2></div><button class="x" data-act="closeCard" aria-label="Close">✕</button></div>
        <div class="card-meta"><span class="tag">${SIZE_NAMES[a.size]}</span>${a.tourist ? '<span class="tag">Tourist spot</span>' : ''}${b ? `<span class="tag signal">${b.hub ? 'Your hub' : 'Your base'}</span>` : ''}<span class="dim">Local ${localTime(i)}</span></div>
        ${evs.map(e => `<div class="event ${e.closed ? 'bad' : 'good'}">${esc(e.text)}</div>`).join('')}
        ${!allowed ? `<div class="alert warn small">Outside your traffic rights. Upgrade your license in HQ to fly here.</div>` : ''}
        <div class="kv"><span>Routes here</span><b>${routes.length ? routes.map(r => AP(r.a === i ? r.b : r.a).code).join(', ') : 'none yet'}</b></div>
        <div class="kv"><span>Rivals here</span><b>${rivals.length ? rivals.map(r => `<span class="rival" style="--c:${r.color}">${esc(r.name)}</span>`).join(' ') : 'none'}</b></div>
        <div class="kv"><span>Biggest markets</span><b class="small">${top.map(t => `${t.x.code} ${int(t.d)}`).join(' · ')}</b></div>
        <div class="actions">
          <button class="btn primary" data-act="planFrom" data-id="${i}" ${!allowed ? 'disabled' : ''}>Route from ${a.code}</button>
          ${!b ? `<button class="btn" data-act="openBase" data-id="${i}" ${!allowed ? 'disabled' : ''}>Open gates ${money(G.baseCost(i))}</button>` : !b.hub ? `<button class="btn" data-act="hub" data-id="${i}">Make hub ${money(G.hubCost(i))}</button>` : ''}
          <button class="btn ${MV.demandFrom === i ? 'on' : ''}" data-act="demand" data-id="${i}">${MV.demandFrom === i ? 'Hide demand' : 'Show demand'}</button>
        </div>`;
    } else {
      const p = s.planes.find(x => x.id === ui.card.id);
      if (!p) { closeCard(); return; }
      const t = AIRCRAFT_BY_ID[p.t];
      const r = p.route ? G.routeById(p.route) : null;
      html = `
        <div class="card-head"><div><div class="eyebrow">${esc(t.cls)} · ${p.own === 'lease' ? 'Leased' : 'Owned'}</div><h2><span class="code">${esc(p.reg)}</span> ${esc(t.name)}</h2></div><button class="x" data-act="closeCard" aria-label="Close">✕</button></div>
        <div class="status">${planeStatus(p)}</div>
        <div class="kv"><span>Route</span><b>${r ? routeName(r) : 'none'}</b></div>
        <div class="kv"><span>Condition</span><b>${bar(p.cond / 100, condKind(p.cond))} ${Math.round(p.cond)}%</b></div>
        <div class="kv"><span>Net per day</span><b class="${cls(G.planeProfitDay(p))}">${signed(G.planeProfitDay(p))}</b></div>
        <div class="kv"><span>Lifetime</span><b>${int(p.paxTotal)} pax · ${int(p.flights)} flights · ${int(p.hours)} h</b></div>
        <div class="actions"><button class="btn" data-act="servicePlane" data-id="${p.id}" ${p.st === 'maint' ? 'disabled' : ''}>Service</button><button class="btn" data-tab="fleet">Fleet</button>${r ? `<button class="btn" data-act="openRouteTab" data-id="${r.id}">Route</button>` : ''}</div>`;
    }
    if (el.innerHTML !== html) el.innerHTML = html;
    el.hidden = false;
  }

  // ---------- route planner ----------
  function openPlanner(opts) {
    const s = S();
    const from = opts.from !== undefined ? opts.from : s.airline.home;
    ui.planner = { from, to: opts.to !== undefined ? opts.to : null, fare: null, sel: new Set(), forRoute: opts.forRoute || null };
    MV.pick = null; $('#pick-banner').hidden = true;
    renderPlanner();
  }
  function closePlanner() { ui.planner = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; MV.highlightRoute = null; }
  function apOptions(sel, filter) {
    const s = S();
    const bases = Object.keys(s.bases).map(Number);
    const others = AIRPORTS.filter(a => !s.bases[a.i] && (!filter || filter(a.i))).sort((a, b) => a.code.localeCompare(b.code));
    return `<optgroup label="Your airports">${bases.map(b => `<option value="${b}" ${b === sel ? 'selected' : ''}>${AP(b).code} · ${esc(AP(b).city)}</option>`).join('')}</optgroup>
      <optgroup label="All airports">${others.map(a => `<option value="${a.i}" ${a.i === sel ? 'selected' : ''}>${a.code} · ${esc(a.city)}</option>`).join('')}</optgroup>`;
  }
  function renderPlanner() {
    const P = ui.planner;
    if (!P) return;
    const s = S();
    const m = $('#modal');
    const a = P.from, b = P.to;
    let body = '';
    if (b === null || b === a) {
      const near = AIRPORTS.filter(x => x.i !== a && G.routeAllowed(a, x.i) && !s.routes.some(r => G.pairKey(r.a, r.b) === G.pairKey(a, x.i)) && G.dist(a, x.i) >= 100)
        .map(x => ({ x, d: G.marketDemand(a, x.i), km: G.dist(a, x.i) }))
        .filter(o => o.km <= maxRange())
        .sort((p, q) => q.d - p.d).slice(0, 10);
      body = `<div class="dim">Pick a destination, or choose one on the map.</div>
        <div class="suggest">${near.map(o => `<button class="result" data-pact="to" data-id="${o.x.i}"><b class="code">${o.x.code}</b><span>${esc(o.x.city)}</span><span class="dim">${km(o.km)} · ${int(o.d)}/day</span></button>`).join('')}</div>
        <div class="dim small">Sorted by passenger demand. Only places within your fleet's longest range and your traffic rights are listed.</div>`;
    } else {
      const d = G.dist(a, b);
      const existing = s.routes.find(r => G.pairKey(r.a, r.b) === G.pairKey(a, b));
      const allowed = G.routeAllowed(a, b);
      const need = [a, b].filter(x => !s.bases[x]);
      const gateCost = need.reduce((t, x) => t + G.baseCost(x), 0);
      const idle = s.planes.filter(p => !p.route && AIRCRAFT_BY_ID[p.t].range >= d);
      for (const id of [...P.sel]) if (!idle.some(p => p.id === id)) P.sel.delete(id);
      const selPlanes = idle.filter(p => P.sel.has(p.id));
      let cap = 0;
      for (const p of selPlanes) cap += AIRCRAFT_BY_ID[p.t].seats * G.legsPerDay(AIRCRAFT_BY_ID[p.t], d) / 2;
      if (P.fare === null) P.fare = G.suggestFare(a, b, Math.max(cap, 40));
      const rivals = G.rivalsOn(a, b);
      const est = G.estimateFleet(a, b, selPlanes.map(p => p.t), P.fare);
      const estDay = est.perDay, estLf = est.lf, estPax = est.pax;
      const types = AIRCRAFT.filter(t => t.lvl <= G.level() && t.range >= d).map(t => ({ t, e: G.estimate(a, b, t.id, P.fare) })).sort((p, q) => q.e.perDay / q.t.price - p.e.perDay / p.t.price);
      const fareUsd = G.refFare(d) * G.SERVICE[s.service].fare * P.fare;
      const deliverAt = s.bases[a] ? a : s.bases[b] ? b : s.airline.home;
      body = `
        <div class="pl-route"><div>${apLabel(a)}</div><div class="arrow">${km(d)}</div><div>${apLabel(b)}</div></div>
        ${existing ? `<div class="alert warn">You already fly this route. <button class="link" data-pact="gotoRoute" data-id="${existing.id}">Open it in Routes</button></div>` : ''}
        ${!allowed ? `<div class="alert bad">Your ${esc(G.LICENSES[s.license].name)} license doesn't cover this route. Upgrade traffic rights in HQ.</div>` : ''}
        <div class="kv"><span>Market</span><b>${int(G.marketDemand(a, b))} passengers a day each way</b></div>
        <div class="kv"><span>Competition</span><b>${rivals.length ? rivals.map(r => `<span class="rival" style="--c:${r.color}">${esc(r.name)}</span>`).join(' ') : '<span class="good">None</span>'}</b></div>
        ${need.length ? `<div class="kv"><span>New gates</span><b>${need.map(x => AP(x).code).join(' & ')} · ${money(gateCost)}</b></div>` : ''}
        <h4>Aircraft for this route</h4>
        ${idle.length ? `<div class="pick-planes">${idle.map(p => { const t = AIRCRAFT_BY_ID[p.t]; return `<label class="check plane-pick"><input type="checkbox" data-pact="sel" data-id="${p.id}" ${P.sel.has(p.id) ? 'checked' : ''}> <b>${esc(p.reg)}</b> ${esc(t.name)} <span class="dim">· ${t.seats} seats · at ${AP(p.at).code} · ${hm(G.flightHours(t, d))}</span></label>`; }).join('')}</div>` : '<div class="dim small">No idle aircraft can reach. Buy one below.</div>'}
        <details class="buy-new" ${idle.length ? '' : 'open'}><summary>Buy a new aircraft for it <span class="dim">(delivered to ${AP(deliverAt).code})</span></summary>
          <div class="types">${types.length ? types.slice(0, 8).map(({ t, e }) => `<div class="type-row"><div><b>${esc(t.name)}</b> <span class="dim small">${t.seats} seats · ${hm(e.fh)} · ${e.lf >= 0.999 ? 'full' : pct(e.lf) + ' full'}</span><div class="small ${cls(e.perDay)}">${signed(e.perDay)}/day est.</div></div>
            <div class="btn-col"><button class="btn primary" data-pact="buy" data-v="${t.id}" ${s.cash < t.price + gateCost ? 'disabled' : ''}>Buy ${money(t.price)}</button><button class="btn" data-pact="lease" data-v="${t.id}" ${s.cash < t.price * 0.08 + gateCost ? 'disabled' : ''}>Lease ${money(t.price * 0.08)}</button></div></div>`).join('') : `<div class="dim small">None of your unlocked aircraft can fly ${km(d)}.</div>`}</div>
        </details>
        <h4>Fare</h4>
        <div class="fare-pick"><input type="range" min="0.5" max="2.5" step="0.05" value="${P.fare}" data-pact="fare" aria-label="Fare multiplier"><b>$${int(fareUsd)}</b><span class="dim">×${P.fare.toFixed(2)}</span><button class="btn" data-pact="suggest">Fill seats</button></div>
        <div class="est">${selPlanes.length ? `<div><label>Seats/day each way</label><b>${int(cap)}</b></div><div><label>Expected load</label><b>${pct(estLf)}</b></div><div><label>Pax/day each way</label><b>${int(estPax)}</b></div><div><label>Net/day est.</label><b class="${cls(estDay)}">${signed(estDay)}</b></div>` : '<span class="dim small">Select at least one aircraft to see estimates.</span>'}</div>`;
    }
    const canLaunch = b !== null && b !== a && G.routeAllowed(a, b) && !s.routes.some(r => G.pairKey(r.a, r.b) === G.pairKey(a, b));
    const html = `<div class="modal-box planner" role="dialog" aria-labelledby="pl-title">
      <div class="card-head"><div><div class="eyebrow">Route planner</div><h2 id="pl-title">New route</h2></div><button class="x" data-pact="close" aria-label="Close">✕</button></div>
      <div class="pl-pickers">
        <div class="field"><label for="pl-from">From</label><select id="pl-from" data-pact="from">${apOptions(a, x => G.apAllowed(x))}</select></div>
        <div class="field"><label for="pl-to">To</label><select id="pl-to" data-pact="toSel"><option value="">Choose…</option>${apOptions(b, x => G.apAllowed(x))}</select></div>
        <button class="btn" data-pact="mapPick">Pick on map</button>
      </div>
      ${body}
      <div class="modal-foot"><button class="btn" data-pact="close">Cancel</button><button class="btn primary" data-pact="launch" ${canLaunch ? '' : 'disabled'}>Launch route</button></div>
    </div>`;
    // keep slider focus stable: only replace if not dragging the slider
    const active = document.activeElement;
    if (active && active.dataset && active.dataset.pact === 'fare' && m.contains(active)) {
      const est = m.querySelector('.est'); const tmp = document.createElement('div'); tmp.innerHTML = html;
      const ne = tmp.querySelector('.est'); if (est && ne) est.innerHTML = ne.innerHTML;
      const fp = m.querySelector('.fare-pick b'), nfp = tmp.querySelector('.fare-pick b'); if (fp && nfp) fp.textContent = nfp.textContent;
      const fd = m.querySelector('.fare-pick .dim'), nfd = tmp.querySelector('.fare-pick .dim'); if (fd && nfd) fd.textContent = nfd.textContent;
    } else {
      const box = m.querySelector('.modal-box');
      const top = box ? box.scrollTop : 0;
      m.innerHTML = html;
      const nb = m.querySelector('.modal-box'); if (nb) nb.scrollTop = top;
    }
    m.hidden = false;
  }
  function maxRange() { const L = G.level(); return Math.max(...AIRCRAFT.filter(t => t.lvl <= L).map(t => t.range), ...S().planes.map(p => AIRCRAFT_BY_ID[p.t].range)); }
  function plannerAction(act, el) {
    const P = ui.planner, s = S();
    if (!P) return;
    switch (act) {
      case 'close': closePlanner(); break;
      case 'to': P.to = +el.dataset.id; P.fare = null; P.sel.clear(); autoSelect(); break;
      case 'sel': if (el.checked) P.sel.add(+el.dataset.id); else P.sel.delete(+el.dataset.id); P.fare = null; break;
      case 'suggest': P.fare = null; break;
      case 'mapPick': startPick(P.from); return;
      case 'gotoRoute': closePlanner(); ui.tab = 'routes'; ui.openRoute = +el.dataset.id; renderTabs(); openPanel(); refresh(true); return;
      case 'buy': case 'lease': {
        const at = s.bases[P.from] ? P.from : s.bases[P.to] ? P.to : s.airline.home;
        const r = G.buyPlane(el.dataset.v, act, at);
        if (r.ok) { P.sel.add(r.plane.id); P.fare = null; toast(esc(r.msg), 'good'); } else toast(esc(r.msg), 'bad');
        break;
      }
      case 'launch': {
        const r = G.createRoute(P.from, P.to, [...P.sel], P.fare);
        if (r.ok) {
          toast(`Route <b>${routeName(r.route)}</b> launched.${P.sel.size ? '' : ' Add aircraft to start flying.'}`, 'good');
          MV.highlightRoute = r.route.id;
          closePlanner();
          setTimeout(() => { if (MV.highlightRoute === r.route.id) MV.highlightRoute = null; }, 2500);
          refresh(true);
        } else toast(esc(r.msg), 'bad');
        return;
      }
    }
    renderPlanner();
  }
  function autoSelect() {
    const P = ui.planner;
    const d = G.dist(P.from, P.to);
    const idle = S().planes.filter(p => !p.route && AIRCRAFT_BY_ID[p.t].range >= d);
    if (idle.length) P.sel.add(idle.sort((x, y) => G.dist(x.at, P.from) - G.dist(y.at, P.from))[0].id);
  }
  function startPick(from) {
    $('#modal').hidden = true;
    MV.pick = { from };
    const bn = $('#pick-banner');
    bn.innerHTML = from === undefined ? 'Click the airport your route starts from. <button class="btn" data-act="cancelPick">Cancel</button>'
      : `Click a destination for a route from <b>${AP(from).code}</b>. Faded airports are outside your traffic rights. <button class="btn" data-act="cancelPick">Cancel</button>`;
    bn.hidden = false;
  }
  function cancelPick() { MV.pick = null; $('#pick-banner').hidden = true; if (ui.planner) renderPlanner(); }

  // ---------- modals ----------
  function modal(html, cls) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box ${cls || ''}" role="dialog">${html}</div>`;
    m.hidden = false;
  }
  function closeModal() { if (ui.planner) closePlanner(); else { $('#modal').hidden = true; $('#modal').innerHTML = ''; } }

  function newGameModal(firstRun) {
    const name = AIRLINE_NAMES[Math.floor(Math.random() * AIRLINE_NAMES.length)];
    const hubs = AIRPORTS.filter(a => a.size >= 3).sort((a, b) => a.city.localeCompare(b.city));
    const ord = root.DATA.AIRPORT_BY_CODE.ORD.i;
    modal(`
      <div class="ng-hero"><div class="eyebrow">Airline founder's kit</div><h1>Airlander</h1><p>Start with one 19-seat turboprop and a short hop between two cities. Build routes, buy bigger aircraft, beat the rivals, and grow into a global carrier.</p></div>
      <form id="ng-form" class="ng-form">
        <div class="field"><label for="ng-name">Airline name</label><input id="ng-name" maxlength="32" required value="${esc(name)}"></div>
        <div class="field"><label for="ng-code">Code</label><input id="ng-code" maxlength="2" required value="${esc(name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())}"></div>
        <div class="field wide"><label for="ng-hub">Home hub</label><div class="row"><select id="ng-hub">${hubs.map(a => `<option value="${a.i}" ${a.i === ord ? 'selected' : ''}>${esc(a.city)} (${a.code}), ${esc(COUNTRIES[a.country][0])}</option>`).join('')}</select><button type="button" class="btn" id="ng-random">Random</button></div></div>
        <div class="field wide"><label>Livery</label><div class="swatches">${LIVERY_COLORS.map((c, i) => `<button type="button" class="sw ${i === 0 ? 'on' : ''}" style="background:${c}" data-color="${c}" aria-label="Livery color ${c}"></button>`).join('')}</div></div>
        <div class="field wide"><label>Difficulty</label><div class="seg" id="ng-diff"><button type="button" data-d="easy">Easy · $2.5M</button><button type="button" data-d="normal" class="on">Normal · $1.2M</button><button type="button" data-d="hard">Hard · $550k</button></div></div>
        <div class="modal-foot wide">${firstRun ? '' : '<button type="button" class="btn" data-act="closeModal">Cancel</button>'}<button class="btn primary big" type="submit">Found airline</button></div>
      </form>`, 'newgame');
    let color = LIVERY_COLORS[0], diff = 'normal';
    const f = $('#ng-form');
    f.querySelectorAll('.sw').forEach(b => b.onclick = () => { color = b.dataset.color; f.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b)); });
    f.querySelectorAll('#ng-diff button').forEach(b => b.onclick = () => { diff = b.dataset.d; f.querySelectorAll('#ng-diff button').forEach(x => x.classList.toggle('on', x === b)); });
    $('#ng-random').onclick = () => { const sel = $('#ng-hub'); sel.selectedIndex = Math.floor(Math.random() * sel.options.length); };
    $('#ng-name').oninput = e => { $('#ng-code').value = e.target.value.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase(); };
    f.onsubmit = e => {
      e.preventDefault();
      G.newGame({ name: $('#ng-name').value.trim() || name, code: $('#ng-code').value.trim() || 'XX', color, home: +$('#ng-hub').value, difficulty: diff });
      closeModal();
      root.Game.afterNewGame();
    };
  }
  function levelModal(L, unlocked) {
    modal(`<div class="lvl-up"><div class="lv-badge big">${L}</div><div class="eyebrow">Level up</div><h2>${esc(S().airline.name)} is now a ${LEVELS[L - 1].name} airline</h2>
      ${unlocked.length ? `<p>New aircraft in the market: <b>${esc(unlocked.join(', '))}</b>.</p>` : ''}
      ${G.LICENSES.some((l, i) => i > S().license && l.lvl === L) ? `<p>You can now buy <b>${esc(G.LICENSES.find(l => l.lvl === L).name)}</b> traffic rights in HQ.</p>` : ''}
      ${L % 2 === 1 ? `<p>You can run up to <b>${G.maxHubs()} hubs</b>.</p>` : ''}
      <div class="modal-foot"><button class="btn" data-act="closeModal">Keep flying</button><button class="btn primary" data-act="closeModal" data-tab="market">See aircraft</button></div></div>`, 'small');
  }
  function bankruptModal() {
    root.Game.setSpeed(0);
    modal(`<div class="lvl-up"><div class="eyebrow">Creditors at the door</div><h2>${esc(S().airline.name)} ran out of money</h2>
      <p>You've been overdrawn for three weeks with no credit left. The bank offers a rescue: your debt is written down, but your reputation takes a big hit.</p>
      <div class="modal-foot"><button class="btn" data-act="rescue">Accept the rescue</button><button class="btn primary" data-act="newgameNow">Start over</button></div></div>`, 'small');
  }

  // ---------- events from sim ----------
  function onSim(type, d) {
    const s = S();
    if (type === 'landed') {
      if (s.settings.popups && d.p.kind === 'rev' && ui.speed <= 2) MV.addFloat(d.ap, (d.profit >= 0 ? '+' : '') + money(d.profit), d.profit >= 0);
    } else if (type === 'news') {
      const t = $('#ticker');
      t.innerHTML = `<span class="tk ${d.kind}">${esc(d.text)}</span>`;
      t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
    } else if (type === 'goal') {
      toast(`<b>Goal complete:</b> ${esc(d.g.title)}<br><span class="reward">+${money(d.g.reward)}</span>`, 'good', 5000);
      refresh(true);
    } else if (type === 'levelup') {
      levelModal(d.level, d.unlocked);
      refresh(true);
    } else if (type === 'month') {
      const name = new Date(Date.UTC(Math.floor(d.m.key / 12), d.m.key % 12, 1)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
      toast(`<b>${name} results:</b> ${int(d.m.pax)} passengers, net <span class="${cls(d.net)}">${signed(d.net)}</span>. <button class="link" data-tab="finance">Details</button>`, d.net >= 0 ? 'good' : 'bad', 7000);
    } else if (type === 'warning') {
      toast(esc(d.text), 'bad', 8000);
    } else if (type === 'bankrupt') {
      bankruptModal();
    } else if (type === 'change') {
      refresh(true);
    } else if (type === 'reset') {
      ui.card = null; ui.planner = null; ui.openRoute = null; MV.selected = null; MV.demandFrom = null;
      renderTabs(); refresh(true); updateHud(true);
    }
  }

  // ---------- wiring ----------
  function syncPanel() {
    $('#panel').classList.toggle('open', ui.panelOpen);
    $('#app').classList.toggle('panel-open', ui.panelOpen);
    $('#panel-toggle').setAttribute('aria-expanded', String(ui.panelOpen));
  }
  function openPanel() { ui.panelOpen = true; syncPanel(); }
  function togglePanel() { ui.panelOpen = !ui.panelOpen; syncPanel(); }

  function act(name, el) {
    const s = S();
    const id = el.dataset.id !== undefined ? +el.dataset.id : null;
    const v = el.dataset.v;
    switch (name) {
      case 'service': G.setService(+v); break;
      case 'license': result(G.buyLicense()); break;
      case 'campaign': result(G.runCampaign(v, v === 'local' ? +$('#camp-ap').value : undefined)); break;
      case 'fleetFilter': ui.fleetFilter = v; refresh(true); break;
      case 'routeSort': ui.routeSort = v; refresh(true); break;
      case 'servicePlane': result(G.serviceNow(id)); break;
      case 'sell': if (askConfirm('sell' + id)) result(G.sellPlane(id)); break;
      case 'plan': openPlanner({}); break;
      case 'planFrom': openPlanner({ from: id }); break;
      case 'toggleRoute': ui.openRoute = ui.openRoute === id ? null : id; MV.highlightRoute = ui.openRoute; refresh(true); break;
      case 'fare': { const r = G.routeById(id); G.setFare(id, r.fare + +v); refresh(true); break; }
      case 'fareSet': G.setFare(id, +v); refresh(true); break;
      case 'unassign': G.unassignPlane(id); break;
      case 'buyFor': { const r = G.routeById(id); ui.planner = null; openPlanner({ from: r.a, to: r.b }); $('#modal').querySelector('details') && ($('#modal').querySelector('details').open = true); break; }
      case 'showRoute': { const r = G.routeById(id); const A = AP(r.a), B = AP(r.b); MV.highlightRoute = id; const c = MV.routePath(r.a, r.b); const mid = c.pts.length / 2 | 0; MV.flyTo(c.pts[mid - (mid % 2)], c.pts[mid - (mid % 2) + 1], Math.min(40000, Math.max(1500, 0.5 * MV.size().W / Math.max(0.01, Math.abs(A.mx - B.mx) % 1, Math.abs(A.my - B.my))))); if (window.innerWidth < 860) togglePanel(); break; }
      case 'closeRoute': if (askConfirm('close' + id)) { G.closeRoute(id); refresh(true); } break;
      case 'buy': case 'lease': result(G.buyPlane(v, name, ui.market.deliver)); break;
      case 'hub': result(G.makeHub(id)); break;
      case 'openBase': result(G.openBase(id)); break;
      case 'closeBase': if (askConfirm('base' + id)) result(G.closeBase(id)); break;
      case 'gotoAp': MV.flyToAirport(id); showAirport(id); if (window.innerWidth < 860) togglePanel(); break;
      case 'borrow': result(G.borrow(+v)); break;
      case 'repay': result(G.repay(+v)); break;
      case 'acquire': if (askConfirm('acq' + v)) result(G.acquireRival(v)); break;
      case 'color': s.airline.color = v; refresh(true); updateHud(true); break;
      case 'save': root.Game.save(true); refresh(true); break;
      case 'export': {
        const code = root.Game.exportCode();
        const done = () => toast('Save code copied. Paste it into Options on any browser to continue.', 'good');
        if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, () => { $('#import-box').value = code; $('#import-box').select(); toast('Copy the code from the box below.', 'info'); });
        else { $('#import-box').value = code; $('#import-box').select(); }
        break;
      }
      case 'import': result(root.Game.importCode($('#import-box').value)); break;
      case 'newgame': if (askConfirm('newgame')) newGameModal(false); break;
      case 'newgameNow': newGameModal(true); break;
      case 'rescue': s.loan = 0; s.cash = Math.max(s.cash, 250e3); s.rep = Math.max(5, s.rep - 25); closeModal(); toast('Rescue accepted. Fly carefully this time.', 'info'); break;
      case 'closeCard': closeCard(); break;
      case 'demand': MV.demandFrom = MV.demandFrom === id ? null : id; renderCard(); break;
      case 'openRouteTab': ui.tab = 'routes'; ui.openRoute = id; renderTabs(); openPanel(); refresh(true); break;
      case 'cancelPick': cancelPick(); break;
      case 'closeModal': closeModal(); break;
    }
  }
  function onChangeAct(name, el) {
    const s = S();
    switch (name) {
      case 'assign': {
        const pid = +el.dataset.id;
        if (el.value === '') G.unassignPlane(pid);
        else result(G.assignPlane(pid, +el.value));
        el.blur(); refresh(true);
        break;
      }
      case 'addPlane': if (el.value) { result(G.assignPlane(+el.value, +el.dataset.id)); el.blur(); } break;
      case 'deliver': ui.market.deliver = +el.value; break;
      case 'mkLocked': ui.market.locked = el.checked; refresh(true); break;
      case 'opt': s.settings[el.dataset.v] = el.checked; break;
      case 'autoService': s.settings.autoService = +el.value; break;
      case 'rename': s.airline.name = el.value.trim() || s.airline.name; updateHud(true); break;
    }
  }

  function init() {
    renderTabs();
    $('#tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      ui.tab = b.dataset.tab; renderTabs(); refresh(true); $('#panel-body').scrollTop = 0;
    });
    document.addEventListener('click', e => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn && !$('#tabs').contains(tabBtn)) {
        ui.tab = tabBtn.dataset.tab; renderTabs(); openPanel(); refresh(true); $('#panel-body').scrollTop = 0;
      }
      const el = e.target.closest('[data-act]');
      if (el && el.tagName !== 'SELECT' && el.tagName !== 'INPUT') act(el.dataset.act, el);
      const pl = e.target.closest('[data-pact]');
      if (pl && pl.tagName !== 'SELECT' && !(pl.tagName === 'INPUT' && pl.type === 'range')) plannerAction(pl.dataset.pact, pl);
      if (e.target.id === 'modal' && !ui.planner && !$('#ng-form')) closeModal();
    });
    document.addEventListener('change', e => {
      const el = e.target;
      if (el.dataset.act) onChangeAct(el.dataset.act, el);
      if (el.dataset.pact && ui.planner) {
        const P = ui.planner;
        if (el.dataset.pact === 'from') { P.from = +el.value; P.fare = null; P.sel.clear(); if (P.to === P.from) P.to = null; renderPlanner(); }
        if (el.dataset.pact === 'toSel') { P.to = el.value === '' ? null : +el.value; P.fare = null; P.sel.clear(); if (P.to !== null) autoSelect(); renderPlanner(); }
        if (el.dataset.pact === 'fare') { P.fare = +el.value; renderPlanner(); }
      }
    });
    document.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.pact === 'fare' && ui.planner) { ui.planner.fare = +el.value; renderPlanner(); }
      if (el.dataset.act === 'search') {
        ui.search = el.value;
        const pos = el.selectionStart;
        renderPanel(true);
        const ni = $('#ap-search'); if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
      }
    });
    const panel = $('#panel');
    panel.addEventListener('pointerdown', () => { ui.pointerInPanel = true; });
    for (const id of ['#card', '#modal', '#goals']) $(id).addEventListener('pointerdown', () => { ui.pointerDown = true; });
    window.addEventListener('pointerup', () => { setTimeout(() => { ui.pointerInPanel = false; ui.pointerDown = false; }, 50); });
    $('#panel-toggle').addEventListener('click', togglePanel);
    syncPanel();
    $('#speed').addEventListener('click', e => { const b = e.target.closest('button'); if (b) root.Game.setSpeed(+b.dataset.speed); });
    $('#zoom-in').onclick = () => MV.zoomBy(1.6);
    $('#zoom-out').onclick = () => MV.zoomBy(1 / 1.6);
    $('#zoom-home').onclick = () => MV.flyToAirport(S().airline.home, 3800);
    $('#btn-route').onclick = () => openPlanner({});
    G.on(onSim);
  }

  function mapClick(h) {
    if (MV.pick) {
      if (h && h.type === 'ap') {
        if (MV.pick.from === undefined) { startPick(h.id); return; }
        if (h.id === MV.pick.from) return;
        const from = MV.pick.from;
        MV.pick = null; $('#pick-banner').hidden = true;
        if (ui.planner) { ui.planner.from = from; ui.planner.to = h.id; ui.planner.fare = null; ui.planner.sel.clear(); autoSelect(); renderPlanner(); }
        else { openPlanner({ from, to: h.id }); autoSelect(); renderPlanner(); }
      }
      return;
    }
    if (!h) { closeCard(); return; }
    if (h.type === 'ap') showAirport(h.id); else showPlane(h.id);
  }
  function mapHover(h, x, y) {
    const tip = $('#tooltip');
    if (!h) { tip.hidden = true; return; }
    const s = S();
    let html;
    if (h.type === 'ap') {
      const a = AP(h.id);
      html = `<b class="code">${a.code}</b> ${esc(a.city)}<span class="dim"> · ${SIZE_NAMES[a.size]}</span>`;
      if (MV.pick && MV.pick.from !== undefined && h.id !== MV.pick.from) {
        const d = G.dist(MV.pick.from, h.id);
        html += `<br><span class="dim">${km(d)} · ${int(G.marketDemand(MV.pick.from, h.id))} pax/day${G.routeAllowed(MV.pick.from, h.id) ? '' : ' · no traffic rights'}</span>`;
      }
    } else {
      const p = s.planes.find(q => q.id === h.id);
      if (!p) { tip.hidden = true; return; }
      html = `<b class="code">${esc(p.reg)}</b> ${esc(AIRCRAFT_BY_ID[p.t].name)}<br><span class="dim">${AP(p.from).code} → ${AP(p.to).code} · ${p.pax} pax</span>`;
    }
    tip.innerHTML = html;
    tip.style.left = (x + 14) + 'px';
    tip.style.top = (y + 14) + 'px';
    tip.hidden = false;
  }

  root.UI = { init, refresh, updateHud, setSpeed, showAirport, showPlane, closeCard, openPlanner, newGameModal, closeModal, cancelPick, mapClick, mapHover, toast, ui, renderTabs, startPick };
})(window);
