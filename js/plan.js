(() => {
  let state = DP.load();
  const $ = id => document.getElementById(id);
  const { esc, fmt, hrs, mins, TYPES } = DP;
  const params = new URLSearchParams(location.search);

  if (!state.assignments.length) {
    $('pick').closest('.field').hidden = true;
    $('plan').innerHTML = `<div class="empty">No assignments yet. <a href="new.html">Plan your first assignment</a>, or load sample data from the <a href="index.html">home page</a>.</div>`;
    return;
  }

  const sorted = () => [...state.assignments].sort((a, b) => a.due.localeCompare(b.due));
  let id = params.get('id');
  if (!state.assignments.some(a => a.id === id)) {
    const t0 = DP.today();
    id = (sorted().find(a => a.due >= t0 && DP.progress(state, a) < 1) || sorted()[0]).id;
  }

  function renderPicker() {
    $('pick').innerHTML = sorted().map(a => `<option value="${esc(a.id)}" ${a.id === id ? 'selected' : ''}>${esc(a.title)} (due ${DP.fmtShort(a.due)})</option>`).join('');
  }
  $('pick').addEventListener('change', () => {
    id = $('pick').value;
    history.replaceState(null, '', '?id=' + encodeURIComponent(id));
    render();
  });

  function planText(p) {
    const a = p.a, cls = DP.classOf(state, a.classId);
    const lines = [`ACTION PLAN: ${a.title}`, `${TYPES[a.type].label}${cls ? ' · ' + cls.name : ''} · ${a.size} ${TYPES[a.type].unit} · ${a.weight}% of grade`, ''];
    if (p.status === 'active') lines.push(`Start: ${fmt(p.start)}   Finish by: ${fmt(p.finish)}   Due: ${fmt(a.due)}`, `Estimated work: ${hrs(p.est)} (${hrs(p.remaining)} remaining)`, '');
    p.steps.forEach(s => lines.push(`[${s.done ? 'x' : ' '}] ${s.name}: ${Math.round(s.hours * 60)} min${s.done ? ' (done)' : p.stepDates[s.i] ? ', by ' + fmt(p.stepDates[s.i]) : ''}`));
    if (p.status === 'active') {
      lines.push('', 'DAY BY DAY');
      Object.keys(p.alloc).sort().forEach(d => lines.push(`${fmt(d)}: ${hrs(p.alloc[d])}, ${(p.dayTasks[d] || []).map(t => p.steps[t.i].name).join('; ')}`));
    }
    return lines.join('\n');
  }

  function render() {
    renderPicker();
    const sch = DP.schedule(state);
    const p = sch.plans[id];
    const a = p.a, t0 = sch.t0;
    const cls = DP.classOf(state, a.classId);
    const pr = DP.priority(p);
    const prog = DP.progress(state, a);
    const missed = DP.missedSteps(a, t0);

    let notices = '';
    if (p.status === 'pastdue') notices += `<div class="notice bad"><strong>This assignment is past due.</strong>Mark the remaining milestones done, change the due date, or delete it.</div>`;
    if (p.status === 'done') notices += `<div class="notice good"><strong>Complete.</strong>Every milestone is checked off.</div>`;
    if (missed.length && p.status === 'active') notices += `<div class="notice warn"><strong>Catch-up mode: ${missed.length} milestone${missed.length > 1 ? 's' : ''} behind.</strong>
      The remaining ${hrs(p.remaining)} has been redistributed starting today. <button class="btn sm ghost" id="acceptBtn" type="button" style="margin-top:6px">Accept new dates as my plan</button></div>`;
    if (p.shortfall > 0) notices += `<div class="notice bad"><strong>Over your daily limit.</strong>About ${hrs(p.shortfall)} doesn't fit within your study hours before the deadline, so some days below go over your limit.</div>`;
    else if (p.compressed) notices += `<div class="notice warn"><strong>Buffer squeezed.</strong>There isn't room to finish ${DP.bufferDays(state)} days early, so this plan uses the days right up to the deadline.</div>`;

    const hero = p.status === 'active' ? `
      <div class="result-hero">
        <div class="label">${p.start <= t0 ? 'Work on this today' : 'Recommended start date'}</div>
        <div class="big">${p.start <= t0 ? 'Today' : fmt(p.start)}</div>
        <div class="sub"><span class="badge">Priority: ${pr.label}</span></div>
        <div class="stats">
          <div class="stat"><div class="k">Estimated work</div><div class="v">${hrs(p.est)}</div></div>
          <div class="stat"><div class="k">Remaining</div><div class="v">${hrs(p.remaining)}</div></div>
          <div class="stat"><div class="k">Working days</div><div class="v">${Object.keys(p.alloc).length}</div></div>
          <div class="stat"><div class="k">Target completion</div><div class="v">${fmt(p.finish)}</div></div>
          <div class="stat"><div class="k">Actual deadline</div><div class="v">${fmt(a.due)}</div></div>
        </div>
      </div>` : '';

    const steps = p.steps.map(s => {
      const date = p.stepDates[s.i];
      const isMissed = !s.done && s.baseline && s.baseline < t0;
      const moved = !s.done && s.baseline && date && s.baseline !== date;
      return `<li class="${s.done ? 'done' : ''} ${isMissed ? 'missed' : ''}">
        <input type="checkbox" data-step="${s.i}" id="s${s.i}" ${s.done ? 'checked' : ''}>
        <div><label for="s${s.i}" class="name" style="margin:0;font-size:1rem">${esc(s.name)}</label>
          <div class="meta">${mins(s.hours)} estimated</div>
          ${s.done ? `<div class="actual"><label for="act${s.i}" style="margin:0;font-weight:500">Actual time</label>
            <input type="number" min="0" step="5" id="act${s.i}" data-actual="${s.i}" value="${s.actual ?? ''}" placeholder="min"> min</div>` : ''}
        </div>
        <div class="when">${s.done ? 'Done' : p.status === 'active' ? fmt(date) : '—'}
          ${moved ? `<span class="muted">was ${DP.fmtShort(s.baseline)}</span>` : ''}</div>
      </li>`;
    }).join('');

    const days = Object.keys(p.alloc).sort();
    const table = p.status === 'active' ? `
      <section class="card">
        <h2>Day by day</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>What to do</th><th class="num">Time</th></tr></thead>
          <tbody>${days.map(d => {
            const over = sch.daily[d] && sch.daily[d].total > sch.daily[d].cap + 1e-6;
            return `<tr class="${d === t0 ? 'today' : ''}"><td style="white-space:nowrap"><strong>${fmt(d)}</strong>${d === t0 ? '<div class="small muted">Today</div>' : ''}</td>
              <td>${(p.dayTasks[d] || []).map(t => `${esc(p.steps[t.i].name)} <span class="muted small">(${mins(t.hours)})</span>`).join('<br>')}
                <div class="small muted">${DP.sessionsText(state, p.alloc[d])}${over ? ' · <span style="color:var(--bad);font-weight:600">over daily limit</span>' : ''}</div></td>
              <td class="num"><strong>${hrs(p.alloc[d])}</strong></td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>` : '';

    $('plan').innerHTML = `
      ${notices}
      <div class="split">
        <div class="stack">
          <section class="card accent">
            <div class="eyebrow">Your personalized action plan</div>
            <h2 style="margin-bottom:4px">${esc(a.title)}</h2>
            <p class="muted">${esc(TYPES[a.type].label)}${cls ? ' · ' + esc(cls.name) : ''} · ${a.size} ${esc(TYPES[a.type].unit)} · ${a.weight}% of grade · ${a.difficulty}${a.research ? ' · research' : ''}</p>
            <div class="progress-label"><span>Assignment progress</span><strong>${Math.round(prog * 100)}%</strong></div>
            <div class="progress" role="progressbar" aria-valuenow="${Math.round(prog * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="Assignment progress"><span style="width:${prog * 100}%"></span></div>
            <ol class="milestones" style="margin-top:12px">${steps}</ol>
            <div class="stats">
              <div class="stat"><div class="k">Target completion</div><div class="v">${p.status === 'active' ? fmt(p.finish) : '—'}</div></div>
              <div class="stat"><div class="k">Actual deadline</div><div class="v">${fmt(a.due)}</div></div>
            </div>
            ${a.notes ? `<h3 style="margin-top:16px">Notes</h3><p style="white-space:pre-wrap">${esc(a.notes)}</p>` : ''}
            <div class="btn-row" style="margin-top:16px">
              <button class="btn" id="copyBtn" type="button">Copy action plan</button>
              <button class="btn ghost" id="icsBtn" type="button" ${p.status !== 'active' ? 'disabled' : ''}>Add to calendar (.ics)</button>
              <button class="btn quiet" id="printBtn" type="button">Print</button>
              <a class="btn quiet" href="new.html?edit=${encodeURIComponent(a.id)}">Edit</a>
              <button class="btn danger" id="delBtn" type="button">Delete</button>
            </div>
          </section>
        </div>
        <div class="stack">${hero}${table}</div>
      </div>`;

    // Events
    $('plan').querySelectorAll('[data-step]').forEach(cb => cb.addEventListener('change', () => {
      const s = a.steps[+cb.dataset.step];
      s.done = cb.checked;
      DP.save(state);
      render();
      if (cb.checked) {
        const inp = document.getElementById('act' + cb.dataset.step);
        inp?.focus();
        DP.toast(DP.progress(state, a) >= 1 ? 'Assignment complete. Nice work!' : 'Milestone done. Log how long it actually took if you can.');
      } else {
        document.getElementById('s' + cb.dataset.step)?.focus();
      }
    }));
    $('plan').querySelectorAll('[data-actual]').forEach(inp => inp.addEventListener('change', () => {
      a.steps[+inp.dataset.actual].actual = inp.value === '' ? null : Math.max(0, +inp.value);
      DP.save(state);
      DP.toast('Actual time saved');
    }));
    $('acceptBtn')?.addEventListener('click', () => { DP.setBaseline(state, a.id); DP.save(state); render(); DP.toast('New milestone dates saved'); });
    $('copyBtn').addEventListener('click', async () => {
      const text = planText(p);
      try { await navigator.clipboard.writeText(text); DP.toast('Action plan copied'); }
      catch { DP.download(`${a.title}.txt`, text); }
    });
    $('icsBtn').addEventListener('click', () => DP.download(`${a.title.replace(/[^\w-]+/g, '_')}.ics`, DP.toICS(state, [a.id]), 'text/calendar'));
    $('printBtn').addEventListener('click', () => window.print());
    $('delBtn').addEventListener('click', () => {
      if (!confirm(`Delete “${a.title}”? This can't be undone.`)) return;
      state.assignments = state.assignments.filter(x => x.id !== a.id);
      DP.save(state);
      location.href = state.assignments.length ? 'plan.html' : 'dashboard.html';
    });
  }

  render();
})();
