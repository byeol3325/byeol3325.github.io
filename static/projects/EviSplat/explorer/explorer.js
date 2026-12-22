// Query -> Evidence explorer. All numbers are precomputed from the released LERF-OVS checkpoints.
(function () {
  const root = document.getElementById('evx');
  if (!root) return;
  const LEVELS = ['Fine', 'Medium', 'Coarse'];
  const SCENES = [['figurines', 'figurines'], ['teatime', 'teatime'], ['ramen', 'ramen'], ['waldo_kitchen', 'waldo kitchen']];
  const cache = {};
  const st = { scene: 'figurines', level: 2, q: 'rubber duck with hat', inst: null, pinned: false };

  const $ = (s) => root.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  async function load(scene) {
    if (!cache[scene]) {
      const d = await (await fetch(`./explorer/${scene}/data.json`)).json();
      d.byId = Object.fromEntries(d.instances.map((x) => [x.id, x]));
      // instances that are the top match for two or more queries at the same granularity
      d.shared = [];
      for (let l = 0; l < 3; l++) {
        const groups = {};
        d.queries.forEach((q) => { const id = d.top[q]['L' + l]; (groups[id] = groups[id] || []).push(q); });
        Object.entries(groups).forEach(([id, qs]) => { if (qs.length > 1) d.shared.push({ id, level: l, queries: qs }); });
      }
      d.shared.sort((a, b) => b.queries.length - a.queries.length || b.level - a.level);
      cache[scene] = d;
    }
    return cache[scene];
  }

  function chips(container, items, active, onClick) {
    container.innerHTML = '';
    items.forEach(([key, label]) => {
      const b = el('button', 'evx-chip' + (key === active ? ' is-active' : ''), label);
      b.onclick = () => onClick(key);
      container.appendChild(b);
    });
  }

  function bar(container, label, value, cls) {
    const row = el('div', 'evx-bar ' + cls);
    row.appendChild(el('span', 'evx-bar-label', label));
    const track = el('span', 'evx-bar-track');
    const fill = el('span', 'evx-bar-fill');
    fill.style.width = (100 * value).toFixed(1) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(el('span', 'evx-bar-val', value.toFixed(3)));
    container.appendChild(row);
  }

  function renderGallery(d, inst, qi) {
    const g = $('#evx-gallery');
    const before = new Map();
    g.querySelectorAll('.evx-tile').forEach((t) => before.set(t.dataset.f, t.getBoundingClientRect()));
    const existing = new Map([...g.querySelectorAll('.evx-tile')].map((t) => [t.dataset.f, t]));
    const sameSet = existing.size === inst.obs.length && inst.obs.every((o) => existing.has(o.f));
    if (!sameSet) { g.innerHTML = ''; existing.clear(); before.clear(); }
    const sorted = [...inst.obs].sort((a, b) => b.r[qi] - a.r[qi]);
    sorted.forEach((o) => {
      let t = existing.get(o.f);
      if (!t) {
        t = el('div', 'evx-tile');
        t.dataset.f = o.f;
        const img = el('img');
        img.loading = 'lazy';
        img.src = `./explorer/${d.scene}/crops/${o.f}`;
        img.alt = `Observation from ${o.v}`;
        img.title = o.v;
        t.appendChild(img);
        t.appendChild(el('span', 'evx-score'));
      }
      t.querySelector('.evx-score').textContent = o.r[qi].toFixed(2);
      t.classList.toggle('is-used', o.r[qi] >= inst.thr[qi]);
      g.appendChild(t);
    });
    // FLIP: animate tiles from their previous position to the new one
    g.querySelectorAll('.evx-tile').forEach((t) => {
      const a = before.get(t.dataset.f);
      if (!a) return;
      const b = t.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) return;
      t.style.transition = 'none';
      t.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => { t.style.transition = ''; t.style.transform = ''; });
    });
  }

  async function update() {
    const d = await load(st.scene);
    if (!d.queries.includes(st.q)) st.q = d.queries[0];
    const qi = d.queries.indexOf(st.q);
    if (!st.pinned || !st.inst || !d.byId[st.inst] || d.byId[st.inst].level !== st.level) st.inst = d.top[st.q]['L' + st.level];
    const inst = d.byId[st.inst];

    chips($('#evx-scenes'), SCENES, st.scene, (s) => { st.scene = s; st.pinned = false; update(); });
    chips($('#evx-levels'), LEVELS.map((n, i) => [i, n]), st.level, (l) => { st.level = l; st.pinned = false; update(); });
    chips($('#evx-queries'), d.queries.map((q) => [q, q]), st.q, (q) => { st.q = q; update(); });

    const ex = $('#evx-examples');
    ex.innerHTML = '';
    d.shared.slice(0, 4).forEach((s) => {
      const b = el('button', 'evx-chip evx-example' + (st.pinned && st.inst === s.id ? ' is-active' : ''),
        `${LEVELS[s.level]} instance: ${s.queries.map((q) => '“' + q + '”').join(' / ')}`);
      b.onclick = () => { st.level = s.level; st.inst = s.id; st.pinned = true; st.q = s.queries[0]; update(); };
      ex.appendChild(b);
    });
    $('#evx-examples-wrap').style.display = d.shared.length ? '' : 'none';

    const isTop = d.top[st.q]['L' + st.level] === inst.id;
    $('#evx-inst').textContent = `${LEVELS[inst.level]} instance #${inst.id.split('-')[1]}`;
    $('#evx-inst-note').textContent = (isTop ? `highest-scoring instance for “${st.q}”` : `pinned (not the top instance for “${st.q}”)`) +
      ` · ${inst.n} observations` + (inst.obs.length < inst.n ? `, ${inst.obs.length} shown` : '');
    const pin = $('#evx-pin');
    pin.textContent = st.pinned ? 'Unpin instance' : 'Pin this instance';
    pin.classList.toggle('is-active', st.pinned);

    const bars = $('#evx-bars');
    bars.innerHTML = '';
    bar(bars, 'Query-guided (EviSplat): mean of the top 50% of observations', inst.evi[qi], 'is-ours');
    bar(bars, 'Consolidated before the query: averaged observation feature', inst.avg[qi], 'is-avg');
    renderGallery(d, inst, qi);
  }

  root.querySelector('#evx-pin').onclick = () => { st.pinned = !st.pinned; update(); };
  update();
})();
