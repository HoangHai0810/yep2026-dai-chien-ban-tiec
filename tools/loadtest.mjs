// Load test: mo phong nguoi choi ngoi tai ban, gong co dung lenh.
// Vi du: CLIENTS=1000 DURATION_SEC=60 npm run loadtest
// Chay tu may khac voi server de so lieu co y nghia.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);
let connected = 0, joined = 0, errors = 0, bytes = 0, presses = 0, commands = 0, maxScore = 0;
const latencies = [], sockets = [], start = Date.now();

for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    let limb = null, releaseTimer = null;
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({ t: 'join', name: `Load${i}`, dept: ['Kinh doanh','Marketing','Vận hành','CNTT'][i % 4] }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.t === 'joined') { joined++; limb = m.limb; }
      if (m.t === 'state') maxScore = Math.max(maxScore, m.score);
      if (m.t === 'command' && limb && m.kind !== 'rest') {
        commands++;
        const mine = m.targets && m.targets.includes(limb.id);
        const willPress = m.kind === 'freeze' ? Math.random() < 0.04
          : mine ? Math.random() < 0.94 : Math.random() < 0.04;
        if (willPress && ws.readyState === 1) {
          setTimeout(() => {
            if (ws.readyState !== 1) return;
            ws.send(JSON.stringify({ t: 'press', down: true })); presses++;
            clearTimeout(releaseTimer);
            releaseTimer = setTimeout(() => {
              if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'press', down: false }));
            }, Math.max(400, m.endsAt - Date.now() - 200));
          }, 250 + Math.random() * 1100);
        }
      }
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
    clients: CLIENTS, connected, joined, errors,
    commandsSeen: commands, presses, maxScore,
    downloadMB: +(bytes/1048576).toFixed(2),
    avgKBpsPerClient: +(bytes/1024/CLIENTS/(DURATION/1000)).toFixed(2),
    pingMs: { p50: pct(0.5), p95: pct(0.95), max: latencies[latencies.length-1] ?? null },
    elapsedSec: Math.round((Date.now()-start)/1000),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch {}
  process.exit(joined >= CLIENTS * 0.99 ? 0 : 1);
}, RAMP_MS + DURATION);
