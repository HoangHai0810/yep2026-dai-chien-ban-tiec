// Load test RTS: CLIENTS=1000 TABLES=100 DURATION_SEC=30 npm run loadtest
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const TABLES = Number(process.env.TABLES || 25);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);
const ROLES = ['food', 'recruit', 'march', 'defend'];
let connected = 0, joined = 0, errors = 0, bytes = 0, orders = 0;
const sockets = [], start = Date.now();
for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    let map = null, lastOrder = 0;
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({ t: 'join', name: `Load${i}`, dept: 'CNTT', table: (i % TABLES) + 1 }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.t === 'joined') joined++;
      if (m.t === 'map') map = m;
      if (m.t === 'state' && map && Date.now() - lastOrder > 6000 && i % 10 === 0) {
        lastOrder = Date.now();
        const cap = m.you.capital;
        const edge = map.edges.find(([a, b]) => a === cap || b === cap);
        const target = edge[0] === cap ? edge[1] : edge[0];
        ws.send(JSON.stringify({ t: 'role', role: ROLES[i % 4] }));
        ws.send(JSON.stringify({ t: 'dispatch', from: cap, to: target, pct: 0.5 }));
        orders++;
      }
    });
    ws.on('error', () => errors++);
  }, (i / CLIENTS) * RAMP_MS);
}
setTimeout(() => {
  const sec = (Date.now() - start) / 1000;
  console.log(JSON.stringify({
    connected, joined, errors, orders,
    kbPerSecPerClient: Math.round(bytes / sec / CLIENTS / 102.4) / 10,
    durationSec: Math.round(sec),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch { /* ignore */ }
  process.exit(errors ? 1 : 0);
}, DURATION + RAMP_MS);
