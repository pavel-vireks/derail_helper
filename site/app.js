'use strict';
const DV = window.DV, T = DV.tracks, ST = DV.stations, R = DVRouter.create(DV);
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const USE = {
  O: ['Отправление', '#3ddc84'], I: ['Прибытие', '#4aa8ff'], L: ['Погрузка и выгрузка', '#ffb52e'], S: ['Хранение вагонов', '#b9bfba'],
  LP: ['Пассажирская платформа', '#ff8fb3'], SP: ['Пассажирский отстой', '#c79bff'], P: ['Стоянка', '#8d9a94'], D: ['Служебный', '#8d9a94']
};
const C = { route: '#3ddc84', amber: '#ffb52e', ink: '#efeadd', dim: '#a3aaa6', up: '#cf7a20', down: '#3f8fd9', bg: '#0e1112' };
const FONT = 'Bahnschrift,"Segoe UI",sans-serif';
const num = (x, n = 1) => x.toFixed(n).replace('.', ',');
const km = m => m < 950 ? Math.round(m / 10) * 10 + ' м' : num(m / 1000) + ' км';
const plate = y => `<span class="plate" style="background:${ST[y].color}">${y}</span>`;

/* ---------- сохранение ---------- */
const S = { mass: 400, len: 150, wet: false, norev: false, easy: false, A: null, B: null, tab: 'route', yard: 'HB', cur: 0 };
try { Object.assign(S, JSON.parse(localStorage.dvh || '{}')); } catch { }
const save = () => { try { localStorage.dvh = JSON.stringify(S); } catch { } };

/* ---------- геометрия ---------- */
T.forEach(t => {
  const bb = [1e9, 1e9, -1e9, -1e9]; let d = 0; t.d = [0];
  t.p.forEach((p, i) => {
    bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[2]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[2]);
    if (i) t.d.push(d += Math.hypot(p[0] - t.p[i - 1][0], p[2] - t.p[i - 1][2]));
  });
  t.bb = bb;
});
function at(t, f) {                      // точка на доле f длины пути
  const h = t.d[t.d.length - 1] * f, i = Math.max(1, t.d.findIndex(v => v >= h)), a = t.p[i - 1], b = t.p[i], u = (h - t.d[i - 1]) / (t.d[i] - t.d[i - 1] || 1);
  return [a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u];
}
const nearYard = (x, z) => Object.keys(ST).reduce((b, y) => { const d = Math.hypot(ST[y].p[0] - x, ST[y].p[1] - z); return d < b[1] ? [y, d] : b; }, [null, 1e9])[0];

/* ---------- вид: мир -> экран, перетаскивание и колесо ---------- */
class View {
  constructor(cv, draw, o = {}) {
    this.cv = cv; this.c = cv.getContext('2d'); this.draw = draw; this.o = o; this.m = [.06, 0, 0, -.06, 0, 0];
    new ResizeObserver(() => this.resize()).observe(cv);
    if (o.still) return;
    let drag = null;
    cv.addEventListener('pointerdown', e => { drag = { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (!drag) { if (o.hover) o.hover(e.offsetX, e.offsetY); return; }
      if (Math.hypot(e.offsetX - drag.sx, e.offsetY - drag.sy) > 4) drag.moved = true;
      if (drag.moved) { this.m[4] += e.offsetX - drag.x; this.m[5] += e.offsetY - drag.y; this.paint(); }
      drag.x = e.offsetX; drag.y = e.offsetY;
    });
    cv.addEventListener('pointerup', e => { if (drag && !drag.moved && o.click) o.click(e.offsetX, e.offsetY); drag = null; });
    cv.addEventListener('pointercancel', () => drag = null);
    cv.addEventListener('pointerleave', () => o.leave && o.leave());
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * .0015), e.offsetX, e.offsetY); }, { passive: false });
  }
  resize() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    const r = devicePixelRatio || 1, first = !this.w;
    this.cv.width = w * r; this.cv.height = h * r; this.r = r; this.w = w; this.h = h;
    if (first && this.o.fit) this.o.fit();
    this.paint(true);
  }
  get k() { return Math.hypot(this.m[0], this.m[1]); }
  zoom(f, x = this.w / 2, y = this.h / 2) {
    f = Math.min(this.o.max || 12, Math.max(this.o.min || .02, this.k * f)) / this.k;
    const m = this.m; for (let i = 0; i < 4; i++) m[i] *= f;
    m[4] = x - (x - m[4]) * f; m[5] = y - (y - m[5]) * f; this.paint();
  }
  s(x, z) { const m = this.m; return [m[0] * x + m[2] * z + m[4], m[1] * x + m[3] * z + m[5]]; }
  center(x, z, k) {
    if (k) { const f = k / this.k; for (let i = 0; i < 4; i++) this.m[i] *= f; }
    const [a, b] = this.s(x, z); this.m[4] += this.w / 2 - a; this.m[5] += this.h / 2 - b; this.paint();
  }
  fitBox(x0, z0, x1, z1, pad = 50) {
    const k = Math.min((this.w - pad * 2) / Math.max(x1 - x0, 50), (this.h - pad * 2) / Math.max(z1 - z0, 50));
    this.m = [k, 0, 0, -k, 0, 0]; this.center((x0 + x1) / 2, (z0 + z1) / 2);
  }
  paint(now) {
    const go = () => {
      this.q = 0; if (!this.w || !this.cv.clientWidth) return;
      const c = this.c; c.setTransform(this.r, 0, 0, this.r, 0, 0); c.clearRect(0, 0, this.w, this.h); this.draw(this, c);
    };
    if (now) go(); else if (!this.q) this.q = requestAnimationFrame(go);
  }
  seen(t) {
    const [a, b, c, d] = t.bb, q = [this.s(a, b), this.s(c, b), this.s(a, d), this.s(c, d)], X = q.map(p => p[0]), Y = q.map(p => p[1]);
    return Math.min(...X) < this.w + 20 && Math.max(...X) > -20 && Math.min(...Y) < this.h + 20 && Math.max(...Y) > -20;
  }
  poly(pts) {
    const c = this.c; let pen = false;
    for (const p of pts) {
      if (p.cut) { pen = false; continue; }
      const [x, y] = Array.isArray(p) ? this.s(p[0], p[2]) : this.s(p.x, p.z);
      pen ? c.lineTo(x, y) : c.moveTo(x, y); pen = true;
    }
  }
  stroke(list, color, w, dash = []) {     // list — массив ломаных
    const c = this.c; c.beginPath(); for (const p of list) this.poly(p);
    c.strokeStyle = color; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
  }
  label(txt, x, y, { bg = '#0e1112d9', fg = C.ink, size = 13, box } = {}) {
    const c = this.c; c.font = `600 ${size}px ${FONT}`;
    const w = c.measureText(txt).width + 10, h = size + 7, r = [x - w / 2, y - h / 2, w, h];
    if (box) { if (box.some(b => b[0] < r[0] + w && b[0] + b[2] > r[0] && b[1] < r[1] + h && b[1] + b[3] > r[1])) return false; box.push(r); }
    c.fillStyle = bg; c.beginPath(); c.roundRect(...r, 4); c.fill();
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, y + .5); return true;
  }
  pick(x, y, list, max = 14) {
    let best = null, bd = max;
    for (const i of list || T.keys()) {
      const t = T[i]; if (!this.seen(t)) continue;
      let a = this.s(t.p[0][0], t.p[0][2]);
      for (let k = 1; k < t.p.length; k++) {
        const b = this.s(t.p[k][0], t.p[k][2]), dx = b[0] - a[0], dy = b[1] - a[1];
        const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[0] + dx * u - x, a[1] + dy * u - y);
        if (d < bd) { bd = d; best = { t: i, o: (t.d[k - 1] + (t.d[k] - t.d[k - 1]) * u) / (t.d[t.d.length - 1] || 1) * t.l }; }
        a = b;
      }
    }
    return best;
  }
}

