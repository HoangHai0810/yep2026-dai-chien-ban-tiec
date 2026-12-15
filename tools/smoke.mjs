// Smoke test: vao mot ban -> nhan quoc gia -> chon nhiem vu + muc tieu ->
// cho het vong -> nhan chien bao va diem cong hien.
// Chay server voi PLAN_SEC=6 REPORT_SEC=3, roi: npm run smoke
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 30s'); process.exit(1); }, 30000);
const ws = new WebSocket(BASE);
let ordered = false, startScore = null;
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'Smoke', dept: 'CNTT', table: 3 })));
ws.on('message', raw => {
  const m = JSON.parse(raw);
  if (m.t === 'state') {
    if (startScore === null) {
      startScore = m.you.score;
      console.log('Quoc gia:', m.nation.name, '| quan', m.nation.troops,
        '| luong', m.nation.food, '| muc tieu giap bien', m.targets.length);
    }
    if (!ordered && m.phase === 'planning' && m.targets.length) {
      ordered = true;
      const target = m.targets[0];
      console.log('Ra lenh: ra tran vao', target.ownerName, target.terrainName);
      ws.send(JSON.stringify({ t: 'order', mission: 'attack', targetCell: target.cellId }));
    }
    if (ordered && m.phase === 'report') {
      console.log('Chien bao:', (m.report || []).join(' | '));
      console.log('Diem cong hien:', startScore, '->', m.you.score,
        '| lanh tho:', m.nation.territory, '| quan con:', m.nation.troops);
      clearTimeout(deadline);
      console.log('SMOKE PASS');
      process.exit(0);
    }
  }
});
ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
