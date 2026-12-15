// Smoke test RTS: vao ban -> keo quan sang thap ke ben -> cho quan den -> chiem thap.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 30s'); process.exit(1); }, 30000);
const ws = new WebSocket(BASE);
let map = null, dispatched = false, startTowers = null;
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'Smoke', dept: 'CNTT', table: 3 })));
ws.on('message', raw => {
  const m = JSON.parse(raw);
  if (m.t === 'map') map = m;
  if (m.t === 'state' && map) {
    if (startTowers === null) {
      startTowers = m.you.towers;
      console.log('Ban', m.you.table, '| thap', m.you.towers, '| quan', m.you.troops, '| luong', m.you.food);
    }
    if (!dispatched) {
      const cap = m.you.capital;
      const targets = map.edges.filter(([a, b]) => a === cap || b === cap)
        .map(([a, b]) => a === cap ? b : a)
        .sort((x, y) => m.nodes[x][1] - m.nodes[y][1]);
      const target = targets[0];
      dispatched = true;
      console.log('Keo quan: thanh', cap, '-> thap', target, '| quan gac', m.nodes[target][1]);
      ws.send(JSON.stringify({ t: 'role', role: 'march' }));
      setTimeout(() => ws.send(JSON.stringify({ t: 'dispatch', from: cap, to: target, pct: 1 })), 150);
    } else if (m.you.towers > startTowers) {
      console.log('Da chiem thap:', startTowers, '->', m.you.towers, '| quan con', m.you.troops, '| hang', m.you.rank);
      clearTimeout(deadline);
      console.log('SMOKE PASS');
      process.exit(0);
    }
  }
});
ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