/* ---------- точки А и Б ---------- */
const coded = [...T.keys()].filter(i => T[i].c);
const LOOK = { А: 'A', В: 'B', С: 'C', Е: 'E', О: 'O', Р: 'P', М: 'M', Т: 'T', Н: 'H', К: 'K', І: 'I' };
// «НВ-E-04-O», «hb e4o» и «HB E-4-O» — одно и то же
const norm = s => s.toUpperCase().replace(/[АВСЕОРМТНКІ]/g, c => LOOK[c]).replace(/[^A-Z0-9]+/g, ' ').replace(/(^|[^0-9])0+(?=\d)/g, '$1').replace(/ /g, '');
const ENTRIES = [...Object.keys(ST).map(y => ({ kind: 'st', y, key: norm(y), name: ST[y].name.toLowerCase() })),
  ...coded.map(i => ({ kind: 'tr', t: i, y: T[i].y, key: norm(T[i].y + T[i].c), name: '' }))];
const valid = e => e && (e.kind === 'st' ? ST[e.y] : T[e.t]) ? e : null;
S.A = valid(S.A); S.B = valid(S.B); if (!ST[S.yard]) S.yard = 'HB';
function epLabel(e) {
  if (!e) return '';
  if (e.kind === 'st') return `${e.y} — ${ST[e.y].name}`;
  const t = T[e.t]; return t.c ? `${t.y} ${t.c}` : `${t.r ? 'Перегон' : 'Путь'} рядом с ${nearYard(...at(t, .5))}`;
}
function epList(e, end) {
  if (e.kind !== 'st') return [{ t: e.t, o: e.o ?? T[e.t].l / 2 }];
  const all = coded.filter(i => T[i].y === e.y), w = all.filter(i => T[i].u === (end === 'A' ? 'O' : 'I'));
  return (w.length ? w : all).map(i => ({ t: i, o: T[i].l / 2 }));
}
let picking = null, route = null, acts = [];
function setEnd(end, e) { S[end] = e; S.cur = 0; picking = !S.A ? 'A' : !S.B ? 'B' : null; compute(true); }

/* ---------- маршрут ---------- */
function compute(fit) {
  $('#inA').value = epLabel(S.A); $('#inB').value = epLabel(S.B);
  $$('.pick').forEach(b => b.setAttribute('aria-pressed', b.dataset.pick === picking));
  $('#map').classList.toggle('picking', !!picking);
  $('#hint').textContent = picking ? `Кликни по рельсам: точка ${picking === 'A' ? 'А (откуда)' : 'Б (куда)'}` : '';
  route = null; let fail = false, forced = false;
  if (S.A && S.B) {
    const o = { trainLen: S.len, easy: S.easy, noReverse: S.norev }, a = epList(S.A, 'A'), b = epList(S.B, 'B');
    route = R.route(a, b, o);
    if (!route && S.norev) { route = R.route(a, b, { ...o, noReverse: false }); forced = !!route; }
    fail = !route;
  }
  acts = route ? route.steps.filter(s => s.type !== 'trail') : [];
  S.cur = Math.min(S.cur, Math.max(0, acts.length - 1));
  $('#profwrap').hidden = !route;
  renderPanel(fail, forced); save();
  if (main.w) main.resize();          // профиль мог появиться и отъесть высоту
  if (route && fit && main.w) fitRoute();
  main.paint(); prof.paint(); sw.paint();
}
// оценка тяги между паспортными точками 0 % и 2 %: тяга = вес × (сопротивление + уклон)
function cap(l, g, wet) {
  const m0 = l.ton[0], m2 = wet ? l.ton[2] : l.ton[1], r = 2 * m2 / (m0 - m2);
  return g <= 0 ? m0 : Math.min(m0, m2 * (r + 2) / (r + g));
}
const round = x => { const q = x < 200 ? 10 : 50; return Math.floor(x / q) * q; };

