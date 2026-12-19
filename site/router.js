/* Граф путей и поиск маршрута. Работает и в браузере, и в node (для тестов).
   Состояние: track*2 + (0 = едем от начала к концу, 1 = наоборот); R-слой = «только что сменили направление». */
(function (root) {
  const REVERSE_COST = 3000, YARD_COST = 300, TURNTABLE_COST = 400, MARGIN = 20;

  function create(DV) {
    const T = DV.tracks, N = T.length, S = N * 2;
    const key = (t, first) => t * 2 + (first ? 1 : 0);
    const atJ = new Map(), atTT = new Map();
    DV.junctions.forEach((j, ji) => {
      atJ.set(key(...j.i), { ji, k: -1 });
      j.o.forEach((r, k) => atJ.set(key(...r), { ji, k }));
    });
    DV.turntables.forEach((tt, i) => tt.e.forEach(e => atTT.set(key(...e), i)));
    const enter = ([t, first]) => t * 2 + (first ? 0 : 1);

    // куда можно выехать из состояния
    const next = Array.from({ length: S }, (_, s) => {
      const t = s >> 1, first = s & 1, out = [];           // dir 1 -> выезжаем через начало (first)
      const j = atJ.get(key(t, first));
      if (j) {
        const J = DV.junctions[j.ji];
        if (j.k < 0) J.o.forEach((r, k) => out.push({ s: enter(r), j: j.ji, k }));
        else out.push({ s: enter(J.i), j: j.ji, k: j.k, trail: true });
      } else {
        const l = first ? T[t].a : T[t].b;
        if (l) out.push({ s: enter(l) });
        const tt = atTT.get(key(t, first));
        if (tt !== undefined) DV.turntables[tt].e.forEach(e => { if (e[0] !== t) out.push({ s: enter(e), tt }); });
      }
      return out;
    });
    // набор высоты по направлениям
    const climb = new Float32Array(S);
    T.forEach((t, i) => { for (let k = 1; k < t.p.length; k++) { const d = t.p[k][1] - t.p[k - 1][1]; if (d > 0) climb[i * 2] += d; else climb[i * 2 + 1] -= d; } });

    function roomAhead(s, need, depth = 0) {
      const l = T[s >> 1].l;
      if (l >= need) return true;
      if (depth > 25) return false;
      return next[s].some(e => e.tt === undefined && roomAhead(e.s, need - l, depth + 1));
    }

    /* from/to: [{t, o}] — варианты (путь, отступ от начала в метрах) */
    function route(from, to, opt = {}) {
      const L = opt.trainLen || 0, pen = (opt.easy ? 60 : 0);
      const goal = new Map(to.map(g => [g.t, g]));
      const free = new Set([...from.map(f => f.t), ...goal.keys()]);
      const dist = new Float64Array(S * 2).fill(Infinity), prev = new Array(S * 2).fill(null);
      const heap = []; let best = Infinity, bestEnd = null;
      const push = (d, s) => { heap.push([d, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const r = heap[0], x = heap.pop(); if (heap.length) { heap[0] = x; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return r; };
      const relax = (d, s, p) => { if (d < dist[s]) { dist[s] = d; prev[s] = p; push(d, s); } };
      const startLeft = new Map();

      for (const f of from) {
        const g = goal.get(f.t);
        if (g && Math.abs(g.o - f.o) >= 0) { const d = Math.abs(g.o - f.o); if (d < best) { best = d; bestEnd = { same: true, f, g }; } }
        for (const dir of [0, 1]) {
          const s = f.t * 2 + dir, left = dir ? f.o : T[f.t].l - f.o;
          startLeft.set(s, { left, f });
          for (const e of next[s]) go(e, left + climb[s] * pen * left / T[f.t].l, s, true);
        }
      }
      function go(e, d, from, start) {
        if (e.tt !== undefined && L > 35) return;
        if (e.tt !== undefined) d += TURNTABLE_COST;
        const t = e.s >> 1, g = goal.get(t);
        if (g) { const dd = d + (e.s & 1 ? T[t].l - g.o : g.o); if (dd < best) { best = dd; bestEnd = { s: e.s, g, p: { from, e, start } }; } }
        relax(d, e.s, { from, e, start });
      }
      while (heap.length) {
        const [d, s] = pop();
        if (d > dist[s] || d >= best) continue;
        const rev = s >= S, b = rev ? s - S : s, t = b >> 1;
        let c = 0;
        if (!rev) { c = T[t].l + climb[b] * pen; if (T[t].u && !free.has(t)) c += T[t].l + YARD_COST; }
        for (const e of next[b]) go(e, d + c, s, false);
        if (!rev && !opt.noReverse && roomAhead(b, L + MARGIN)) relax(d + REVERSE_COST + L + MARGIN, (b ^ 1) + S, { from: s, rev: true });
      }
      if (!bestEnd) return null;
      if (bestEnd.same) return build([{ t: bestEnd.f.t, dir: bestEnd.g.o >= bestEnd.f.o ? 0 : 1, a: bestEnd.f.o, b: bestEnd.g.o }], L);
      const items = []; let cur = { s: bestEnd.s, p: bestEnd.p }, last = true;
      for (;;) {
        const b = cur.s >= S ? cur.s - S : cur.s, t = b >> 1, dir = b & 1, p = cur.p;
        const it = { t, dir, a: dir ? T[t].l : 0, b: dir ? 0 : T[t].l, via: p.e };
        if (last) it.b = bestEnd.g.o;
        if (cur.s >= S) it.rev = true;
        items.push(it); last = false;
        if (p.start) { const q = startLeft.get(p.from); items.push({ t: p.from >> 1, dir: p.from & 1, a: q.f.o, b: p.from & 1 ? 0 : T[p.from >> 1].l }); break; }
        cur = { s: p.from, p: prev[p.from] };
      }
      return build(items.reverse(), L);
    }

    // кусок пути от a до b (метры от начала)
    function slice(t, a, b) {
      const P = T[t].p, out = [], rev = a > b, lo = Math.min(a, b), hi = Math.max(a, b); let d = 0;
      let raw = 0; for (let i = 1; i < P.length; i++) raw += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
      const q = T[t].l / (raw || 1);
      for (let i = 1; i < P.length; i++) {
        const A = P[i - 1], B = P[i], s = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) * q || 1e-6, at = x => { const u = (x - d) / s; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]; };
        if (d + s >= lo && d <= hi) { if (!out.length) out.push(at(Math.max(lo, d))); out.push(at(Math.min(hi, d + s))); }
        d += s;
      }
      if (!out.length) out.push(P[rev ? 0 : P.length - 1]);
      return rev ? out.reverse() : out;
    }

    function build(items, L) {
      const line = [], steps = [], stubs = []; let d = 0;
      const used = [];
      const add = pts => { for (const p of pts) { const q = line[line.length - 1]; if (q && !q.cut) d += Math.hypot(p[0] - q.x, p[2] - q.z); if (!q || q.cut || Math.hypot(p[0] - q.x, p[2] - q.z) > 0.05) line.push({ x: p[0], y: p[1], z: p[2], d }); } };
      items.forEach((it, i) => {
        const v = it.via;
        // следующий элемент — разворот на этом же пути: сюда только высовываемся за стрелку
        const peek = items[i + 1] && items[i + 1].rev;
        if (v && !it.rev) {
          if (v.j !== undefined) {
            const J = DV.junctions[v.j];
            steps.push({ type: v.trail ? 'trail' : 'switch', j: v.j, name: J.n, side: v.k === J.left ? 'L' : 'R', k: v.k, d, x: J.p[0], z: J.p[1], it: i });
          } else if (v.tt !== undefined) { const q = DV.turntables[v.tt]; steps.push({ type: 'turntable', name: q.n, d, x: q.p[0], z: q.p[1], it: i }); line.push({ ...line[line.length - 1], cut: true }); }
        }
        if (it.rev) {
          const s = steps[steps.length - 1], q = line[line.length - 1];
          steps.push({ type: 'reverse', after: s && s.name, d, need: L + MARGIN, x: q.x, z: q.z, it: i });
          d += L + MARGIN; line.push({ ...q, d });
          stubs.push(slice(it.t, it.dir ? 0 : T[it.t].l, it.dir ? Math.min(T[it.t].l, L + MARGIN) : Math.max(0, T[it.t].l - L - MARGIN)));
          return;
        }
        used.push(it);
        if (!peek) add(slice(it.t, it.a, it.b));
      });
      const end = line[line.length - 1];
      steps.push({ type: 'arrive', d, x: end.x, z: end.z, t: items[items.length - 1].t });
      return { items, used, line, steps, stubs, len: d, ...grades(line, L) };
    }

    // профиль: сглаживаем на длину состава — состав «чувствует» средний уклон под собой
    function grades(line, L) {
      const len = line[line.length - 1].d, step = 25, prof = []; let i = 0;
      for (let x = 0; x <= len; x += step) {
        while (i < line.length - 2 && line[i + 1].d < x) i++;
        const a = line[i], b = line[i + 1] || a, u = b.d > a.d ? Math.min(1, (x - a.d) / (b.d - a.d)) : 0;
        prof.push({ d: x, y: a.y + (b.y - a.y) * u });
      }
      const w = Math.round(Math.min(400, Math.max(150, L)) / step);
      let up = 0, down = 0, climbSum = 0;
      prof.forEach((p, k) => {
        const a = prof[Math.max(0, k - (w >> 1))], b = prof[Math.min(prof.length - 1, k + (w >> 1))];
        p.g = b.d > a.d ? (b.y - a.y) / Math.max(b.d - a.d, 100) * 100 : 0;
        up = Math.max(up, p.g); down = Math.min(down, p.g);
        if (k) climbSum += Math.max(0, p.y - prof[k - 1].y);
      });
      const hills = []; let h = null;                          // затяжные уклоны круче 1.2 %
      for (const p of prof) {
        const sg = p.g >= 1.2 ? 1 : p.g <= -1.2 ? -1 : 0;
        if (h && h.sg === sg) { h.to = p.d; h.max = Math.max(h.max, Math.abs(p.g)); }
        else { if (h && h.sg && h.to - h.d >= 300) hills.push(h); h = { sg, d: p.d, to: p.d, max: Math.abs(p.g) }; }
      }
      if (h && h.sg && h.to - h.d >= 300) hills.push(h);
      return { prof, up, down: -down, climb: climbSum, hills };
    }
    return { route, slice, next, MARGIN };
  }
  root.DVRouter = { create };
  if (typeof module !== 'undefined') module.exports = root.DVRouter;
})(typeof window !== 'undefined' ? window : globalThis);
