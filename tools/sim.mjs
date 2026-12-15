// Mo phong can bang: spectate tran bot tang toc, in dien bien theo moc thoi gian game.
import WebSocket from 'ws';
const BASE = process.env.BASE || 'ws://localhost:3317';
const ws = new WebSocket(BASE);
let start = null, lastMark = -1;
ws.on('open', () => ws.send(JSON.stringify({ t: 'spectate' })));
ws.on('message', raw => {
  const m = JSON.parse(raw);
  if (m.t === 'state') {
    if (!start) start = Date.now();
    const gameSec = Math.floor((Date.now() - start) / 1000 * Number(process.env.GAME_SPEED || 20));
    const mark = Math.floor(gameSec / 60);
    if (mark !== lastMark) {
      lastMark = mark;
      const towers = m.ranking.map(r => r.towers);
      console.log(`phut ${mark}: con ${m.aliveCount} nuoc | dan dau B${m.ranking[0].table} ${m.ranking[0].towers} thap ${m.ranking[0].score} diem | top8 thap ${towers.join(',')}`);
    }
  }
  if (m.t === 'finished') {
    console.log('KET THUC. Thang: Ban', m.winner.table, m.winner.towers, 'thap', m.winner.score, 'diem');
    console.log('Top5:', m.ranking.slice(0, 5).map(r => `B${r.table}:${r.towers}thap/${r.score}`).join(' '));
    process.exit(0);
  }
});
setTimeout(() => { console.log('SIM TIMEOUT'); process.exit(1); }, 90000);
