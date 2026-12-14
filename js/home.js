(() => {
  let state = DP.load();

  document.getElementById('loadSample').addEventListener('click', () => {
    if (state.assignments.length || state.profile.classes.length) {
      if (!confirm('Replace your current profile and assignments with sample data?')) return;
    }
    const sample = DP.sampleState();
    sample.testing = state.testing; // keep testing notes
    DP.save(sample);
    location.href = 'dashboard.html';
  });

  ['openCoach', 'openCoach2'].forEach(id => document.getElementById(id)?.addEventListener('click', () => DPAI.openChat()));

  // Today snapshot
  if (state.assignments.length) {
    const sch = DP.schedule(state);
    const html = DP.dayListHTML(state, sch, sch.t0);
    document.getElementById('today-section').hidden = false;
    const next = Object.values(sch.plans).filter(p => p.status === 'active' && p.start > sch.t0)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    document.getElementById('today').innerHTML = html ||
      `<p class="muted">Nothing scheduled for today.${next ? ` Next up: start <strong>${DP.esc(next.a.title)}</strong> on ${DP.fmt(next.start)}.` : ''}</p>`;
  }

  // Testing table
  const METRICS = [
    ['decide', 'Time spent deciding what to work on each day (min)'],
    ['early', 'Assignments started early enough (out of total)'],
    ['accuracy', 'Estimated vs. actual completion time'],
    ['missed', 'Personal milestones missed'],
    ['lastminute', 'Hours of last-minute work (final 24 hrs before deadlines)'],
    ['stress', 'Stress about upcoming deadlines (1 = calm, 10 = panicked)'],
  ];
  const tbody = document.querySelector('#testing tbody');
  tbody.innerHTML = METRICS.map(([k, label]) => `<tr><th scope="row" style="text-transform:none;letter-spacing:0;font-size:.9rem;color:var(--ink)">${label}</th>
    <td><input type="text" data-test="${k}.before" aria-label="${label}, before"></td>
    <td><input type="text" data-test="${k}.after" aria-label="${label}, after"></td></tr>`).join('');
  document.querySelectorAll('[data-test]').forEach(el => {
    el.value = state.testing[el.dataset.test] || '';
    el.addEventListener('input', () => {
      state = DP.load();
      state.testing[el.dataset.test] = el.value;
      DP.save(state);
    });
  });

  // Automatic estimate accuracy from logged times
  let est = 0, act = 0, n = 0;
  state.assignments.forEach(a => DP.stepsWithHours(state, a).forEach(s => {
    if (s.done && s.actual > 0) { est += s.hours * 60; act += +s.actual; n++; }
  }));
  if (n) document.getElementById('estimate-accuracy').textContent =
    `From ${n} milestone${n > 1 ? 's' : ''} you logged: estimated ${Math.round(est)} min, actual ${Math.round(act)} min (${Math.round(act / est * 100)}% of estimate).`;
})();
