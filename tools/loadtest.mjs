// Load test: mo phong nguoi choi o nhieu ban, moi vong chon nhiem vu + muc tieu.
// Vi du: CLIENTS=1000 TABLES=100 DURATION_SEC=60 npm run loadtest
// Chay tu may khac voi server de so lieu co y nghia.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const TABLES = Number(process.env.TABLES || 25);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);
const MISSIONS = ['produce', 'recruit', 'attack', 'defend', 'build', 'scout', 'diplomacy'];
let connected = 0, joined = 0, errors = 0, bytes = 0, orders = 0, reports = 0;
const latencies = [], sockets = [], start = Date.now();

for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    let lastRound = 0;
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({
        t: 'join', name: `Load${i}`,
        dept: ['Kinh doanh','Marketing','Vận hành','CNTT'][i % 4],
        table: (i % TABLES) + 1,
      }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.t === 'joined') joined++;
      if (m.t === 'state' && m.phase === 'planning' && m.round !== lastRound) {
        lastRound = m.round;
        const mission = MISSIONS[(i + m.round) % MISSIONS.length];
        const target = m.targets.length ? m.targets[(i + m.round) % m.targets.length] : null;
        ws.send(JSON.stringify({
          t: 'order', mission,
          targetCell: target ? target.cellId : null,
          allyTable: target && target.ownerTable ? target.ownerTable : null,
        }));
        orders++;
      }
      if (m.t === 'state' && m.phase === 'report') reports++;
      if (m.t === 'pong') latencies.push(Date.now() - m.ts);
    });
    ws.on('error', () => errors++);
    const ping = setInterval(() => {
      if (ws.readyState === 1 && Math.random() < 0.1) ws.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
    }, 3000);
    ws.on('close', () => clearInterval(ping));
  }, (i / CLIENTS) * RAMP_MS);
}

if (process.env.ADMIN_TOKEN) {
  setTimeout(async () => {
    const httpBase = BASE.replace(/^ws/, 'http');
    const r = await fetch(httpBase + '/admin/start', { method: 'POST', headers: { 'x-admin-token': process.env.ADMIN_TOKEN } });
    console.log('admin/start ->', r.status, await r.text());
  }, RAMP_MS + 1000);
}

setTimeout(() => {
  latencies.sort((a, b) => a - b);
  const pct = p => latencies.length ? latencies[Math.floor(latencies.length * p)] : null;
  console.log(JSON.stringify({
    clients: CLIENTS, tables: TABLES, connected, joined, errors, orders,
    downloadMB: +(bytes/1048576).toFixed(2),
    avgKBpsPerClient: +(bytes/1024/CLIENTS/(DURATION/1000)).toFixed(2),
    pingMs: { p50: pct(0.5), p95: pct(0.95), max: latencies[latencies.length-1] ?? null },
    elapsedSec: Math.round((Date.now()-start)/1000),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch {}
  process.exit(joined >= CLIENTS * 0.99 ? 0 : 1);
}, RAMP_MS + DURATION);
