// node tools/test_router.js — проверка маршрутов на реальной геометрии
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/data.js'), 'utf8'), ctx);
const DV = ctx.window.DV, R = require('../site/router.js').create(DV), T = DV.tracks;
const coded = T.map((t, i) => i).filter(i => T[i].c);
let ok = 0, none = 0, rev = 0, bad = 0, swi = 0, sideBad = 0, ms = 0, worst = 0; const noneEx = {};
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const P = (t, end) => { const p = T[t].p; return end ? p[0] : p[p.length - 1]; };
for (let q = 0; q < 3000; q++) {
  const a = coded[rnd(coded.length)], b = coded[rnd(coded.length)], L = [0, 60, 200, 400][rnd(4)]; if (a === b) continue;
  const t0 = process.hrtime.bigint();
  const r = R.route([{ t: a, o: T[a].l / 2 }], [{ t: b, o: T[b].l / 2 }], { trainLen: L, easy: rnd(2) });
  const dt = Number(process.hrtime.bigint() - t0) / 1e6; ms += dt; worst = Math.max(worst, dt);
  if (!r) { none++; noneEx[T[a].y + T[a].c + '>' + T[b].y + T[b].c] = L; continue; }
  ok++; if (r.steps.some(s => s.type === 'reverse')) rev++;
  if (r.steps[r.steps.length - 1].t !== b) { bad++; console.log('не туда'); }
  // непрерывность и отсутствие изломов
  for (let i = 1; i < r.line.length - 1; i++) {
    const A = r.line[i - 1], B = r.line[i], C = r.line[i + 1], g = Math.hypot(C.x - B.x, C.z - B.z);
    if (B.cut || A.cut || C.cut) continue;
    if (g > 60) { bad++; console.log('разрыв', g, T[a].y, T[a].c, T[b].y, T[b].c); break; }
    const u = [B.x - A.x, B.z - A.z], v = [C.x - B.x, C.z - B.z], c = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v));
    if (c < 0.7 && Math.hypot(...u) > 0.5 && g > 0.5 && !r.steps.some(s => s.type === 'reverse' && Math.hypot(s.x - B.x, s.z - B.z) < 2)) { bad++; console.log('излом', c.toFixed(2), B, T[a].y + T[a].c, T[b].y + T[b].c); break; }
  }
  // сторона стрелки: независимо, по фактической линии маршрута против другой ветки
  for (const s of r.steps) if (s.type === 'switch') {
    swi++; const J = DV.junctions[s.j], far = k => { const [t, f] = J.o[k], p = f ? T[t].p : [...T[t].p].reverse(); return p[Math.min(p.length - 1, 3)]; };
    const me = far(s.k), ot = far(1 - s.k), [it, f] = J.i, q0 = f ? T[it].p[1] : T[it].p[T[it].p.length - 2];
    const h = [J.p[0] - q0[0], J.p[1] - q0[2]], cr = h[0] * ((me[2]) - ot[2]) - h[1] * (me[0] - ot[0]);
    if ((cr > 0 ? 'L' : 'R') !== s.side) sideBad++;
  }
}
console.log({ ok, none, rev, bad, switches: swi, sideBad, avgMs: (ms / 3000).toFixed(1), worstMs: worst.toFixed(1) }, Object.entries(noneEx).slice(0, 12));
const find = (y, c) => { const i = T.findIndex(t => t.y === y && t.c === c); return { t: i, o: T[i].l / 2 }; };
const r = R.route([find('HB', T.find(t => t.y === 'HB' && t.u === 'O').c)], [find('SM', T.find(t => t.y === 'SM' && t.u === 'I').c)], { trainLen: 200 });
console.log('HB→SM', (r.len / 1000).toFixed(1), 'км, подъём', r.up.toFixed(2), 'спуск', r.down.toFixed(2), r.steps.filter(s => s.type !== 'trail').map(s => s.type[0] + ':' + (s.name || '') + (s.side || '') + '@' + Math.round(s.d)).join(' '));