const ICON = { switch: s => s.side === 'L' ? '↰' : '↱', reverse: () => '⇅', turntable: () => '⟳', arrive: () => '⚑' };
const TITLE = {
  switch: s => s.side === 'L' ? 'Влево' : 'Вправо', reverse: () => 'Меняем направление', turntable: () => 'Поворотный круг',
  arrive: s => 'Приехали: ' + (T[s.t].c ? `${T[s.t].y} ${T[s.t].c}` : 'точка Б')
};
const SUB = {
  switch: s => 'стрелка ' + s.name,
  reverse: s => `проедь ${s.after ? 'за стрелку ' + s.after : 'вперёд'} на ${km(s.need)}, остановись и двигайся обратно`,
  turntable: () => 'только локомотив, без вагонов',
  arrive: s => T[s.t].c ? `${USE[T[s.t].u][0].toLowerCase()}, длина пути ${Math.round(T[s.t].l)} м` : ''
};

function renderPanel(fail, forced) {
  const sum = $('#summary'), st = $('#steps'); $('#card').hidden = !route;
  if (!route) {
    sum.innerHTML = fail ? `<div class="warn">Проехать так не получается${S.len > 35 ? `: составу ${S.len} м не хватает места для смены направления или на пути поворотный круг. Если едет один локомотив, поставь длину 20 м.` : '.'}</div>` : '';
    st.innerHTML = fail ? '' : '<li class="info" style="display:block">Укажи точки А и Б: кликом по карте, названием станции или номером пути из задания, например HB E-4-O.</li>';
    return;
  }
  const r = route, count = t => acts.filter(s => s.type === t).length, rev = count('reverse'), warn = [];
  const last = T[acts[acts.length - 1].t];
  if (last.c && S.len > last.l) warn.push(`Состав ${S.len} м длиннее пути назначения (${Math.round(last.l)} м).`);
  if (forced) warn.push('Совсем без смены направления сюда не попасть, показан лучший вариант.');
  const fits = DV.locos.filter(l => l.id !== 'DM1U').map(l => { const c = cap(l, r.up, S.wet); return `<span class="chip ${c >= S.mass ? '' : 'no'}">${l.id} <small>${round(c)} т</small></span>`; }).join('');
  sum.innerHTML = `<div class="nums"><div><strong>${km(r.len)}</strong>путь</div><div><strong>${count('switch')}</strong>стрелок</div>${rev ? `<div><strong>${rev}</strong>смена напр.</div>` : ''}<div><strong>${num(r.up)} %</strong>↗ подъём до</div><div><strong>${num(r.down)} %</strong>↘ спуск до</div></div>
    <div class="fit">Кто потянет ${S.mass} т${S.wet ? ' в дождь' : ''} (оценка): ${fits}</div>${warn.map(w => `<div class="warn">${w}</div>`).join('')}`;
  const rows = acts.map((s, i) => ({ d: s.d, i, s })).concat(r.hills.map(h => ({ d: h.d, h }))).sort((a, b) => a.d - b.d || (a.h ? -1 : 1));
  st.innerHTML = rows.map(x => x.h
    ? `<li class="info"><i>${x.h.sg > 0 ? '↗' : '↘'}</i><span>${x.h.sg > 0 ? 'Подъём' : 'Спуск'} до ${num(x.h.max)} %, ${km(x.h.to - x.h.d)}</span><span class="km">${num(x.d / 1000)} км</span></li>`
    : `<li data-i="${x.i}"><i>${ICON[x.s.type](x.s)}</i><span>${TITLE[x.s.type](x.s)}<br><small>${SUB[x.s.type](x.s)}</small></span><span class="km">${num(x.d / 1000)} км</span></li>`).join('');
  renderCur();
}
function renderCur(scroll) {
  if (!route) return;
  const s = acts[S.cur], p = acts[S.cur - 1], sub = SUB[s.type](s);
  $('#cardtxt').innerHTML = `<strong>${ICON[s.type](s)} ${TITLE[s.type](s)}</strong><span>${sub}${sub ? '<br>' : ''}${p ? `через ${km(s.d - p.d)} после предыдущего` : `через ${km(s.d)} от старта`} · ${S.cur + 1} из ${acts.length}</span>`;
  $('#prev').disabled = !S.cur; $('#nextb').disabled = S.cur === acts.length - 1;
  $$('#steps li[data-i]').forEach(li => {
    const i = +li.dataset.i; li.classList.toggle('cur', i === S.cur); li.classList.toggle('done', i < S.cur);
    if (scroll && i === S.cur) li.scrollIntoView({ block: 'nearest' });
  });
}
function go(i) {
  if (!route) return;
  S.cur = Math.max(0, Math.min(acts.length - 1, i)); save(); renderCur(true); sw.paint(); prof.paint();
  const s = acts[S.cur]; main.center(s.x, s.z, Math.max(main.k, .6));
}

