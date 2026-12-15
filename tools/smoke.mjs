// Smoke test: 6 nguoi vao game (du 6 nhom co) -> lenh nhay toi -> dung nhom gong co -> diem tang.
// Chay server truoc (khong EVENT_LOBBY), roi: npm run smoke
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3000';
const deadline = setTimeout(() => { console.error('SMOKE FAIL: qua 25s'); process.exit(1); }, 25000);
const clients = [];
let pressedBy = null;

function handleCommand(client, m) {
  if (!client.limb || m.kind === 'rest' || m.kind === 'freeze') return;
  const mine = m.targets && m.targets.includes(client.limb.id);
  if (mine && !pressedBy) {
    pressedBy = client;
    console.log('Lenh:', m.label, '->', client.name, '(' + client.limb.name + ') gong co');
    setTimeout(() => client.ws.send(JSON.stringify({ t: 'press', down: true })), 250);
    setTimeout(() => client.ws.send(JSON.stringify({ t: 'press', down: false })),
      Math.max(700, m.endsAt - Date.now() - 150));
  }
}
for (let i = 0; i < 6; i++) {
  const client = { name: `Smoke${i}`, limb: null, score0: 0, ws: new WebSocket(BASE) };
  clients.push(client);
  client.ws.on('open', () => client.ws.send(JSON.stringify({ t: 'join', name: client.name, dept: 'CNTT' })));
  client.ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.t === 'joined') {
      client.limb = m.limb; client.score0 = m.score;
      console.log(client.name, 'la co bap:', m.limb.icon, m.limb.name);
      if (m.command) handleCommand(client, m.command);
    }
    if (m.t === 'command') handleCommand(client, m);
    if (m.t === 'state' && pressedBy === client && m.score > client.score0) {
      console.log('Diem cua', client.name, 'tang:', client.score0, '->', m.score);
      clearTimeout(deadline);
      console.log('SMOKE PASS');
      process.exit(0);
    }
  });
  client.ws.on('error', e => { console.error('SMOKE FAIL:', e.message); process.exit(1); });
}
