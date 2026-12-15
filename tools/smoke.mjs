// Smoke test: vao game -> quat lua dung vung vang -> diem tang -> truyen lua.
// Chay server truoc, roi: npm run smoke
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const ws = new WebSocket(BASE);
let offset = 0, startedAt = 0, period = 1600, scored = false;
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 25s'); process.exit(1); }, 25000);
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'SmokeTest', dept: 'CNTT' })));
ws.on('message', raw => {
  const m = JSON.parse(raw);
  if (m.t === 'joined') {
    offset = m.serverNow - Date.now(); startedAt = m.startedAt; period = m.stokePeriodMs;
    console.log('joined id=', m.id, 'flame=', m.flame);
    // Hen quat dung giua chu ky (vung vang)
    const tick = setInterval(() => {
      const serverNow = Date.now() + offset;
      const pos = (((serverNow - startedAt) % period) + period) % period / period;
      if (Math.abs(pos - 0.5) < 0.02) {
        clearInterval(tick);
        ws.send(JSON.stringify({ t: 'stoke' }));
      }
    }, 8);
  }
  if (m.t === 'stokeResult') {
    console.log('stoke:', m.grade, 'flame=', m.flame, 'score=', m.score);
    if (m.score > 0) {
      scored = true;
      ws.send(JSON.stringify({ t: 'rescue' })); // co the khong ai can cuu, chi kiem tra khong crash
      setTimeout(() => { clearTimeout(deadline); console.log('SMOKE PASS'); process.exit(0); }, 600);
    }
  }
  if (m.t === 'rescueResult') console.log('rescue:', m.ok, m.reason || m.targetName);
});
ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
