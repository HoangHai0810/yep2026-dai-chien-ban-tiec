// Load test: mo phong nguoi choi that (quat lua, che gio, hung tia lua, truyen lua).
// Vi du: CLIENTS=1000 DURATION_SEC=60 npm run loadtest
// Chay tu may khac voi server de so lieu co y nghia.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);
let connected = 0, joined = 0, states = 0, errors = 0, bytes = 0, stokes = 0, embers = 0;
const latencies = [], sockets = [], start = Date.now();

for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    let offset = 0, startedAt = 0, period = 1600;
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({ t: 'join', name: `Load${i}`, dept: ['Kinh doanh','Marketing','Vận hành','CNTT'][i % 4] }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.t === 'joined') { joined++; offset = m.serverNow - Date.now(); startedAt = m.startedAt; period = m.stokePeriodMs; }
      if (m.t === 'state') states++;
      if (m.t === 'summary' && m.startedAt) { startedAt = m.startedAt; offset = m.serverNow - Date.now(); period = m.stokePeriodMs || period; }
      if (m.t === 'ember') {
        embers++;
        setTimeout(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'catchEmber', id: m.id })); }, 400 + Math.random() * 900);
      }
      if (m.t === 'wind') {
        ws.send(JSON.stringify({ t: 'shield', on: true }));
        setTimeout(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'shield', on: false })); }, m.durationMs);
      }
      if (m.t === 'pong') latencies.push(Date.now() - m.ts);
    });
    ws.on('error', () => errors++);
    const act = setInterval(() => {
      if (ws.readyState !== 1 || !startedAt) return;
      const serverNow = Date.now() + offset;
      const pos = (((serverNow - startedAt) % period) + period) % period / period;
      // Nguoi that khong bam hoan hao: lech nhip ngau nhien quanh vung vang
      if (Math.abs(pos - 0.5) < 0.10 && Math.random() < 0.8) {
        ws.send(JSON.stringify({ t: 'stoke' })); stokes++;
      }
      if (Math.random() < 0.01) ws.send(JSON.stringify({ t: 'rescue' }));
      if (Math.random() < 0.03) ws.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
    }, 160);
    ws.on('close', () => clearInterval(act));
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
    clients: CLIENTS, connected, joined, errors, stokes, embersReceived: embers,
    downloadMB: +(bytes/1048576).toFixed(2),
    avgKBpsPerClient: +(bytes/1024/CLIENTS/(DURATION/1000)).toFixed(2),
    pingMs: { p50: pct(0.5), p95: pct(0.95), max: latencies[latencies.length-1] ?? null },
    elapsedSec: Math.round((Date.now()-start)/1000),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch {}
  process.exit(joined >= CLIENTS * 0.99 ? 0 : 1);
}, RAMP_MS + DURATION);
