// Boot, game loop, saving, keyboard shortcuts.
(function (root) {
  'use strict';
  const G = root.G, MV = root.MapView, UI = root.UI;
  const SPEEDS = [0, 0.4, 1.5, 5, 16];   // game hours per real second
  const KEY = 'airlander-save-v1';
  let speed = 1, lastSpeed = 1, last = performance.now(), lastSave = 0, lastRefresh = 0, booted = false;
  root.FONT_MONO = "'IBM Plex Mono', ui-monospace, Menlo, monospace";

  function storage() { try { return root.localStorage; } catch (e) { return null; } }

  const Game = {
    setSpeed(n) {
      if (n > 0) lastSpeed = n;
      speed = n;
      UI.setSpeed(n);
    },
    togglePause() { Game.setSpeed(speed === 0 ? lastSpeed : 0); },
    save(manual) {
      const st = storage();
      try {
        if (!st) throw new Error('no storage');
        st.setItem(KEY, JSON.stringify(G.state));
        lastSave = performance.now();
        UI.ui.lastSave = Date.now();
        if (manual) UI.toast('Game saved in this browser.', 'good');
      } catch (e) {
        if (manual) UI.toast('This browser blocked saving. Use Copy save code instead.', 'bad');
      }
    },
    exportCode() { return btoa(unescape(encodeURIComponent(JSON.stringify(G.state)))); },
    importCode(code) {
      try {
        const s = JSON.parse(decodeURIComponent(escape(atob(String(code).trim()))));
        if (!s || !s.airline || !Array.isArray(s.planes)) throw new Error('bad');
        G.load(s);
        afterLoad();
        return { ok: true, msg: `Loaded ${s.airline.name}.` };
      } catch (e) {
        return { ok: false, msg: "That save code didn't work. Copy the whole code and try again." };
      }
    },
    afterNewGame() {
      const s = G.state;
      MV.flyToAirport(s.airline.home, 5200);
      Game.setSpeed(1);
      Game.save();
      const r = s.routes[0];
      UI.toast(`Welcome aboard. Your Beechcraft 1900D is flying <b>${G.D.AIRPORTS[r.a].code}–${G.D.AIRPORTS[r.b].code}</b>. Earn money, buy more aircraft, and open new routes.`, 'good', 9000);
    }
  };
  root.Game = Game;

  function afterLoad() {
    MV.flyToAirport(G.state.airline.home, 4200);
    UI.refresh(true);
    UI.updateHud(true);
  }

  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    const blocked = !!document.getElementById('ng-form');
    if (speed > 0 && !blocked && G.state) G.tick(dt * SPEEDS[speed]);
    MV.draw(now);
    UI.updateHud();
    if (now - lastRefresh > 1000) { lastRefresh = now; UI.refresh(false); }
    if (now - lastSave > 15000 && !blocked) Game.save();
    requestAnimationFrame(frame);
  }

  function onKey(e) {
    const t = e.target;
    if (t && /INPUT|SELECT|TEXTAREA/.test(t.tagName)) { if (e.key === 'Escape') t.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case ' ': e.preventDefault(); Game.togglePause(); break;
      case '1': case '2': case '3': case '4': Game.setSpeed(+e.key); break;
      case '0': Game.setSpeed(0); break;
      case 'r': case 'R': UI.openPlanner({}); break;
      case 'h': case 'H': MV.flyToAirport(G.state.airline.home, 4200); break;
      case '+': case '=': MV.zoomBy(1.5); break;
      case '-': case '_': MV.zoomBy(1 / 1.5); break;
      case 'Escape':
        if (MV.pick) UI.cancelPick();
        else if (!document.getElementById('modal').hidden && !document.getElementById('ng-form')) UI.closeModal();
        else UI.closeCard();
        break;
    }
  }

  function boot(data) {
    if (booted) return;
    booted = true;
    UI.init();
    MV.init(document.getElementById('map'), { click: UI.mapClick, hover: UI.mapHover });
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.state) Game.save(); });
    let loaded = false;
    if (data && data.state && data.state.airline) {
      try { G.load(data.state); loaded = true; if (data.speed !== undefined) speed = data.speed; } catch (e) { loaded = false; }
    }
    if (!loaded) {
      const st = storage();
      try {
        const raw = st && st.getItem(KEY);
        if (raw) { G.load(JSON.parse(raw)); loaded = true; }
      } catch (e) { loaded = false; }
    }
    if (loaded) {
      afterLoad();
      Game.setSpeed(speed || 1);
      UI.toast(`Welcome back to ${G.state.airline.name}.`, 'info');
    } else {
      G.newGame({});
      MV.view.cx = G.D.AIRPORT_BY_CODE.ORD.mx; MV.view.cy = G.D.AIRPORT_BY_CODE.ORD.my + 0.02; MV.view.s = 2600;
      Game.setSpeed(1);
      UI.newGameModal(true);
    }
    UI.updateHud(true);
    if (root.claude && root.claude.hot && root.claude.hot.snapshot) {
      try { root.claude.hot.snapshot(() => ({ state: G.state, speed })); } catch (e) { /* optional */ }
    }
    requestAnimationFrame(frame);
  }

  const start = () => {
    const hot = root.claude && root.claude.hot;
    if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