/* ---------- большая карта ---------- */
const img = new Image(); img.onload = () => main.paint(); img.src = 'map.jpg';
function drawTracks(v, list, base) {
  const k = v.k, w = base || Math.max(1.3, Math.min(4, k * 3.2)), vis = list.filter(t => v.seen(t)), P = l => l.map(t => t.p);
  if (!base) v.stroke(P(vis), '#000a', w + 2.5);
  v.stroke(P(vis.filter(t => !t.c)), base ? '#59635f' : '#d8d2bf', w);
  for (const u in USE) v.stroke(P(vis.filter(t => t.u === u)), k > .12 || base ? USE[u][1] : '#d8d2bf', w);
  return vis;
}
function marker(v, x, z, txt, bg) {
  const [a, b] = v.s(x, z), c = v.c; c.beginPath(); c.arc(a, b, 13, 0, 7); c.fillStyle = bg; c.fill(); c.lineWidth = 2.5; c.strokeStyle = C.bg; c.stroke();
  c.fillStyle = C.bg; c.font = `700 15px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, a, b + 1);
}
function drawRoute(v, w) {
  v.stroke([route.line], '#06140c', w + 5);
  v.stroke(route.stubs, C.route, w * .7, [3, w * 2]);
  v.stroke([route.line], C.route, w);
}
function drawStepDots(v, lim = Infinity) {
  const c = v.c, put = i => {
    const s = acts[i]; if (!s || s.type === 'arrive' || Math.abs(i - S.cur) > lim) return;
    const [x, y] = v.s(s.x, s.z), on = i === S.cur, r = on ? 13 : 9;
    if (x < -20 || y < -20 || x > v.w + 20 || y > v.h + 20 || (!on && v.k < .05)) return;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = on ? C.amber : i < S.cur ? '#59635f' : C.ink; c.fill(); c.lineWidth = 2; c.strokeStyle = C.bg; c.stroke();
    c.fillStyle = C.bg; c.font = `700 ${on ? 17 : 12}px "Segoe UI Symbol","Segoe UI",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(s.type === 'switch' ? (s.side === 'L' ? '←' : '→') : s.type === 'reverse' ? '⇅' : '⟳', x, y);
  };
  acts.forEach((_, i) => i !== S.cur && put(i)); put(S.cur);
}
const main = new View($('#map'), (v, c) => {
  if (img.complete && img.naturalWidth) { const [x, y] = v.s(0, DV.size), w = DV.size * v.k; c.globalAlpha = v.k > .6 ? .28 : .55; c.drawImage(img, x, y, w, w); c.globalAlpha = 1; }
  const vis = drawTracks(v, T), box = [];
  if (route) { drawRoute(v, Math.max(4, Math.min(7, v.k * 6))); drawStepDots(v); }
  if (v.k > .25) for (const t of vis) if (t.c && t.l * v.k > 46) v.label(t.c, ...v.s(...at(t, .5)), { size: 12, fg: USE[t.u][1], box });
  if (v.k > .2) for (const p of DV.poi) v.label(p.k === 'svc' ? '🔧' : '🛒', ...v.s(...p.p), { box });
  if (v.k < .6) for (const y in ST) { const [a, b] = v.s(...ST[y].p); v.label(v.k > .07 ? `${y} ${ST[y].name}` : y, a, b - 16, { bg: ST[y].color + 'f0', fg: '#fff', size: 14, box }); }
  const mk = (e, n, col) => {
    if (!e) return; let p;
    if (route) { const L = route.line, q = n === 'А' ? L[0] : L[L.length - 1]; p = [q.x, q.z]; }
    else if (e.kind === 'st') p = ST[e.y].p; else p = at(T[e.t], (e.o ?? T[e.t].l / 2) / T[e.t].l);
    marker(v, ...p, n, col);
  };
  mk(S.A, 'А', C.route); mk(S.B, 'Б', C.amber);
}, {
  min: .03, max: 8, fit: () => route ? fitRoute() : fitAll(),
  click: (x, y) => { const p = main.pick(x, y, null, 22); if (!p) return; if (picking) setEnd(picking, { kind: 'tr', ...p }); else if (T[p.t].c) openYard(T[p.t].y, p.t); },
  hover: (x, y) => {
    const p = main.pick(x, y, coded, 9), tip = $('#maptip'); tip.hidden = !p; if (!p) return;
    const t = T[p.t]; tip.innerHTML = `${plate(t.y)} <b>${t.c}</b> · ${USE[t.u][0].toLowerCase()}, ${Math.round(t.l)} м`;
    tip.style.left = Math.min(x + 14, main.w - 280) + 'px'; tip.style.top = y + 14 + 'px';
  },
  leave: () => $('#maptip').hidden = true
});
const fitAll = () => main.fitBox(900, 1100, 16200, 16000, 20);
function fitRoute() { const L = route.line, X = L.map(p => p.x), Z = L.map(p => p.z); main.fitBox(Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z), 70); }

/* ---------- схема стрелки: направление движения всегда вверх ---------- */
const sw = new View($('#sw'), (v, c) => {
  if (!route) return;
  const s = acts[S.cur], L = route.line; let hx, hz;
  if (s.type === 'switch') { const [t, f] = DV.junctions[s.j].i, P = T[t].p, q = f ? P[1] : P[P.length - 2]; hx = s.x - q[0]; hz = s.z - q[2]; }
  else {
    let i = L.findIndex(p => p.d >= s.d - .5); if (i < 1) i = i < 0 ? L.length - 1 : 1;
    let a = i - 1; while (a > 0 && Math.hypot(L[i].x - L[a].x, L[i].z - L[a].z) < 3) a--;
    hx = L[i].x - L[a].x; hz = L[i].z - L[a].z;
  }
  const n = Math.hypot(hx, hz) || 1; hx /= n; hz /= n;
  const nx = acts[S.cur + 1], gap = s.type === 'switch' && nx && nx.type === 'switch' ? nx.d - s.d : 0;
  const back = s.type === 'switch' ? 35 : 130, ahead = s.type === 'switch' || s.type === 'turntable' ? Math.max(110, Math.min(260, gap + 60)) : 60;
  const ky = v.h / (ahead + back), kx = Math.min(ky * 3.2, 9);      // поперёк растянуто, чтобы ветки разошлись
  v.m = [kx * hz, -ky * hx, -kx * hx, -ky * hz, 0, 0];              // вправо по ходу = (hz, -hx)
  const [a, b] = v.s(s.x, s.z); v.m[4] = v.w / 2 - a; v.m[5] = v.h * ahead / (ahead + back) - b;
  const near = T.filter(t => t.bb[0] < s.x + 400 && t.bb[2] > s.x - 400 && t.bb[1] < s.z + 400 && t.bb[3] > s.z - 400), P = near.map(t => t.p);
  v.stroke(P, '#59666a', 9); v.stroke(P, C.bg, 4);
  // только ближайший участок маршрута, чтобы не путать с другими проходами по тем же путям
  const seg = L.filter(p => p.d >= s.d - back - 60 && p.d <= (s.type === 'reverse' ? s.d + .5 : s.d + ahead + 120));
  v.stroke([seg], C.route, 9);
  if (s.type === 'reverse') v.stroke([route.stubs[acts.slice(0, S.cur).filter(q => q.type === 'reverse').length]], C.route, 7, [4, 14]);
  const box = [];
  for (const t of near) if (t.c) for (const f of [.5, .25, .75, .05, .95]) {
    const [x, y] = v.s(...at(t, f)); if (x > 30 && x < v.w - 30 && y > 14 && y < v.h - 30 && v.label(t.c, x, y, { fg: USE[t.u][1], size: 14, box })) break;
  }
  drawStepDots(v, 3);
  v.label('↑ по ходу движения', 78, v.h - 16, { fg: C.dim });
}, { still: true });

