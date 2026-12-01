(() => {
  let state = DP.load();
  const $ = id => document.getElementById(id);
  const { esc, fmt, fmtShort, hrs, TYPES, COLORS } = DP;
  const color = a => `var(--s${(a.color % COLORS) + 1})`;

  if (state.profile.name) $('greeting').textContent = `${state.profile.name.split(' ')[0]}'s upcoming workload`;

  $('icsAll').addEventListener('click', () => {
    const sch = DP.schedule(state);
    const ids = Object.values(sch.plans).filter(p => p.status === 'active').map(p => p.a.id);
    if (!ids.length) { DP.toast('Nothing scheduled to export'); return; }
    DP.download('due-process-schedule.ics', DP.toICS(state, ids), 'text/calendar');
  });

  if (!state.assignments.length) {
    $('dash').innerHTML = `<div class="empty">No assignments yet. <a href="new.html">Add one</a>, or <button class="btn sm" id="sample" type="button">load sample data</button> to see how the dashboard works.</div>`;
    $('sample').addEventListener('click', () => { const s = DP.sampleState(); s.testing = state.testing; DP.save(s); location.reload(); });
    return;
  }

  const sch = DP.schedule(state);
  const t0 = sch.t0;
  const plans = Object.values(sch.plans);
  const active = plans.filter(p => p.status === 'active');

  /* ----- Warnings ----- */
  const warnings = [];
  const overDays = Object.entries(sch.daily).filter(([, v]) => v.total > v.cap + 1e-6).map(([d]) => d).sort();
  if (overDays.length) {
    const names = overDays.slice(0, 4).map(d => fmt(d, { weekday: 'long', month: 'short', day: 'numeric' }));
    warnings.push(['bad', 'Unrealistic days ahead', `${names.join(', ')}${overDays.length > 4 ? ` and ${overDays.length - 4} more` : ''} ${overDays.length === 1 ? 'goes' : 'go'} over your available study time. Start something earlier, add study hours in your profile, or reduce scope.`]);
  }
  plans.filter(p => p.status === 'pastdue').forEach(p => warnings.push(['bad', `${p.a.title} is past due`, `It was due ${fmt(p.a.due)} with ${Math.round(DP.progress(state, p.a) * 100)}% complete. <a href="plan.html?id=${encodeURIComponent(p.a.id)}">Update it</a>.`]));
  active.forEach(p => {
    const m = DP.missedSteps(p.a, t0).length;
    if (m) warnings.push(['warn', `Catch-up: ${p.a.title}`, `${m} milestone${m > 1 ? 's' : ''} behind schedule. The remaining work has been redistributed from today. <a href="plan.html?id=${encodeURIComponent(p.a.id)}">Review the plan</a>.`]);
    else if (p.compressed && !p.shortfall) warnings.push(['warn', `No buffer left for ${p.a.title}`, `You won't be able to finish ${DP.bufferDays(state)} days early.`]);
  });
  const startsToday = active.filter(p => p.start === t0 && !p.a.steps.some(s => s.done));
  if (startsToday.length) warnings.push(['info', 'Start today', `${startsToday.map(p => `<strong>${esc(p.a.title)}</strong>`).join(', ')} should start today to stay on track.`]);

  /* ----- Today / next ----- */
  const todayHTML = DP.dayListHTML(state, sch, t0);
  const todayTotal = sch.daily[t0]?.total || 0;
  let nextHTML = '';
  for (let i = 1; i <= 3; i++) {
    const d = DP.addDays(t0, i), list = DP.dayListHTML(state, sch, d);
    if (list) nextHTML += `<h3 style="margin-top:12px;font-family:var(--sans);font-size:.95rem">${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })} <span class="muted small">· ${hrs(sch.daily[d].total)}</span></h3>${list}`;
  }

  /* ----- Assignment cards ----- */
  const rank = p => p.status === 'pastdue' ? 0 : p.status === 'active' ? 1 : 2;
  const cards = [...plans].sort((x, y) => rank(x) - rank(y) || DP.priority(y).level - DP.priority(x).level || x.a.due.localeCompare(y.a.due))
    .map(p => {
      const a = p.a, pr = DP.priority(p), prog = Math.round(DP.progress(state, a) * 100), cls = DP.classOf(state, a.classId);
      return `<article class="card acard" style="--c:${color(a)}">
        <div class="card-head" style="margin-bottom:0"><h3>${esc(a.title)}</h3><span class="badge p${pr.level}">${pr.label}</span></div>
        <div class="cls">${cls ? esc(cls.name) : esc(TYPES[a.type].label)} · Due ${fmtShort(a.due)}</div>
        <dl class="kv">
          <dt>Recommended start</dt><dd>${p.status === 'active' ? (p.start <= t0 ? 'Today' : fmtShort(p.start)) : '—'}</dd>
          <dt>Estimated workload</dt><dd>${hrs(p.est)}</dd>
          <dt>Remaining</dt><dd>${hrs(p.remaining)}</dd>
          <dt>Finish by</dt><dd>${p.status === 'active' ? fmtShort(p.finish) : '—'}</dd>
        </dl>
        <div class="progress-label"><span>${prog}% complete</span></div>
        <div class="progress" role="progressbar" aria-valuenow="${prog}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(a.title)} progress"><span style="width:${prog}%;background:${color(a)}"></span></div>
        <div class="btn-row" style="margin-top:14px"><a class="btn sm" href="plan.html?id=${encodeURIComponent(a.id)}">Open plan</a></div>
      </article>`;
    }).join('');

  /* ----- Estimation tracker ----- */
  const rows = [];
  let totE = 0, totA = 0;
  state.assignments.forEach(a => {
    let e = 0, ac = 0, n = 0;
    DP.stepsWithHours(state, a).forEach(s => { if (s.done && s.actual > 0) { e += s.hours * 60; ac += +s.actual; n++; } });
    if (n) { rows.push([a, n, e, ac]); totE += e; totA += ac; }
  });
  const ratio = totE ? totA / totE : 0;
  const suggested = ratio ? Math.min(1.6, Math.max(.6, Math.round((+state.profile.pace || 1) * ratio * 20) / 20)) : 0;
  const tracker = rows.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Assignment</th><th class="num">Logged</th><th class="num">Estimated</th><th class="num">Actual</th><th class="num">Difference</th></tr></thead>
      <tbody>${rows.map(([a, n, e, ac]) => `<tr><td>${esc(a.title)}</td><td class="num">${n}</td><td class="num">${Math.round(e)} min</td><td class="num">${Math.round(ac)} min</td>
        <td class="num">${ac >= e ? '+' : ''}${Math.round((ac / e - 1) * 100)}%</td></tr>`).join('')}</tbody>
    </table></div>
    <p style="margin-top:12px">Overall, your work takes <strong>${Math.round(ratio * 100)}%</strong> of the estimated time.
      ${Math.abs(suggested - (+state.profile.pace || 1)) >= .05 ? ` A pace setting of <strong>×${suggested}</strong> would make future plans more accurate.
      <button class="btn sm" id="applyPace" type="button">Use ×${suggested} as my pace</button>` : ' Your pace setting looks accurate.'}</p>`
    : `<p class="muted">When you check off a milestone, enter how many minutes it actually took. Due Process compares that to its estimate and suggests a pace setting so future plans fit you better.</p>`;

  $('dash').innerHTML = `
    ${warnings.map(([k, t, b]) => `<div class="notice ${k}"><strong>${esc(t)}</strong>${b}</div>`).join('')}
    ${!warnings.length && active.length ? `<div class="notice good"><strong>Your workload is realistic.</strong>Every day fits within your available study time.</div>` : ''}
    <div class="grid two" style="margin-top:16px">
      <section class="card accent">
        <div class="card-head"><h2>Today's to-do</h2><span class="muted">${fmt(t0, { weekday: 'long', month: 'long', day: 'numeric' })}${todayTotal ? ` · ${hrs(todayTotal)}` : ''}</span></div>
        ${todayHTML || `<p class="muted">Nothing scheduled today. ${active.length ? 'You’re on track.' : ''}</p>`}
      </section>
      <section class="card">
        <h2>Coming up</h2>
        ${nextHTML || '<p class="muted">Nothing scheduled in the next three days.</p>'}
      </section>
    </div>
    <section class="card" style="margin-top:16px">
      <div class="card-head"><h2>Projected daily workload</h2><span class="muted small">Hours per day, stacked by assignment</span></div>
      <div id="chart" class="chart"></div>
    </section>
    <h2 style="margin-top:28px">Assignments</h2>
    <div class="grid three">${cards}</div>
    <section class="card" style="margin-top:16px">
      <h2>Time estimation tracker</h2>
      ${tracker}
    </section>`;

  $('applyPace')?.addEventListener('click', () => {
    state.profile.pace = suggested; DP.save(state); DP.toast(`Pace set to ×${suggested}`); setTimeout(() => location.reload(), 600);
  });

  /* ----- Chart ----- */
  drawChart();
  function drawChart() {
    const el = $('chart');
    const last = active.reduce((m, p) => p.finish > m ? p.finish : m, t0);
    const nDays = Math.min(28, Math.max(14, DP.diffDays(t0, last) + 1));
    const days = Array.from({ length: nDays }, (_, i) => DP.addDays(t0, i));
    const series = active.slice().sort((x, y) => x.a.color - y.a.color);
    if (!series.length) { el.innerHTML = '<p class="muted">No upcoming work to chart.</p>'; return; }
    const caps = days.map(d => sch.cap(d));
    const totals = days.map(d => sch.daily[d]?.total || 0);
    const maxV = Math.max(1, ...totals, ...caps, +state.profile.studyHours || 0);
    const yMax = Math.ceil(maxV);
    const W = 760, H = 260, L = 34, R = 8, T = 16, B = 34;
    const pw = W - L - R, ph = H - T - B, slot = pw / nDays, bw = Math.min(26, slot * .62);
    const y = v => T + ph - v / yMax * ph;
    const step = yMax <= 6 ? 1 : yMax <= 12 ? 2 : 4;

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected study hours per day for the next ${nDays} days">`;
    for (let v = 0; v <= yMax; v += step) svg += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-text" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}h</text>`;
    days.forEach((d, i) => {
      const cx = L + slot * i + slot / 2;
      let acc = 0;
      const segs = series.filter(p => p.alloc[d] > 0);
      segs.forEach((p, k) => {
        const v = p.alloc[d];
        const y1 = y(acc + v), y0 = y(acc);
        const h = Math.max(1, y0 - y1);
        const top = k === segs.length - 1;
        // Rounded top only on the top segment; anchored flat at the baseline.
        svg += top
          ? `<path class="seg" fill="${color(p.a)}" d="M${cx - bw / 2},${y0} V${y1 + Math.min(4, h)} Q${cx - bw / 2},${y1} ${cx - bw / 2 + Math.min(4, h)},${y1} H${cx + bw / 2 - Math.min(4, h)} Q${cx + bw / 2},${y1} ${cx + bw / 2},${y1 + Math.min(4, h)} V${y0} Z"/>`
          : `<rect class="seg" fill="${color(p.a)}" x="${cx - bw / 2}" y="${y1}" width="${bw}" height="${h}"/>`;
        acc += v;
      });
      // per-day available-hours marker
      svg += `<line class="limit" x1="${cx - slot / 2 + 2}" x2="${cx + slot / 2 - 2}" y1="${y(caps[i])}" y2="${y(caps[i])}"/>`;
      if (totals[i] > caps[i] + 1e-6) svg += `<text class="over-text" x="${cx}" y="${y(totals[i]) - 5}" text-anchor="middle">!</text>`;
      const dt = DP.parse(d);
      if (nDays <= 14 || i % 2 === 0) svg += `<text class="axis-text" x="${cx}" y="${H - B + 15}" text-anchor="middle"${d === t0 ? ' font-weight="700"' : ''}>${DP.DAYS[dt.getDay()].slice(0, 2)}</text>`;
      if (nDays <= 14 || i % 2 === 0) svg += `<text class="axis-text" x="${cx}" y="${H - B + 28}" text-anchor="middle">${dt.getMonth() + 1}/${dt.getDate()}</text>`;
      svg += `<rect class="hit" tabindex="0" data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${ph}" aria-label="${fmt(d)}: ${hrs(totals[i])} of ${hrs(caps[i])} available"/>`;
    });
    svg += `</svg>`;

    const legend = `<div class="chart-legend">${series.map(p => `<span style="--c:${color(p.a)}"><span class="swatch"></span>${esc(p.a.title)}</span>`).join('')}<span class="limit-key">Your available hours</span><span><strong style="color:var(--bad)">!</strong> over limit</span></div>`;
    const table = `<details><summary>Show as table</summary><div class="table-wrap"><table>
      <thead><tr><th>Date</th>${series.map(p => `<th class="num">${esc(p.a.title)}</th>`).join('')}<th class="num">Total</th><th class="num">Available</th></tr></thead>
      <tbody>${days.map((d, i) => `<tr class="${d === t0 ? 'today' : ''}"><td>${fmt(d)}</td>${series.map(p => `<td class="num">${p.alloc[d] ? hrs(p.alloc[d]) : '–'}</td>`).join('')}
        <td class="num"><strong>${hrs(totals[i])}</strong></td><td class="num">${hrs(caps[i])}</td></tr>`).join('')}</tbody></table></div></details>`;

    el.innerHTML = legend + svg + `<div class="tooltip" id="tip"></div>` + table;
    const tip = $('tip');
    const show = e => {
      const i = +e.target.dataset.i, d = days[i];
      const rowsT = series.filter(p => p.alloc[d] > 0).map(p => `<div class="r"><span><span class="swatch" style="--c:${color(p.a)}"></span>${esc(p.a.title)}</span><span>${hrs(p.alloc[d])}</span></div>`).join('');
      tip.innerHTML = `<div class="t">${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })}</div>${rowsT || '<div class="muted">No work scheduled</div>'}
        <div class="r" style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px"><strong>Total</strong><strong>${hrs(totals[i])} / ${hrs(caps[i])}</strong></div>`;
      const box = el.getBoundingClientRect(), r = e.target.getBoundingClientRect();
      tip.classList.add('show');
      let left = r.left - box.left + r.width / 2 - tip.offsetWidth / 2;
      left = Math.max(0, Math.min(box.width - tip.offsetWidth, left));
      tip.style.left = left + 'px';
      tip.style.top = (r.top - box.top + 10) + 'px';
    };
    const hide = () => tip.classList.remove('show');
    el.querySelectorAll('.hit').forEach(h => {
      h.addEventListener('mouseenter', show); h.addEventListener('focus', show);
      h.addEventListener('mouseleave', hide); h.addEventListener('blur', hide);
    });
  }
})();
