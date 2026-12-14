(() => {
  const state = DP.load();
  const $ = id => document.getElementById(id);
  const { esc, fmt, hrs, mins, TYPES } = DP;
  const editId = new URLSearchParams(location.search).get('edit');
  const editing = editId ? state.assignments.find(a => a.id === editId) : null;
  let sizeTouched = !!editing;

  // Dropdowns
  $('classId').innerHTML = state.profile.classes.map(c => `<option value="${esc(c.id)}">${esc(c.name || 'Untitled class')}</option>`).join('') +
    `<option value="">No class / other</option>`;
  $('type').innerHTML = Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');

  if (!state.profile.classes.length) {
    $('profileNotice').innerHTML = `<div class="notice info"><strong>Tip: set up your profile first.</strong>
      Add your classes and availability in <a href="profile.html">My Profile</a> for a personalized class list and a schedule that works around your week. Until then, plans assume ${state.profile.studyHours} study hours every day.</div>`;
  }

  const unitLabel = type => {
    const u = TYPES[type].unit;
    return 'Number of ' + u;
  };
  // Working copy of the steps, edited by the step editor.
  let work = { steps: editing ? editing.steps.map(x => ({ ...x })) : DP.makeSteps('paper'), customSteps: !!editing?.customSteps, stepsType: editing ? editing.type : 'paper' };
  let editor = null;

  function applyTypeDefaults() {
    const type = $('type').value, t = TYPES[type];
    $('sizeLabel').textContent = unitLabel(type);
    if (!sizeTouched) { $('size').value = t.size; $('research').checked = t.research; }
    const sameAsSaved = editing && editing.type === type;
    if (!work.customSteps && type !== work.stepsType) {
      work.steps = sameAsSaved ? editing.steps.map(x => ({ ...x })) : DP.makeSteps(type);
      work.stepsType = type; editor?.render();
    }
    $('typeChangeNote').hidden = !(work.customSteps && type !== work.stepsType);
  }

  // Initial values
  if (editing) {
    $('heading').textContent = 'Edit assignment';
    $('saveBtn').textContent = 'Save changes';
    $('title').value = editing.title;
    $('classId').value = editing.classId || '';
    $('type').value = editing.type;
    $('due').value = editing.due;
    $('size').value = editing.size;
    $('weight').value = editing.weight;
    document.querySelector(`input[name=difficulty][value=${editing.difficulty}]`).checked = true;
    $('research').checked = !!editing.research;
    $('notes').value = editing.notes || '';
    $('customHours').value = editing.customHours || '';
    $('dailyCap').value = editing.dailyCap || '';
    $('startAfter').value = editing.startAfter || '';
    $('link').value = editing.link || '';
    if (editing.customHours || editing.dailyCap || editing.startAfter || editing.link || editing.notes) $('moreDetails').open = true;
    if (editing.customSteps) $('stepsDetails').open = true;
  } else {
    $('due').value = DP.addDays(DP.today(), 12);
  }
  $('due').min = DP.today();
  applyTypeDefaults();

  function draft() {
    const type = $('type').value;
    const num = id => (+$(id).value > 0 ? +$(id).value : null);
    return {
      id: editing ? editing.id : '__draft',
      title: $('title').value.trim() || 'Untitled assignment',
      classId: $('classId').value,
      type,
      due: $('due').value,
      size: Math.max(0, +$('size').value || 0),
      weight: Math.min(100, Math.max(0, +$('weight').value || 0)),
      difficulty: document.querySelector('input[name=difficulty]:checked').value,
      research: $('research').checked,
      notes: $('notes').value,
      customHours: num('customHours'),
      dailyCap: num('dailyCap'),
      startAfter: $('startAfter').value || null,
      link: $('link').value.trim(),
      customSteps: work.customSteps,
      color: editing ? editing.color : DP.nextColor(state),
      created: editing ? editing.created : DP.today(),
      steps: work.steps,
    };
  }

  function update() {
    const a = draft();
    if (!a.due || !/^\d{4}-\d{2}-\d{2}$/.test(a.due)) {
      $('result').innerHTML = `<div class="label">Recommended start date</div><div class="big">—</div><div class="sub">Choose a due date to calculate.</div>`;
      $('preview').innerHTML = '';
      return;
    }
    const tmp = JSON.parse(JSON.stringify(state));
    tmp.assignments = tmp.assignments.filter(x => x.id !== a.id).concat(a);
    const sch = DP.schedule(tmp);
    const p = sch.plans[a.id];
    const pr = DP.priority(p);
    const cls = DP.classOf(state, a.classId);
    const workDays = Object.keys(p.alloc).length;
    const t0 = sch.t0;

    let notices = '';
    if (p.status === 'pastdue') notices += `<div class="notice bad"><strong>That date has passed.</strong>Pick a due date of today or later.</div>`;
    if (p.status === 'done') notices += `<div class="notice good"><strong>All milestones are complete.</strong></div>`;
    if (p.shortfall > 0) notices += `<div class="notice bad"><strong>Not enough free time before the deadline.</strong>About ${hrs(p.shortfall)} won't fit within your daily limit. The plan squeezes it in anyway, so expect some long days, or raise your study hours or ask for an extension.</div>`;
    else if (p.compressed) notices += `<div class="notice warn"><strong>Your buffer doesn't fit.</strong>The deadline is too close to finish ${DP.bufferDays(state)} days early, so this plan finishes as close to the deadline as needed.</div>`;
    if (p.status === 'active' && p.start === t0) notices += `<div class="notice warn"><strong>Start today.</strong>Waiting any longer will push you past your daily study limit.</div>`;
    if (p.startClamped) notices += `<div class="notice warn"><strong>Start date is after your finish target.</strong>Your “can't start before” date leaves no room before the buffer, so the plan ignores the buffer.</div>`;
    p.lateSteps.forEach(i => { notices += `<div class="notice bad"><strong>Checkpoint at risk: ${esc(p.steps[i].name)}</strong>It can't be finished by ${fmt(p.steps[i].by)} with your available time.</div>`; });
    p.missedCheckpoints.forEach(i => { notices += `<div class="notice bad"><strong>Checkpoint already passed: ${esc(p.steps[i].name)}</strong>Its finish-by date (${fmt(p.steps[i].by)}) is in the past. It's scheduled as soon as possible.</div>`; });
    const otherConflicts = Object.values(sch.plans).filter(q => q.a.id !== a.id && q.status === 'active' && Object.keys(q.alloc).some(d => p.alloc[d] > 0));
    if (otherConflicts.length && p.status === 'active') notices += `<div class="notice info"><strong>Shared days.</strong>This overlaps with ${otherConflicts.map(q => esc(q.a.title)).join(', ')}, and the start date accounts for that time.</div>`;

    $('result').innerHTML = p.status === 'active' ? `
      <div class="label">Recommended start date</div>
      <div class="big">${fmt(p.start, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div>
      <div class="sub">${p.start === t0 ? 'That’s today.' : `${DP.diffDays(t0, p.start)} day${DP.diffDays(t0, p.start) === 1 ? '' : 's'} from today`} · <span class="badge">Priority: ${pr.label}</span></div>
      <div class="stats">
        <div class="stat"><div class="k">Estimated work</div><div class="v">${hrs(p.est)}</div></div>
        <div class="stat"><div class="k">${editing ? 'Remaining' : 'Working days'}</div><div class="v">${editing ? hrs(p.remaining) : workDays}</div></div>
        <div class="stat"><div class="k">Finish by</div><div class="v">${fmt(p.finish)}</div></div>
        <div class="stat"><div class="k">Due</div><div class="v">${fmt(a.due)}</div></div>
      </div>` : `<div class="label">Recommended start date</div><div class="big">—</div>
      <div class="stats"><div class="stat"><div class="k">Estimated work</div><div class="v">${hrs(p.est)}</div></div></div>`;

    $('preview').innerHTML = `
      <div class="card-head"><h2>Action plan preview</h2><span class="muted small">${esc(TYPES[a.type].label)}${cls ? ' · ' + esc(cls.name) : ''}</span></div>
      ${notices}
      ${p.status === 'active' ? `<ol class="milestones">${p.steps.map(s => `
        <li class="${s.done ? 'done' : ''}"><span aria-hidden="true">${s.done ? '✓' : '○'}</span>
          <div><div class="name">${esc(s.name)}${s.deliverable ? '<span class="tag-deliv">Deliverable</span>' : ''}</div><div class="meta">${mins(s.hours)} ${s.auto ? 'estimated' : '<span class="tag-own">your time</span>'}${s.by ? ` · finish by ${DP.fmtShort(s.by)}` : ''}</div></div>
          <div class="when">${s.done ? 'Done' : fmt(p.stepDates[s.i])}</div></li>`).join('')}</ol>` : ''}
      <details><summary>How was ${hrs(p.est)} calculated?</summary>
        <ul class="explain">${p.explain.map(x => `<li>${esc(x)}</li>`).join('')}<li>Rounded to the nearest ${a.customHours ? 'quarter' : 'half'} hour: ${hrs(p.formulaEst)}.</li>
          ${p.steps.some(s => !s.auto) || Math.abs(p.est - p.formulaEst) > .01 ? `<li>Your custom steps and minutes bring the total to ${hrs(p.est)}.</li>` : ''}</ul>
        <p class="small muted" style="margin-top:8px">These are starting assumptions. Adjust them in <a href="settings.html">Settings</a> or set your pace in <a href="profile.html">My Profile</a>.</p>
      </details>`;
  }

  $('type').addEventListener('change', applyTypeDefaults);
  $('size').addEventListener('input', () => { sizeTouched = true; });
  $('form').addEventListener('input', e => { if (!e.target.closest('#stepEditor')) update(); });
  $('form').addEventListener('change', e => { if (!e.target.closest('#stepEditor')) update(); });
  editor = DP.stepEditor($('stepEditor'), {
    state,
    getA: () => {
      const d = draft();
      Object.defineProperty(d, 'steps', { get: () => work.steps, set: v => { work.steps = v; }, enumerable: true });
      Object.defineProperty(d, 'customSteps', { get: () => work.customSteps, set: v => { work.customSteps = v; }, enumerable: true });
      return d;
    },
    onChange: () => {
      if (!work.customSteps) work.stepsType = $('type').value; // after “Reset to suggested steps”
      $('typeChangeNote').hidden = !(work.customSteps && $('type').value !== work.stepsType);
      update();
    },
  });

  $('form').addEventListener('submit', e => {
    e.preventDefault();
    $('formError').textContent = '';
    if (!$('title').value.trim()) { $('formError').textContent = 'Give the assignment a name.'; $('title').focus(); return; }
    if (!$('due').value) { $('formError').textContent = 'Choose a due date.'; $('due').focus(); return; }
    if (!editing && $('due').value < DP.today()) { $('formError').textContent = 'The due date has already passed.'; $('due').focus(); return; }
    const a = draft();
    a.steps = a.steps.map(x => ({ ...x, name: String(x.name || '').trim() || 'Untitled step' }));
    if (!editing) a.id = DP.uid();
    const idx = state.assignments.findIndex(x => x.id === a.id);
    if (idx >= 0) state.assignments[idx] = a; else state.assignments.push(a);
    DP.setBaseline(state, a.id);
    DP.save(state);
    location.href = 'plan.html?id=' + encodeURIComponent(a.id);
  });

  update();
})();
