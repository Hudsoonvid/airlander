# Airlander

An airline tycoon game on a real world map. You start with one 19-seat Beechcraft 1900D flying a short hop out of your home city (Chicago by default), and grow into a global carrier with A380s and Concordes.

**Play:** open `index.html` in a browser, or open the single-file build `dist/airlander.html`. No install or server needed.

## What's in it

- **Real Earth map** (Natural Earth country outlines, Web Mercator) with pan, zoom, pinch, wrap-around at the dateline, and a live day/night line.
- **319 real airports** in 7 regions, sized from regional strips to mega hubs, with tourist hotspots.
- **21 aircraft**, from the Cessna Caravan and Twin Otter through ATR 72, E175, A220, 737, A320neo, 757, A321XLR, 767, A330neo, 787-9, A350, 777-300ER, 747-8 and A380 to Concorde. Buy or lease. Each has its own seats, range, speed, fuel burn, crew and maintenance costs.
- **Great-circle routes** with animated aircraft flying the real paths. Click any plane or airport.
- **Demand model**: city size, distance, tourism, borders, season, your reputation, hub bonuses, fare elasticity and competition. A "Fill seats" button suggests the fare that matches demand to capacity.
- **Operations**: night curfews (no departures 23:00–05:00 local), turnarounds, ferry flights, aircraft wear, auto-service, breakdowns, weather closures (snowstorms, typhoons, hurricanes, sandstorms, ATC strikes).
- **Economy**: fuel price that moves daily, full P&L (fuel, crew, maintenance, fees, service and sales, leases, rent, insurance, overhead, interest), bank loans with reputation-based rates, monthly reports and charts.
- **Progression**: 8 airline levels (Startup to Legend) that unlock aircraft, more hubs and traffic rights (Home and nearby, then Continental, then Worldwide). 25 goals with cash rewards.
- **Rival airlines** that grow, open routes, move in on your best routes and start price wars. Climb the leaderboard and buy rivals out from level 5.
- **Marketing** (city billboards, national TV, global brand), cabin service levels (Budget, Standard, Premium), random events (tourism booms, world events, recessions, holiday rushes, viral reviews).
- **Saving**: autosaves in the browser, plus copy and paste save codes.

## Controls

Drag to pan, scroll or pinch to zoom, click airports and aircraft. `Space` pause, `1`–`4` speed, `R` new route, `H` home hub, `+`/`-` zoom, `Esc` close.

## Development

```
js/data.js        airports, countries, aircraft, levels, rivals
js/sim.js         simulation and economy (no DOM; runs in Node)
js/map.js         canvas map renderer and input
js/ui.js          HUD, panels, planner, modals
js/main.js        boot, game loop, saving
js/world-data.js  generated map geometry
```

- `npm install && npm run world` regenerates `js/world-data.js` from the `world-atlas` package.
- `npm run build` writes the single-file `dist/airlander.html`.
- `npm run sim -- 365` runs a headless bot through a year of play and prints its progress, for balancing.

Map data: [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas). Airline names in the game are fictional.
