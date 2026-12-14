(() => {
  const $ = id => document.getElementById(id);
  const { esc, fmt, hrs, COLORS } = DP;
  const state = DP.load(), sch = DP.schedule(state), t0 = sch.t0;
  const plans = Object.values(sch.plans);
  const color = a => `var(--s${(a.color % COLORS) + 1})`;
  let y = +t0.slice(0, 4), m = +t0.slice(5, 7) - 1, selected = t0;

  $('legend').innerHTML = plans.length
    ? plans.map(p => `<span style="--c:${color(p.a)}"><span class="swatch"></span>${esc(p.a.title)}</span>`).join('') + '<span><strong>Bold</strong> = deliverable or deadline</span>'
    : '';

  function cell(d) {
    let html = '';
    plans.forEach(p => {
      const a = p.a, href = `plan.html?id=${encodeURIComponent(a.id)}`;
      if (p.alloc[d] > 0) html += `<a class="ev" href="${href}" style="--c:${color(a)}" title="${esc(a.title)}: ${hrs(p.alloc[d])}">${esc(a.title)} · ${hrs(p.alloc[d]).replace(' hrs', 'h').replace(' hr', 'h')}</a>`;
      a.steps.forEach(s => { if (s.deliverable && s.by === d && !s.done) html += `<a class="ev deliv" href="${href}" style="--c:${color(a)}" title="Deliverable: ${esc(s.name)}">${esc(s.name)}</a>`; });
      if (a.due === d) html += `<a class="ev due" href="${href}" title="Due: ${esc(a.title)}">Due: ${esc(a.title)}</a>`;
    });
    const day = sch.daily[d];
    if (day) html += `<span class="day-hours"${day.total > day.cap + 1e-6 ? ' style="color:var(--bad);font-weight:700"' : ''}>${hrs(day.total)}</span>`;
    return html;
  }

  function render() {
    $('cal').innerHTML = plans.length ? DP.monthHTML(y, m, cell, t0)
      : `<div class="empty">No assignments yet. <a href="breakdown.html">Break one down with AI</a> or <a href="new.html">add one</a>.</div>`;
    $('cal').querySelectorAll('.day[data-date]').forEach(el => {
      el.tabIndex = 0;
      el.setAttribute('aria-label', fmt(el.dataset.date, { weekday: 'long', month: 'long', day: 'numeric' }));
      if (el.dataset.date === selected) el.style.boxShadow = 'inset 0 0 0 2px var(--focus)';
    });
    renderDay();
  }
  function renderDay() {
    if (!plans.length) { $('dayCard').hidden = true; return; }
    const d = selected, list = DP.dayListHTML(state, sch, d);
    const dues = plans.filter(p => p.a.due === d);
    const delivs = plans.flatMap(p => p.a.steps.filter(s => s.deliverable && s.by === d).map(s => [p.a, s]));
    $('dayCard').innerHTML = `<h2>${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}${d === t0 ? ' · Today' : ''}</h2>
      ${dues.map(p => `<div class="notice bad"><strong>Due: ${esc(p.a.title)}</strong>${Math.round(DP.progress(state, p.a) * 100)}% complete.</div>`).join('')}
      ${delivs.map(([a, s]) => `<div class="notice info"><strong>Deliverable: ${esc(s.name)}</strong>${esc(a.title)}${s.done ? ' (done)' : ''}</div>`).join('')}
      ${list || '<p class="muted">No work scheduled this day.</p>'}`;
  }
  $('cal').addEventListener('click', e => {
    if (e.target.closest('a')) return;
    const day = e.target.closest('.day[data-date]'); if (!day) return;
    selected = day.dataset.date; render(); $('cal').querySelector(`[data-date="${selected}"]`)?.focus();
  });
  $('cal').addEventListener('keydown', e => {
    const day = e.target.closest('.day[data-date]'); if (!day) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = day.dataset.date; render(); $('cal').querySelector(`[data-date="${selected}"]`)?.focus(); return; }
    if (!(e.key in moves)) return;
    e.preventDefault();
    selected = DP.addDays(day.dataset.date, moves[e.key]);
    y = +selected.slice(0, 4); m = +selected.slice(5, 7) - 1;
    render(); $('cal').querySelector(`[data-date="${selected}"]`)?.focus();
  });
  const shift = n => { m += n; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } render(); };
  $('prev').addEventListener('click', () => shift(-1));
  $('next').addEventListener('click', () => shift(1));
  $('todayBtn').addEventListener('click', () => { y = +t0.slice(0, 4); m = +t0.slice(5, 7) - 1; selected = t0; render(); });
  $('icsAll').addEventListener('click', () => {
    const ids = plans.filter(p => p.status === 'active').map(p => p.a.id);
    if (!ids.length) { DP.toast('Nothing scheduled to export'); return; }
    DP.download('due-process-schedule.ics', DP.toICS(state, ids), 'text/calendar');
  });
  render();
})();