/* ---------- профиль ---------- */
let hov = null;
const prof = new View($('#prof'), (v, c) => {
  if (!route) return;
  const P = route.prof, W = v.w - 64, H = v.h - 44, x0 = 48, y0 = 22, len = route.len || 1, ys = P.map(p => p.y);
  const lo = Math.min(...ys), hi = Math.max(Math.max(...ys), lo + 30), X = d => x0 + d / len * W, Y = y => y0 + H - (y - lo) / (hi - lo) * H;
  const path = (a, b) => { c.beginPath(); let f = true; for (const p of P) if (p.d >= a && p.d <= b) { f ? c.moveTo(X(p.d), Y(p.y)) : c.lineTo(X(p.d), Y(p.y)); f = false; } };
  path(0, len); c.lineTo(X(P[P.length - 1].d), y0 + H); c.lineTo(X(0), y0 + H); c.fillStyle = '#efeadd1a'; c.fill();
  const stroke = (a, b, col, w) => { path(a, b); c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.stroke(); };
  stroke(0, len, C.dim, 2); const box = [];
  for (const h of route.hills) stroke(h.d, h.to, h.sg > 0 ? C.up : C.down, 4);
  for (const h of [...route.hills].sort((a, b) => b.max - a.max)) {
    const m = (h.d + h.to) / 2, p = P[Math.min(P.length - 1, Math.round(m / 25))];
    v.label(`${h.sg > 0 ? '↗' : '↘'} ${num(h.max)} %`, Math.min(v.w - 40, Math.max(x0 + 34, X(m))), Math.max(12, Y(p.y) - 16), { size: 12, bg: '#1b2022', box });
  }
  c.fillStyle = C.dim; c.font = `12px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'right'; c.fillText(Math.round(hi) + ' м', x0 - 6, y0 + 4); c.fillText(Math.round(lo) + ' м', x0 - 6, y0 + H - 4);
  c.textBaseline = 'alphabetic'; c.textAlign = 'center'; const st = [.1, .5, 1, 2, 5, 10].find(q => len / 1000 / q <= 9) || 10;
  for (let i = 0; i * st * 1000 <= len; i++) c.fillText(num(i * st, st < 1 ? 1 : 0) + (i ? '' : ' км'), X(i * st * 1000), v.h - 6);
  c.fillStyle = C.amber; c.fillRect(X(acts[S.cur].d) - 1, y0 - 8, 2, H + 8);
  if (hov) { c.fillStyle = C.ink; c.fillRect(X(hov.d) - .5, y0, 1, H); c.beginPath(); c.arc(X(hov.d), Y(hov.y), 4, 0, 7); c.fill(); }
}, { still: true });
$('#prof').addEventListener('pointermove', e => {
  if (!route) return;
  const p = route.prof[Math.round((e.offsetX - 48) / (prof.w - 64) * route.len / 25)], tip = $('#proftip'); hov = p || null; tip.hidden = !p;
  if (p) { tip.textContent = `${num(p.d / 1000)} км · высота ${Math.round(p.y)} м · ${p.g >= 0 ? '↗' : '↘'} ${num(Math.abs(p.g))} %`; tip.style.left = Math.min(e.offsetX + 12, prof.w - 270) + 'px'; tip.style.top = '4px'; }
  prof.paint();
});
$('#prof').addEventListener('pointerleave', () => { hov = null; $('#proftip').hidden = true; prof.paint(); });
$('#prof').addEventListener('click', () => { if (!hov) return; const L = route.line, p = L.find(q => q.d >= hov.d) || L[L.length - 1]; main.center(p.x, p.z, Math.max(main.k, .3)); });

/* ---------- поиск ---------- */
let sug = [], sel = 0, sugEnd = 'A';
function suggest(end, q) {
  const n = norm(q), l = q.trim().toLowerCase(); sugEnd = end; sel = 0;
  sug = !l ? ENTRIES.filter(e => e.kind === 'st') : ENTRIES.filter(e => (n && e.key.startsWith(n)) || (e.name && e.name.includes(l)));
  if (l && sug.length && sug.length <= 2 && sug.every(e => e.kind === 'st')) sug = sug.flatMap(e => [e, ...ENTRIES.filter(x => x.kind === 'tr' && x.y === e.y)]);
  sug = [...new Set(sug)].slice(0, 60);
  const ul = $('#sugg'); ul.hidden = !sug.length; ul.style.top = $(`.end[data-end=${end}]`).offsetTop + 46 + 'px';
  ul.innerHTML = sug.map((e, i) => `<li data-i="${i}" aria-selected="${!i}">${plate(e.y)} ${e.kind === 'st' ? `${esc(ST[e.y].name)}<small>любой путь ${end === 'A' ? 'отправления' : 'прибытия'}</small>` : `<b>${T[e.t].c}</b><small>${USE[T[e.t].u][0].toLowerCase()}, ${Math.round(T[e.t].l)} м</small>`}</li>`).join('');
}
function choose(i) {
  const e = sug[i]; $('#sugg').hidden = true; if (!e) return;
  document.activeElement.blur(); setEnd(sugEnd, e.kind === 'st' ? { kind: 'st', y: e.y } : { kind: 'tr', t: e.t });
}
for (const end of ['A', 'B']) {
  const i = $('#in' + end);
  i.addEventListener('focus', () => { i.select(); suggest(end, ''); });
  i.addEventListener('input', () => suggest(end, i.value));
  i.addEventListener('blur', () => setTimeout(() => { if (!/^in[AB]$/.test(document.activeElement.id)) $('#sugg').hidden = true; if (document.activeElement !== i) i.value = epLabel(S[end]); }, 120));
  i.addEventListener('keydown', e => {
    if (e.key === 'Enter') choose(sel); else if (e.key === 'Escape') i.blur();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + sug.length) % (sug.length || 1);
      [...$('#sugg').children].forEach((li, k) => { li.setAttribute('aria-selected', k === sel); if (k === sel) li.scrollIntoView({ block: 'nearest' }); });
    }
  });
}
$('#sugg').addEventListener('pointerdown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); choose(+li.dataset.i); } });

/* ---------- станции ---------- */
const yardCache = {}; let ySel = null;
function yardSet(y) {
  if (yardCache[y]) return yardCache[y];
  const idx = coded.filter(i => T[i].y === y), own = idx.map(i => T[i]), M = 120;
  const b = [Math.min(...own.map(t => t.bb[0])), Math.min(...own.map(t => t.bb[1])), Math.max(...own.map(t => t.bb[2])), Math.max(...own.map(t => t.bb[3]))];
  const all = T.filter(t => t.bb[0] < b[2] + M && t.bb[2] > b[0] - M && t.bb[1] < b[3] + M && t.bb[3] > b[1] - M);
  // главная ось станции — по горизонтали
  const P = own.flatMap(t => t.p), n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, mz = P.reduce((s, p) => s + p[2], 0) / n;
  let xx = 0, zz = 0, xz = 0; for (const p of P) { xx += (p[0] - mx) ** 2; zz += (p[2] - mz) ** 2; xz += (p[0] - mx) * (p[2] - mz); }
  const a = .5 * Math.atan2(2 * xz, xx - zz); let u = [Math.cos(a), Math.sin(a)]; if (u[0] < 0) u = [-u[0], -u[1]];
  const w = [-u[1], u[0]], U = P.map(p => p[0] * u[0] + p[2] * u[1]), V = P.map(p => p[0] * w[0] + p[2] * w[1]);
  return yardCache[y] = { own, idx, all, u, w, ext: [Math.min(...U), Math.max(...U), Math.min(...V), Math.max(...V)] };
}
function fitYard() {
  if (!yard.w) return;
  const { u, w, ext: [a, b, c, d] } = yardSet(S.yard), k0 = (yard.w - 90) / (b - a + 60), h = (yard.h - 90) / (d - c + 20);
  const st = Math.max(1, Math.min(6, h / k0)), k = Math.min(k0, h / st);
  yard.m = [k * u[0], -k * st * w[0], k * u[1], -k * st * w[1], 0, 0];
  const U = (a + b) / 2, V = (c + d) / 2; yard.center(U * u[0] + V * w[0], U * u[1] + V * w[1]);
}
const yard = new View($('#yard'), (v, c) => {
  const y = yardSet(S.yard), box = []; drawTracks(v, y.all, 4);
  if (route) { c.globalAlpha = .4; v.stroke([route.line], C.route, 12); c.globalAlpha = 1; }
  if (ySel !== null) { v.stroke([T[ySel].p], C.amber, 9); v.label(T[ySel].c, ...v.s(...at(T[ySel], .5)), { bg: C.amber, fg: C.bg, size: 17, box }); }
  for (const t of y.own) if (T[ySel] !== t) for (const f of [.5, .3, .7, .15, .85]) if (v.label(t.c, ...v.s(...at(t, f)), { fg: USE[t.u][1], size: 14, box })) break;
  v.label('🏠 Офис', ...v.s(...ST[S.yard].p), { bg: ST[S.yard].color, fg: '#fff', box });
  for (const p of DV.poi) if (p.y === S.yard) v.label(p.k === 'svc' ? '🔧 Сервис' : '🛒 Магазин', ...v.s(...p.p), { box, size: 12 });
  const cx = 36, cy = v.h - 38; c.save(); c.translate(cx, cy); c.rotate(Math.atan2(v.m[3], v.m[2]));
  c.beginPath(); c.moveTo(22, 0); c.lineTo(-12, -8); c.lineTo(-6, 0); c.lineTo(-12, 8); c.closePath(); c.fillStyle = C.ink; c.fill(); c.restore();
  c.fillStyle = C.ink; c.font = `700 14px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('север', cx + 28, cy);
}, {
  min: .05, max: 10, fit: () => fitYard(),
  click: (x, y) => { const p = yard.pick(x, y, yardSet(S.yard).idx, 18); pickTrack(p ? p.t : null); },
  hover: (x, y) => { $('#yard').style.cursor = yard.pick(x, y, yardSet(S.yard).idx, 10) ? 'pointer' : ''; }
});
function pickTrack(i) {
  ySel = i; const el = $('#yardpick'); el.hidden = i === null;
  $$('.codes button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.t === i));
  if (i !== null) {
    const t = T[i], ld = ST[S.yard].load.find(l => l[0] === i);
    el.innerHTML = `<h3>${t.y} ${t.c}</h3>${USE[t.u][0]}, ${Math.round(t.l)} м<br>Твой состав ${S.len} м ${S.len <= t.l ? 'помещается' : 'не помещается'}${ld ? `<br><small>${esc(ld[1].slice(0, 8).join(', '))}${ld[1].length > 8 ? '…' : ''}</small>` : ''}<div class="row"><button data-go="A">Отсюда</button><button data-go="B">Сюда</button></div>`;
  }
  yard.paint();
}
$('#yardpick').addEventListener('click', e => { const g = e.target.dataset.go; if (g) { setEnd(g, { kind: 'tr', t: ySel }); if (S.A && S.B) tab('route'); } });
const cargoList = l => l.map(([c, st]) => `<li>${esc(c.slice(0, 4).join(', '))}${c.length > 4 ? ` <small title="${esc(c.join(', '))}">и ещё ${c.length - 4}</small>` : ''} ${[...new Set(st)].filter(Boolean).map(plate).join(' ')}</li>`).join('') || '<li>нет</li>';
function showYard(y, t = null) {
  S.yard = y; save(); const s = ST[y], own = yardSet(y).idx;
  $$('#stlist button').forEach(b => b.setAttribute('aria-current', b.dataset.y === y));
  $('#sthead').innerHTML = `<h1>${plate(y)} ${esc(s.name)}</h1><p>Клик по пути: длина, назначение и «отсюда / сюда». Схема растянута поперёк, чтобы пути не слипались.</p>`;
  const sect = Object.keys(USE).map(u => [u, own.filter(i => T[i].u === u).sort((a, b) => T[a].c.localeCompare(T[b].c, 'en', { numeric: true }))]).filter(x => x[1].length);
  $('#sttracks').innerHTML = sect.map(([u, l]) => `<div><h3><i style="background:${USE[u][1]}"></i>${USE[u][0]} (${u})</h3><div class="codes">${l.map(i => `<button data-t="${i}">${T[i].c}<small>${Math.round(T[i].l)} м</small></button>`).join('')}</div></div>`).join('')
    + `<div><h3>Что принимает и откуда</h3><ul>${cargoList(s.cin)}</ul></div><div><h3>Что отправляет и куда</h3><ul>${cargoList(s.cout)}</ul></div>`
    + (s.spawn.length ? `<div><h3>Где появляются локомотивы</h3><ul>${s.spawn.map(([i, g]) => `<li><b>${T[i].c}</b> ${[...new Set(g)].join(', ')}</li>`).join('')}</ul></div>` : '');
  fitYard(); pickTrack(t);
}
const openYard = (y, t = null) => { S.yard = y; ySel = t; tab('book'); };
$('#sttracks').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) pickTrack(+b.dataset.t); });
$('#stlist').innerHTML = Object.keys(ST).sort((a, b) => ST[a].name.localeCompare(ST[b].name, 'ru')).map(y => `<button data-y="${y}">${plate(y)}<span>${esc(ST[y].name)}</span></button>`).join('');
$('#stlist').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showYard(b.dataset.y); });

