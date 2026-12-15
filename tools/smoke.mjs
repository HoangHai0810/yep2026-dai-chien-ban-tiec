// Smoke test: vao game -> lai toi manh -> nhan cau hoi -> tra loi dung -> +1 diem.
// Chay server truoc, roi: npm run smoke   (BASE=ws://localhost:3000)
import WebSocket from 'ws';
import fs from 'fs';

const BASE = process.env.BASE || 'ws://localhost:3000';
const questions = JSON.parse(fs.readFileSync(new URL('../data/questions.json', import.meta.url), 'utf8'));
const ws = new WebSocket(BASE);
let me = null, pieces = [], answered = false;
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 30s chua hoan thanh vong choi'); process.exit(1); }, 30000);

ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'SmokeTest', dept: 'CNTT' })));
ws.on('message', raw => {
  if (Buffer.isBuffer(raw) && raw[0] === 1) {
    // Snapshot nhi phan: doc vi tri minh + cac manh
    const meX = raw.readUInt16LE(2), meY = raw.readUInt16LE(4);
    let o = 9; const n = raw.readUInt16LE(o); o += 2 + n * 10;
    const np = raw.readUInt16LE(o); o += 2;
    const pcs = [];
    for (let i = 0; i < np; i++) { pcs.push({ x: raw.readUInt16LE(o + 2), y: raw.readUInt16LE(o + 4) }); o += 7; }
    if (!answered && pcs.length) {
      const p = pcs.reduce((a, b) => ((a.x-meX)**2+(a.y-meY)**2) < ((b.x-meX)**2+(b.y-meY)**2) ? a : b);
      const dx = p.x - meX, dy = p.y - meY, len = Math.hypot(dx, dy) || 1;
      ws.send(JSON.stringify({ t: 'input', x: dx/len, y: dy/len }));
    }
    return;
  }
  const m = JSON.parse(raw);
  if (m.t === 'joined') console.log('joined id=', m.id, 'tiles=', m.totalTiles);
  if (m.t === 'question') {
    const q = questions.find(x => x.q === m.q);
    if (!q) { console.error('SMOKE FAIL: cau hoi khong co trong data'); process.exit(1); }
    const correctText = q.choices[q.answer];
    const choice = m.choices.indexOf(correctText);
    console.log('question:', m.q, '-> chon:', correctText);
    answered = true;
    ws.send(JSON.stringify({ t: 'answer', choice }));
  }
  if (m.t === 'answerResult') {
    clearTimeout(deadline);
    if (m.ok && m.score >= 1) { console.log('SMOKE PASS: tra loi dung, diem =', m.score); process.exit(0); }
    console.error('SMOKE FAIL: answerResult =', m); process.exit(1);
  }
});
ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
