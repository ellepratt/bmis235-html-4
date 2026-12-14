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
  let editMode = params.get('edit') === 'steps';
  const current = () => state.assignments.find(a => a.id === id);

  function renderPicker() {
    $('pick').innerHTML = sorted().map(a => `<option value="${esc(a.id)}" ${a.id === id ? 'selected' : ''}>${esc(a.title)} (due ${DP.fmtShort(a.due)})</option>`).join('');
  }
  $('pick').addEventListener('change', () => {
    id = $('pick').value; editMode = false;
    history.replaceState(null, '', '?id=' + encodeURIComponent(id));
    render();
  });

  function planText(p) {
    const a = p.a, cls = DP.classOf(state, a.classId);
    const lines = [`ACTION PLAN: ${a.title}`, `${TYPES[a.type].label}${cls ? ' · ' + cls.name : ''} · ${a.size} ${TYPES[a.type].unit} · ${a.weight}% of grade`];
    if (a.link) lines.push(`Instructions: ${a.link}`);
    lines.push('');
    if (p.status === 'active') lines.push(`Start: ${fmt(p.start)}   Finish by: ${fmt(p.finish)}   Due: ${fmt(a.due)}`, `Estimated work: ${hrs(p.est)} (${hrs(p.remaining)} remaining)`, '');
    p.steps.forEach(s => lines.push(`[${s.done ? 'x' : ' '}] ${s.name}: ${Math.round(s.hours * 60)} min${s.done ? ' (done)' : p.stepDates[s.i] ? ', by ' + fmt(p.stepDates[s.i]) : ''}${s.by ? ` (checkpoint ${fmt(s.by)})` : ''}`));
    if (p.status === 'active') {
      lines.push('', 'DAY BY DAY');
      Object.keys(p.alloc).sort().forEach(d => lines.push(`${fmt(d)}: ${hrs(p.alloc[d])}, ${(p.dayTasks[d] || []).map(t => p.steps[t.i].name).join('; ')}`));
    }
    if (a.notes) lines.push('', 'NOTES', a.notes);
    return lines.join('\n');
  }

  /* ---------- Pieces that refresh while editing ---------- */
  function noticesHTML(p, t0) {
    const a = p.a, missed = DP.missedSteps(a, t0);
    let n = '';
    if (p.status === 'pastdue') n += `<div class="notice bad"><strong>This assignment is past due.</strong>Mark the remaining milestones done, change the due date, or delete it.</div>`;
    if (p.status === 'done') n += `<div class="notice good"><strong>Complete.</strong>Every milestone is checked off.</div>`;
    if (missed.length && p.status === 'active') n += `<div class="notice warn"><strong>Catch-up mode: ${missed.length} milestone${missed.length > 1 ? 's' : ''} behind.</strong>
      The remaining ${hrs(p.remaining)} has been redistributed starting today. <button class="btn sm ghost" data-accept type="button" style="margin-top:6px">Accept new dates as my plan</button></div>`;
    if (p.shortfall > 0) n += `<div class="notice bad"><strong>Over your daily limit.</strong>About ${hrs(p.shortfall)} doesn't fit within your available time${a.dailyCap ? ` (or this assignment's ${hrs(+a.dailyCap)}/day cap)` : ''}, so some days go over your limit.</div>`;
    else if (p.compressed) n += `<div class="notice warn"><strong>Buffer squeezed.</strong>There isn't room to finish ${DP.bufferDays(state)} days early, so this plan uses the days right up to the deadline.</div>`;
    if (p.startClamped) n += `<div class="notice warn"><strong>Late start date.</strong>Your “can't start before” date (${fmt(a.startAfter)}) is after the finish target, so the buffer is ignored.</div>`;
    p.missedCheckpoints.forEach(i => { n += `<div class="notice bad"><strong>Checkpoint passed: ${esc(p.steps[i].name)}</strong>Its finish-by date was ${fmt(p.steps[i].by)}. It's scheduled as soon as possible.</div>`; });
    p.lateSteps.forEach(i => { n += `<div class="notice bad"><strong>Checkpoint at risk: ${esc(p.steps[i].name)}</strong>There isn't enough time to finish it by ${fmt(p.steps[i].by)}.</div>`; });
    return n;
  }

  function sideHTML(p, sch) {
    if (p.status !== 'active') return '';
    const a = p.a, t0 = sch.t0, pr = DP.priority(p);
    const days = Object.keys(p.alloc).sort();
    return `
      <div class="result-hero">
        <div class="label">${p.start <= t0 ? 'Work on this today' : 'Recommended start date'}</div>
        <div class="big">${p.start <= t0 ? 'Today' : fmt(p.start)}</div>
        <div class="sub"><span class="badge">Priority: ${pr.label}</span></div>
        <div class="stats">
          <div class="stat"><div class="k">${p.customized ? 'Planned work' : 'Estimated work'}</div><div class="v">${hrs(p.est)}</div></div>
          <div class="stat"><div class="k">Remaining</div><div class="v">${hrs(p.remaining)}</div></div>
          <div class="stat"><div class="k">Working days</div><div class="v">${days.length}</div></div>
          <div class="stat"><div class="k">Target completion</div><div class="v">${fmt(p.finish)}</div></div>
          <div class="stat"><div class="k">Actual deadline</div><div class="v">${fmt(a.due)}</div></div>
        </div>
      </div>
      <section class="card">
        <h2>Day by day</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>What to do</th><th class="num">Time</th></tr></thead>
          <tbody>${days.map(d => {
            const over = sch.daily[d] && sch.daily[d].total > sch.daily[d].cap + 1e-6;
            return `<tr class="${d === t0 ? 'today' : ''}"><td style="white-space:nowrap"><strong>${fmt(d)}</strong>${d === t0 ? '<div class="small muted">Today</div>' : ''}</td>
              <td>${(p.dayTasks[d] || []).map(t => `${esc(p.steps[t.i].name)} <span class="muted small">(${mins(t.hours)})</span>`).join('<br>')}
                <div class="small muted">${DP.sessionsText(state, p.alloc[d])}${over ? ' · <span style="color:var(--bad);font-weight:600">day over limit (all assignments)</span>' : ''}</div></td>
              <td class="num"><strong>${hrs(p.alloc[d])}</strong></td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>`;
  }

  function progressHTML(a) {
    const prog = Math.round(DP.progress(state, a) * 100);
    return `<div class="progress-label"><span>Assignment progress</span><strong>${prog}%</strong></div>
      <div class="progress" role="progressbar" aria-valuenow="${prog}" aria-valuemin="0" aria-valuemax="100" aria-label="Assignment progress"><span style="width:${prog}%"></span></div>`;
  }

  function milestonesHTML(p, t0) {
    return `<ol class="milestones" style="margin-top:12px">${p.steps.map(s => {
      const date = p.stepDates[s.i];
      const isMissed = !s.done && s.baseline && s.baseline < t0;
      const moved = !s.done && s.baseline && date && s.baseline !== date;
      const late = p.lateSteps.includes(s.i);
      return `<li class="${s.done ? 'done' : ''} ${isMissed || late ? 'missed' : ''}">
        <input type="checkbox" data-step="${s.i}" id="s${s.i}" ${s.done ? 'checked' : ''}>
        <div><label for="s${s.i}" class="name" style="margin:0;font-size:1rem">${esc(s.name)}</label>${s.deliverable ? '<span class="tag-deliv">Deliverable</span>' : ''}
          <div class="meta">${mins(s.hours)} ${s.auto ? 'estimated' : '<span class="tag-own">your time</span>'}${s.by ? ` · checkpoint ${DP.fmtShort(s.by)}` : ''}</div>
          ${s.done ? `<div class="actual"><label for="act${s.i}" style="margin:0;font-weight:500">Actual time</label>
            <input type="number" min="0" step="5" id="act${s.i}" data-actual="${s.i}" value="${s.actual ?? ''}" placeholder="min"> min</div>` : ''}
        </div>
        <div class="when">${s.done ? 'Done' : p.status === 'active' ? fmt(date) : '—'}
          ${moved ? `<span class="muted">was ${DP.fmtShort(s.baseline)}</span>` : ''}</div>
      </li>`;
    }).join('')}</ol>`;
  }

  function detailsHTML(a) {
    const chips = [];
    if (+a.customHours > 0) chips.push(`Your estimate: ${hrs(+a.customHours)}`);
    if (+a.dailyCap > 0) chips.push(`Max ${hrs(+a.dailyCap)}/day`);
    if (a.startAfter) chips.push(`Starts no earlier than ${DP.fmtShort(a.startAfter)}`);
    const safeLink = /^https?:\/\//i.test(a.link || '') ? a.link : '';
    return (chips.length ? `<div class="chips">${chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : '') +
      (safeLink ? `<p><a href="${esc(safeLink)}" target="_blank" rel="noopener noreferrer">Open instructions / rubric ↗</a></p>` : '');
  }

  /** Refresh everything except the step editor (keeps focus while typing). */
  function refresh() {
    const sch = DP.schedule(state), p = sch.plans[id];
    $('p-notices').innerHTML = noticesHTML(p, sch.t0);
    $('p-progress').innerHTML = progressHTML(p.a);
    $('p-side').innerHTML = sideHTML(p, sch);
    $('p-target').textContent = p.status === 'active' ? fmt(p.finish) : '—';
    if (!editMode) $('p-steps').innerHTML = milestonesHTML(p, sch.t0);
  }

  function render() {
    renderPicker();
    const a = current(), cls = DP.classOf(state, a.classId);
    $('plan').innerHTML = `
      <div id="p-notices"></div>
      <div class="split">
        <div class="stack">
          <section class="card accent">
            <div class="eyebrow">Your personalized action plan</div>
            <h2 style="margin-bottom:4px">${esc(a.title)}</h2>
            <p class="muted">${esc(TYPES[a.type].label)}${cls ? ' · ' + esc(cls.name) : ''} · ${a.size} ${esc(TYPES[a.type].unit)} · ${a.weight}% of grade · ${a.difficulty}${a.research ? ' · research' : ''}</p>
            ${detailsHTML(a)}
            <div id="p-progress"></div>
            <div class="card-head" style="margin:18px 0 0">
              <h3 style="margin:0">${editMode ? 'Edit steps & times' : 'Milestones'}</h3>
              <div class="btn-row">${editMode
                ? `<button class="btn sm" id="doneEdit" type="button">Done editing</button>`
                : `<button class="btn sm ghost" id="addStep" type="button">+ Add step</button><button class="btn sm quiet" id="editSteps" type="button">Edit steps &amp; times</button>`}</div>
            </div>
            ${editMode ? `<p class="small muted" style="margin:8px 0 0">Change how many minutes each step gets, rename or reorder steps, add your own, or set a “finish by” checkpoint. The schedule on the right updates as you go.</p>` : ''}
            <div id="p-steps"></div>
            <div class="stats">
              <div class="stat"><div class="k">Target completion</div><div class="v" id="p-target"></div></div>
              <div class="stat"><div class="k">Actual deadline</div><div class="v">${fmt(a.due)}</div></div>
            </div>
            ${a.notes ? `<h3 style="margin-top:16px">Notes</h3><p style="white-space:pre-wrap">${esc(a.notes)}</p>` : ''}
            <div class="btn-row" style="margin-top:16px">
              <button class="btn" id="copyBtn" type="button">Copy action plan</button>
              <button class="btn ghost" id="icsBtn" type="button">Add to calendar (.ics)</button>
              <button class="btn quiet" id="printBtn" type="button">Print</button>
              <a class="btn quiet" href="new.html?edit=${encodeURIComponent(a.id)}">Edit details</a>
              <button class="btn danger" id="delBtn" type="button">Delete</button>
            </div>
          </section>
        </div>
        <div class="stack" id="p-side"></div>
      </div>`;

    if (editMode) {
      DP.stepEditor($('p-steps'), {
        state, getA: current,
        onChange: () => { DP.fillBaselines(state, id); DP.save(state); refresh(); },
      });
    }
    refresh();
  }

  /* ---------- Events (delegated, so they survive refreshes) ---------- */
  $('plan').addEventListener('change', e => {
    const a = current();
    const cb = e.target.closest('[data-step]');
    if (cb) {
      a.steps[+cb.dataset.step].done = cb.checked;
      DP.save(state); refresh();
      if (cb.checked) {
        document.getElementById('act' + cb.dataset.step)?.focus();
        DP.toast(DP.progress(state, a) >= 1 ? 'Assignment complete. Nice work!' : 'Milestone done. Log how long it actually took if you can.');
      } else document.getElementById('s' + cb.dataset.step)?.focus();
      return;
    }
    const act = e.target.closest('[data-actual]');
    if (act) {
      a.steps[+act.dataset.actual].actual = act.value === '' ? null : Math.max(0, +act.value);
      DP.save(state); DP.toast('Actual time saved');
    }
  });
  $('plan').addEventListener('click', async e => {
    const a = current();
    const t = e.target.closest('button'); if (!t) return;
    if (t.matches('[data-accept]')) { DP.setBaseline(state, a.id); DP.save(state); refresh(); DP.toast('New milestone dates saved'); }
    else if (t.id === 'editSteps') { editMode = true; render(); $('p-steps').querySelector('input')?.focus(); }
    else if (t.id === 'addStep') {
      editMode = true;
      a.steps.push(DP.newStep('', DP.averageWeight(a))); a.customSteps = true;
      DP.fillBaselines(state, id); DP.save(state); render();
      const names = $('p-steps').querySelectorAll('[data-f=name]'); names[names.length - 1]?.focus();
    }
    else if (t.id === 'doneEdit') {
      a.steps.forEach(s => { if (!String(s.name || '').trim()) s.name = 'Untitled step'; });
      DP.save(state); editMode = false; render(); DP.toast('Steps saved'); $('editSteps')?.focus();
    }
    else if (t.id === 'copyBtn') {
      const p = DP.schedule(state).plans[id], text = planText(p);
      try { await navigator.clipboard.writeText(text); DP.toast('Action plan copied'); }
      catch { DP.download(`${a.title}.txt`, text); }
    }
    else if (t.id === 'icsBtn') {
      if (DP.schedule(state).plans[id].status !== 'active') { DP.toast('Nothing left to schedule'); return; }
      DP.download(`${a.title.replace(/[^\w-]+/g, '_')}.ics`, DP.toICS(state, [a.id]), 'text/calendar');
    }
    else if (t.id === 'printBtn') window.print();
    else if (t.id === 'delBtn') {
      if (!confirm(`Delete “${a.title}”? This can't be undone.`)) return;
      state.assignments = state.assignments.filter(x => x.id !== a.id);
      DP.save(state);
      location.href = state.assignments.length ? 'plan.html' : 'dashboard.html';
    }
  });

  render();
})();