/* ---------- локомотивы ---------- */
const speedAt = (g, rpm, ratio) => rpm * g.r * 2 * Math.PI * 60 / 1000 / ratio;      // км/ч
function gearSeq(l, mode) {
  const b = l.gear.boxes;
  if (b.transmission) return b.transmission.map((r, i) => ({ n: '' + i, r })).filter(x => x.r);
  const all = []; b.transmissionA.forEach((x, i) => b.transmissionB.forEach((y, j) => all.push({ a: i + 1, b: j + 1, n: `${i + 1}${j + 1}`, r: x * y })));
  all.sort((p, q) => q.r - p.r);
  const want = { easy: ['11', '21', '22', '32', '33'], heavy: ['11', '12', '21', '22', '32', '23', '33'] }[mode];
  return want ? all.filter(x => want.includes(x.n)) : all;
}
// схема рычагов как в кабине: слева А, справа Б, 1-е положение внизу; жёлтый — рычаг, который двигаем, пустое кольцо — откуда
function levers(x, p) {
  const col = (k, name) => { const moved = p && p[k] !== x[k]; return `<span class="lv ${moved ? 'mv' : ''}">${[3, 2, 1].map(n => `<i class="${n === x[k] ? 'at' : moved && n === p[k] ? 'was' : ''}"></i>`).join('')}<small>${name}</small></span>`; };
  return `<div class="levers" role="img" aria-label="КПП А: ${x.a}, КПП Б: ${x.b}">${col('a', 'А')}${col('b', 'Б')}</div>`;
}
let gmode = 'easy'; const gspd = { DM3: 10, DM1U: 10 };
function gearHTML(id) {
  const l = DV.locos.find(x => x.id === id), g = l.gear, seq = gearSeq(l, id === 'DM3' ? gmode : 'all'), v = gspd[id];
  let on = seq.findIndex(x => speedAt(g, g.peak, x.r) >= v); if (on < 0) on = seq.length - 1;
  const rpm = Math.max(g.idle, v / speedAt(g, 1, seq[on].r)), top = Math.floor(speedAt(g, g.max, seq[seq.length - 1].r));
  const cards = seq.map((x, i) => {
    const p = seq[i - 1], how = !p || !x.a ? '' : p.a !== x.a && p.b !== x.b ? 'двигать оба' : p.a !== x.a ? 'двигать только А' : 'двигать только Б';
    return `<div class="g ${i === on ? 'on' : ''}">${x.a ? levers(x, p) : ''}<b>${x.a ? `А${x.a} Б${x.b}` : x.n}</b><em>до ${Math.round(speedAt(g, g.peak, x.r))} км/ч</em><span>предел ${Math.round(speedAt(g, g.max, x.r))}</span><span>${how}</span></div>`;
  }).join('');
  return `<div class="speed"><span>Моя скорость</span><input type="range" min="0" max="${top}" value="${Math.min(v, top)}" data-g="${id}" aria-label="Скорость, км/ч"><div class="now">${seq[on].a ? levers(seq[on]) : ''}<output>${v} км/ч</output><strong>→ ${seq[on].a ? `КПП А: ${seq[on].a}, КПП Б: ${seq[on].b}` : 'передача ' + seq[on].n}</strong><span>≈ ${Math.round(rpm / 10) * 10} об/мин</span></div></div><div class="ladder">${cards}</div>`;
}
function whereFound(id) {
  const r = [];
  for (const y in ST) { let no = 1; for (const [, g] of ST[y].spawn) no *= 1 - g.filter(x => x === id).length / g.length; if (no < 1) r.push([y, 1 - no]); }
  return r.sort((a, b) => b[1] - a[1]);
}
const brakeTip = l => l.tech.some(t => /неавт/.test(t[1])) ? 'Поездной тормоз без автоперекрыши: дал порцию торможения и верни ручку в перекрышу, иначе давление продолжит меняться.' : 'Поездной тормоз с автоперекрышей: положение ручки и есть сила торможения.';
function verdict(l) {
  if (S.mass > l.ton[0]) return '✕ Тяжело даже по ровному';
  if (S.mass <= (S.wet ? l.ton[2] : l.ton[1])) return '✓ Вытянет даже подъём 2 %';
  let g = 0; while (g < 2 && cap(l, g + .05, S.wet) >= S.mass) g += .05;
  return `△ Вытянет подъём примерно до ${num(g)} %`;
}
function renderLocos() {
  const g = DV.locos.find(l => l.id === 'DM3').gear;
  $('#locos').innerHTML = `<h2>DM3: как переключать</h2><div class="gearbox"><p><b>Тяга в ноль → переключил → тяга обратно.</b> Вверх переключай около ${g.peak} об/мин (пик мощности), предел ${g.max}. Обороты падают к ${g.idle} и мотор тужится: нужна передача ниже.</p>
    <div class="modes">${[['easy', 'Спокойно: один рычаг за раз'], ['heavy', 'Тяжёлый состав'], ['all', 'Все 9 передач']].map(([k, n]) => `<button data-mode="${k}" aria-pressed="${k === gmode}">${n}</button>`).join('')}</div><div id="gDM3">${gearHTML('DM3')}</div>
    <p class="note">На схеме: закрашено — где стоит рычаг, жёлтый — какой рычаг двигать, пустое кольцо — откуда. Первая передача внизу.</p>
    <p class="note">Вниз переключай, только когда скорость ниже предела той передачи, на которую идёшь. Скорости посчитаны из передаточных чисел игры без проскальзывания гидромуфты: под нагрузкой реальная скорость чуть меньше.</p></div>
    <h2>Что потянет ${S.mass} т${S.wet ? ' в дождь' : ''}</h2><div class="lgrid">${DV.locos.map(l => {
      const w = whereFound(l.id);
      return `<article class="lcard"><h3>${l.full}<small>${esc(l.roles.join(', ').toLowerCase())}</small></h3>
      <div class="ton"><div><strong>${l.ton[0]} т</strong>по ровному</div><div><strong>${l.ton[1]} т</strong>подъём 2 %</div><div><strong>${l.ton[2]} т</strong>2 % в дождь</div></div>
      <div>${verdict(l)}</div><ul>${LOCO_TIPS[l.id].map(x => `<li>${x}</li>`).join('')}<li>${brakeTip(l)}</li></ul>${l.id === 'DM1U' ? `<div id="gDM1U">${gearHTML('DM1U')}</div>` : ''}
      ${w.length ? `<div class="where">Искать: ${w.map(([y, p]) => `<span class="${p < .5 ? 'maybe' : ''}" title="${p > .99 ? 'всегда' : p >= .5 ? 'часто' : 'иногда'}">${plate(y)}</span>`).join('')} <span>(бледные реже)</span></div>` : ''}</article>`;
    }).join('')}</div>`;
}
$('#locos').addEventListener('click', e => { const m = e.target.dataset.mode; if (m) { gmode = m; renderLocos(); } });
$('#locos').addEventListener('input', e => {
  const id = e.target.dataset.g; if (!id) return; gspd[id] = +e.target.value;
  const box = $('#g' + id), tmp = document.createElement('div'); tmp.innerHTML = gearHTML(id);
  for (const s of ['.ladder', '.now']) box.querySelector(s).replaceWith(tmp.querySelector(s));      // сам ползунок не трогаем
});

