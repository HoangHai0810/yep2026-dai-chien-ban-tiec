// Load test mo phong nguoi choi that: ket noi + join + gui input + nhan snapshot.
// Vi du: CLIENTS=1000 DURATION_SEC=60 npm run loadtest
// Luu y: chay tu may khac voi server de so lieu co y nghia; cung may thi CPU client an het.
import WebSocket from 'ws';

const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);

let connected = 0, joined = 0, snapshots = 0, questions = 0, errors = 0, bytes = 0;
const latencies = [];
const sockets = [];
const start = Date.now();

for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({ t: 'join', name: `Load${i}`, dept: ['Kinh doanh','Marketing','Vận hành','CNTT'][i % 4] }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      if (Buffer.isBuffer(raw) && raw[0] === 1) { snapshots++; return; }
      const m = JSON.parse(raw);
      if (m.t === 'joined') joined++;
      if (m.t === 'question') {
        questions++;
        // Mo phong thoi gian doc cau hoi nhu nguoi that (mac dinh 3-7 giay).
        const think = Number(process.env.ANSWER_DELAY_MS || 4000) * (0.75 + Math.random() * 0.5);
        setTimeout(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'answer', choice: Math.floor(Math.random()*4) })); }, think);
      }
      if (m.t === 'pong') latencies.push(Date.now() - m.ts);
    });
    ws.on('error', () => errors++);
    const drive = setInterval(() => {
      if (ws.readyState === 1) {
        const a = Math.random() * Math.PI * 2;
        ws.send(JSON.stringify({ t: 'input', x: Math.cos(a), y: Math.sin(a) }));
        if (Math.random() < 0.05) ws.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
      }
    }, 200);
    ws.on('close', () => clearInterval(drive));
  }, (i / CLIENTS) * RAMP_MS);
}

if (process.env.ADMIN_TOKEN) {
  // Mo phong MC: cho moi nguoi vao phong cho xong roi bam bat dau
  // (server chot kich thuoc tranh + ban do theo so nguoi online).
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
    snapshots, snapshotsPerClientPerSec: +(snapshots / CLIENTS / (DURATION/1000)).toFixed(2),
    questionsAnswered: questions,
    downloadMB: +(bytes/1048576).toFixed(2),
    avgKBpsPerClient: +(bytes/1024/CLIENTS/(DURATION/1000)).toFixed(2),
    pingMs: { p50: pct(0.5), p95: pct(0.95), max: latencies[latencies.length-1] ?? null },
    elapsedSec: Math.round((Date.now()-start)/1000),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch {}
  process.exit(joined >= CLIENTS * 0.99 ? 0 : 1);
}, RAMP_MS + DURATION);
