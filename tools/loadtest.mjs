// Load test: mo phong nguoi di cho (xem gian hang, gui loi moi doi, chap nhan, chot combo).
// Vi du: CLIENTS=1000 DURATION_SEC=60 npm run loadtest
// Chay tu may khac voi server de so lieu co y nghia.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const CLIENTS = Number(process.env.CLIENTS || 200);
const DURATION = Number(process.env.DURATION_SEC || 30) * 1000;
const RAMP_MS = Number(process.env.RAMP_MS || 10000);
let connected = 0, joined = 0, errors = 0, bytes = 0, offers = 0, trades = 0, combos = 0;
const latencies = [], sockets = [], codes = [], start = Date.now();

for (let i = 0; i < CLIENTS; i++) {
  setTimeout(() => {
    const ws = new WebSocket(BASE);
    sockets.push(ws);
    let hand = [], combo = null, myCode = null;
    ws.on('open', () => {
      connected++;
      ws.send(JSON.stringify({ t: 'join', name: `Load${i}`, dept: ['Kinh doanh','Marketing','Vận hành','CNTT'][i % 4] }));
    });
    ws.on('message', raw => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.t === 'joined') { joined++; hand = m.hand; combo = m.combo; myCode = m.code; codes.push(m.code); }
      if (m.t === 'state' || m.t === 'tradeResult' || m.t === 'comboResult') {
        if (m.hand) hand = m.hand;
        if (m.combo) combo = m.combo;
        if (m.t === 'tradeResult' && m.ok) trades++;
        if (m.t === 'comboResult' && m.ok) combos++;
      }
      if (m.t === 'trader' && m.ok && hand.length && m.hand.length) {
        const need = combo ? combo.items.filter(x => !x.have).map(x => x.itemId) : [];
        const want = m.hand.find(c => need.includes(c.itemId)) || m.hand[Math.floor(Math.random() * m.hand.length)];
        const givePool = hand.filter(c => !combo || !combo.items.some(x => x.itemId === c.itemId));
        const give = (givePool.length ? givePool : hand)[Math.floor(Math.random() * (givePool.length || hand.length))];
        if (give && want) {
          ws.send(JSON.stringify({ t: 'offer', code: m.code, giveCardId: give.cardId, wantCardId: want.cardId }));
          offers++;
        }
      }
      if (m.t === 'offerReceived') {
        setTimeout(() => {
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'respondOffer', offerId: m.offerId, accept: Math.random() < 0.75 }));
        }, 300 + Math.random() * 1200);
      }
      if (m.t === 'pong') latencies.push(Date.now() - m.ts);
    });
    ws.on('error', () => errors++);
    const act = setInterval(() => {
      if (ws.readyState !== 1 || !myCode) return;
      if (combo && combo.ready) { ws.send(JSON.stringify({ t: 'cashCombo' })); return; }
      if (codes.length > 2 && Math.random() < 0.55) {
        const code = codes[Math.floor(Math.random() * codes.length)];
        if (code !== myCode) ws.send(JSON.stringify({ t: 'lookup', code }));
      }
      if (Math.random() < 0.03) ws.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
    }, 1400);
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
    clients: CLIENTS, connected, joined, errors, offersSent: offers,
    tradesCompleted: trades, combosCashed: combos,
    downloadMB: +(bytes/1048576).toFixed(2),
    avgKBpsPerClient: +(bytes/1024/CLIENTS/(DURATION/1000)).toFixed(2),
    pingMs: { p50: pct(0.5), p95: pct(0.95), max: latencies[latencies.length-1] ?? null },
    elapsedSec: Math.round((Date.now()-start)/1000),
  }, null, 2));
  for (const ws of sockets) try { ws.close(); } catch {}
  process.exit(joined >= CLIENTS * 0.99 ? 0 : 1);
}, RAMP_MS + DURATION);