/* ---------- общее ---------- */
function tab(n) {
  S.tab = n; save();
  for (const x of ['route', 'book', 'loco']) $('#tab-' + x).hidden = x !== n;
  $$('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === n));
  if (n === 'book') showYard(S.yard, ySel);
  if (n === 'loco') renderLocos();
}
$('nav').addEventListener('click', e => e.target.dataset.tab && tab(e.target.dataset.tab));
const refresh = () => { if (S.tab === 'loco') renderLocos(); if (S.tab === 'book') pickTrack(ySel); };
for (const k of ['mass', 'len']) { $('#' + k).value = S[k]; $('#' + k).addEventListener('input', e => { S[k] = Math.max(0, +e.target.value || 0); compute(); refresh(); }); }
for (const k of ['wet', 'norev', 'easy']) { $('#' + k).checked = S[k]; $('#' + k).addEventListener('change', e => { S[k] = e.target.checked; compute(k !== 'wet'); refresh(); }); }
$$('.pick').forEach(b => b.addEventListener('click', () => { picking = picking === b.dataset.pick ? null : b.dataset.pick; compute(); }));
$('#swap').onclick = () => { [S.A, S.B] = [S.B, S.A]; S.cur = 0; compute(true); };
$('#clear').onclick = () => { S.A = S.B = null; S.cur = 0; picking = 'A'; compute(); fitAll(); };
$('#zin').onclick = () => main.zoom(1.6); $('#zout').onclick = () => main.zoom(1 / 1.6); $('#zfit').onclick = () => route ? fitRoute() : fitAll();
$('#prev').onclick = () => go(S.cur - 1); $('#nextb').onclick = () => go(S.cur + 1);
$('#steps').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) go(+li.dataset.i); });
addEventListener('keydown', e => {
  if (/INPUT|BUTTON/.test(e.target.tagName) || S.tab !== 'route') return;
  if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); go(S.cur + 1); }
  if (e.key === 'ArrowLeft') go(S.cur - 1);
});
picking = !S.A ? 'A' : !S.B ? 'B' : null; compute(); tab(S.tab);
