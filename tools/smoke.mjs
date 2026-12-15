// Smoke test: 2 nguoi vao cho -> xem gian hang nhau -> gui loi moi doi -> chap nhan -> the doi chu.
// Chay server truoc, roi: npm run smoke
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 20s'); process.exit(1); }, 20000);
function client(name) {
  return new Promise(resolve => {
    const ws = new WebSocket(BASE);
    const state = { ws, name, joined: null, handlers: [] };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, dept: 'CNTT' })));
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.t === 'joined') { state.joined = m; resolve(state); }
      for (const h of state.handlers) h(m);
    });
    ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
  });
}
const a = await client('SmokeA');
const b = await client('SmokeB');
console.log('A code', a.joined.code, 'hand', a.joined.hand.map(c => c.name).join(', '));
console.log('B code', b.joined.code, 'hand', b.joined.hand.map(c => c.name).join(', '));
const give = a.joined.hand[0];
let want = null;
b.handlers.push(m => {
  if (m.t === 'offerReceived') {
    console.log('B nhan loi moi:', m.give.name, '<->', m.want.name);
    b.ws.send(JSON.stringify({ t: 'respondOffer', offerId: m.offerId, accept: true }));
  }
  if (m.t === 'tradeResult' && m.ok) {
    const gotIt = m.hand.some(c => c.cardId === give.cardId);
    console.log('B sau giao dich co the cua A:', gotIt);
    if (!gotIt) { console.error('SMOKE FAIL: the khong doi chu'); process.exit(1); }
  }
});
a.handlers.push(m => {
  if (m.t === 'trader' && m.ok) {
    want = m.hand[0];
    console.log('A xem gian hang B, muon doi lay:', want.name);
    a.ws.send(JSON.stringify({ t: 'offer', code: b.joined.code, giveCardId: give.cardId, wantCardId: want.cardId }));
  }
  if (m.t === 'tradeResult' && m.ok) {
    const gotIt = m.hand.some(c => c.cardId === want.cardId);
    console.log('A sau giao dich co the cua B:', gotIt);
    if (!gotIt) { console.error('SMOKE FAIL: the khong doi chu'); process.exit(1); }
    clearTimeout(deadline);
    console.log('SMOKE PASS');
    process.exit(0);
  }
});
a.ws.send(JSON.stringify({ t: 'lookup', code: b.joined.code }));
