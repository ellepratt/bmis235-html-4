/* Due Process — shared data, estimation and scheduling engine.
   Everything is stored locally in the browser (localStorage). */
const DP = (() => {
  const KEY = 'dueProcess.v1';

  /* ---------- Assignment templates ----------
     base = fixed hours, per = hours per unit of length.
     steps = [name, share of total time]. */
  const TYPES = {
    paper: { label: 'Research paper', unit: 'pages', base: 2, per: 1.25, size: 8, research: true, steps: [
      ['Review instructions and rubric', .07], ['Choose topic and research question', .08],
      ['Gather and evaluate sources', .23], ['Develop thesis and outline', .12],
      ['Write first draft', .30], ['Revise and strengthen arguments', .12],
      ['Proofread, cite, and finalize', .08]] },
    essay: { label: 'Essay', unit: 'pages', base: 1, per: 1, size: 5, research: false, steps: [
      ['Review prompt and rubric', .08], ['Brainstorm and pick an angle', .10],
      ['Outline main points', .14], ['Write first draft', .38],
      ['Revise for argument and flow', .18], ['Proofread and submit', .12]] },
    exam: { label: 'Exam', unit: 'chapters covered', base: 2, per: 1.5, size: 5, research: false, steps: [
      ['Gather notes, slides, and past quizzes', .08], ['Build a study guide', .17],
      ['Review concepts chapter by chapter', .30], ['Work practice problems', .25],
      ['Take a timed practice test', .12], ['Final review of weak spots', .08]] },
    homework: { label: 'Homework / problem set', unit: 'problems', base: .5, per: .2, size: 10, research: false, steps: [
      ['Read the assignment and related notes', .12], ['Work the first half of the problems', .38],
      ['Work the second half of the problems', .38], ['Check answers and submit', .12]] },
    project: { label: 'Project', unit: 'deliverable parts', base: 3, per: 1.5, size: 4, research: false, steps: [
      ['Review requirements and rubric', .06], ['Plan scope and milestones', .09],
      ['Gather materials and research', .15], ['Build the core deliverable', .35],
      ['Test, review, and refine', .17], ['Polish and prepare the submission', .10],
      ['Final check and submit', .08]] },
    presentation: { label: 'Presentation', unit: 'minutes of speaking', base: 1.5, per: .4, size: 10, research: false, steps: [
      ['Review requirements', .07], ['Research and gather content', .25],
      ['Outline the talk', .13], ['Build slides', .28],
      ['Rehearse (at least twice)', .20], ['Final run-through', .07]] },
    reading: { label: 'Reading / response', unit: 'pages to read', base: .5, per: .06, size: 40, research: false, steps: [
      ['Skim and set up notes', .10], ['Read and annotate', .60],
      ['Summarize key arguments', .15], ['Write the response', .15]] },
    lab: { label: 'Lab report', unit: 'pages', base: 1.5, per: 1, size: 6, research: false, steps: [
      ['Organize data and notes', .12], ['Analyze data and make figures', .28],
      ['Write methods and results', .25], ['Write introduction and discussion', .22],
      ['Proofread and format', .13]] },
  };

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const COLORS = 8;

  /* ---------- Dates (ISO yyyy-mm-dd strings, local time) ---------- */
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const fmt = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }) => s ? parse(s).toLocaleDateString(undefined, o) : '—';
  const fmtShort = s => fmt(s, { month: 'short', day: 'numeric' });

  /* ---------- Formatting ---------- */
  const hrs = h => {
    const r = Math.round(h * 4) / 4;
    return `${r % 1 === 0 ? r : r.toFixed(2).replace(/0$/, '')} hr${r === 1 ? '' : 's'}`;
  };
  const mins = h => `${Math.round(h * 60)} min`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);

  /* ---------- State ---------- */
  function defaults() {
    return {
      profile: {
        name: '', classes: [], commitments: [],
        freeHours: 9, studyHours: 3, studyDays: [0, 1, 2, 3, 4, 5, 6],
        sessionLength: 60, buffer: 2, pace: 1,
      },
      settings: {
        diffMult: { easy: .75, moderate: 1, hard: 1.35 },
        classMult: { 1: .9, 2: 1, 3: 1.15 },
        researchMult: 1.25, weightInfluence: true,
        earlyCompletion: false, earlyDays: 2,
        excludeWeekends: false, daysOff: [], typeOverrides: {},
      },
      assignments: [],
      testing: {},
    };
  }
  function merge(base, saved) {
    if (!saved || typeof saved !== 'object' || Array.isArray(base)) return saved ?? base;
    const out = { ...base };
    for (const k of Object.keys(saved)) {
      out[k] = base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], saved[k]) : saved[k];
    }
    return out;
  }
  function load() {
    let st;
    try { st = merge(defaults(), JSON.parse(localStorage.getItem(KEY))); }
    catch { st = defaults(); }
    (st.assignments || []).forEach(a => (a.steps || []).forEach(x => {
      x.id ||= uid(); if (x.minutes === undefined) x.minutes = null; if (x.by === undefined) x.by = null;
    }));
    return st;
  }
  function save(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch { return false; }
  }
  function reset() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

  /* ---------- Estimation ---------- */
  function typeDef(state, type) {
    const t = TYPES[type] || TYPES.essay;
    const o = state.settings.typeOverrides[type] || {};
    return { ...t, base: o.base ?? t.base, per: o.per ?? t.per };
  }
  function classOf(state, id) { return state.profile.classes.find(c => c.id === id); }
  function weightFactor(w) { return Math.min(1.25, Math.max(.9, 1 + ((+w || 0) - 20) / 100)); }

  /** Returns { hours, parts[] } where parts explains the math. */
  function estimate(state, a) {
    if (+a.customHours > 0) {
      const h = Math.round(+a.customHours * 4) / 4;
      return { hours: h, parts: [`Your own estimate: ${h} hrs (calculator assumptions skipped)`], custom: true };
    }
    const s = state.settings, t = typeDef(state, a.type), cls = classOf(state, a.classId);
    const size = +a.size || 0;
    let h = t.base + t.per * size;
    const parts = [`${t.base} hr setup + ${t.per} hr × ${size} ${t.unit} = ${round1(h)} hrs`];
    const dm = s.diffMult[a.difficulty] ?? 1;
    if (dm !== 1) { h *= dm; parts.push(`× ${dm} (${a.difficulty} assignment)`); }
    const cm = s.classMult[cls?.difficulty ?? 2] ?? 1;
    if (cm !== 1) { h *= cm; parts.push(`× ${cm} (${['', 'easier', '', 'harder'][cls.difficulty]} class)`); }
    if (a.research) { h *= s.researchMult; parts.push(`× ${s.researchMult} (outside research)`); }
    if (s.weightInfluence) {
      const wf = weightFactor(a.weight);
      if (wf !== 1) { h *= wf; parts.push(`× ${round2(wf)} (${a.weight}% of grade)`); }
    }
    const pace = +state.profile.pace || 1;
    if (pace !== 1) { h *= pace; parts.push(`× ${pace} (your pace)`); }
    const hours = Math.max(.5, Math.round(h * 2) / 2);
    return { hours, parts };
  }
  const round1 = n => Math.round(n * 10) / 10;
  const round2 = n => Math.round(n * 100) / 100;

  /** Builds a fresh step list for a type. */
  function makeSteps(type) {
    const t = TYPES[type] || TYPES.essay;
    const total = t.steps.reduce((s, x) => s + x[1], 0);
    return t.steps.map(([name, w]) => newStep(name, w / total));
  }
  function newStep(name = '', weight = .1) {
    return { id: uid(), name, weight, minutes: null, by: null, done: false, actual: null, baseline: null };
  }
  /** Steps with hours attached. A step with its own minutes uses them;
      otherwise it gets its share (weight) of the assignment estimate. */
  function stepsWithHours(state, a) {
    const est = estimate(state, a).hours;
    return a.steps.map((s, i) => {
      const own = +s.minutes > 0;
      return { ...s, name: String(s.name || '').trim() || 'Untitled step', i, auto: !own, hours: own ? +s.minutes / 60 : est * (+s.weight || 0) };
    });
  }
  /** Weight for a step the student adds without giving minutes. */
  function averageWeight(a) {
    const w = a.steps.map(s => +s.weight || 0).filter(x => x > 0);
    return w.length ? w.reduce((t, x) => t + x, 0) / w.length : .1;
  }
  function progress(state, a) {
    const st = stepsWithHours(state, a);
    const total = st.reduce((t, s) => t + s.hours, 0) || 1;
    return st.filter(s => s.done).reduce((t, s) => t + s.hours, 0) / total;
  }

  /* ---------- Availability ---------- */
  function studyDays(state) {
    let d = state.profile.studyDays || [];
    if (state.settings.excludeWeekends) d = d.filter(x => x !== 0 && x !== 6);
    return d;
  }
  function busyHours(state, dow) {
    let busy = 0;
    state.profile.classes.forEach(c => { if ((c.meetDays || []).includes(dow)) busy += +c.meetHours || 0; });
    state.profile.commitments.forEach(c => { if ((c.days || []).includes(dow)) busy += +c.hours || 0; });
    return busy;
  }
  function weekdayCapacity(state, dow) {
    const p = state.profile;
    if (!studyDays(state).includes(dow)) return 0;
    return Math.max(0, Math.min(+p.studyHours || 0, (+p.freeHours || 0) - busyHours(state, dow)));
  }
  function capacity(state, date) {
    if ((state.settings.daysOff || []).includes(date)) return 0;
    return weekdayCapacity(state, parse(date).getDay());
  }
  function bufferDays(state) {
    return (+state.profile.buffer || 0) + (state.settings.earlyCompletion ? (+state.settings.earlyDays || 0) : 0);
  }

  /* ---------- Scheduling ----------
     Reverse scheduling: each assignment is placed as late as it can be
     while still finishing by (deadline − buffer). Assignments are handled
     latest-deadline first, so earlier deadlines are pushed earlier when
     days fill up — which is what surfaces conflicts across assignments.
     Planning always starts from today, so missed milestones are
     automatically redistributed (catch-up mode). */
  function schedule(state, t0 = today()) {
    const capCache = {}, used = {};
    const cap = d => (capCache[d] ??= capacity(state, d));
    const plans = {};
    const buf = bufferDays(state);

    for (const a of state.assignments) {
      const est = estimate(state, a);
      const steps = stepsWithHours(state, a);
      const remaining = steps.filter(s => !s.done).reduce((t, s) => t + s.hours, 0);
      const total = steps.reduce((t, s) => t + s.hours, 0);
      const plan = { a, est: total, formulaEst: est.hours, customized: steps.some(s => !s.auto) || est.custom, explain: est.parts, steps, remaining, alloc: {}, dayTasks: {},
        stepDates: {}, stepAlloc: {}, shortfall: 0, compressed: false, lateSteps: [], missedCheckpoints: [], startClamped: false, start: null, finish: null, target: null, status: 'active' };
      if (remaining < 1e-6) plan.status = 'done';
      else if (a.due < t0) plan.status = 'pastdue';
      else {
        let target = addDays(a.due, -buf);
        if (target < t0) { plan.compressed = buf > 0; target = a.due > t0 ? addDays(a.due, -1) : t0; }
        plan.target = target;
      }
      plans[a.id] = plan;
    }

    const active = Object.values(plans).filter(p => p.status === 'active')
      .sort((x, y) => y.target.localeCompare(x.target) || (+y.a.weight || 0) - (+x.a.weight || 0));

    for (const p of active) {
      const a = p.a;
      // Earliest day work may happen (optional "can't start before" date).
      let lower = a.startAfter && a.startAfter > t0 ? a.startAfter : t0;
      if (lower > p.target) { lower = p.target; p.startClamped = true; }
      const dayCap = +a.dailyCap > 0 ? +a.dailyCap : Infinity;
      const mine = {};
      const put = (sa, d, h) => { sa[d] = (sa[d] || 0) + h; mine[d] = (mine[d] || 0) + h; used[d] = (used[d] || 0) + h; };

      // Walk the remaining steps from last to first, filling backward from the
      // target date. A step with its own "finish by" date pulls the cursor earlier.
      let cursor = p.target;
      const undone = p.steps.filter(s => !s.done);
      for (let k = undone.length - 1; k >= 0; k--) {
        const st = undone[k];
        const sa = p.stepAlloc[st.i] = {};
        if (st.by && st.by < cursor) {
          if (st.by < t0) p.missedCheckpoints.push(st.i);
          cursor = st.by < lower ? lower : st.by;
        }
        let rem = st.hours, d = cursor;
        for (; d >= lower && rem > 1e-6; d = addDays(d, -1)) {
          const free = Math.min(cap(d) - (used[d] || 0), dayCap - (mine[d] || 0));
          const take = free >= rem ? rem : Math.floor(free * 4 + 1e-6) / 4;
          if (take <= 0) continue;
          put(sa, d, take); rem -= take;
          if (rem <= 1e-6) break;
        }
        if (rem > 1e-6) {
          // Not enough room: spread the overflow over the allowed days and flag it.
          p.shortfall += rem;
          const days = [];
          for (let x = lower; x <= cursor; x = addDays(x, 1)) if (cap(x) > 0) days.push(x);
          if (!days.length) for (let x = lower; x <= cursor; x = addDays(x, 1)) days.push(x);
          days.forEach(x => put(sa, x, rem / days.length));
          cursor = lower;
        } else cursor = d < lower ? lower : d;
      }

      if (p.shortfall > 1e-6) {
        // Doesn't fit. Rather than cramming into the first days, re-plan this assignment
        // forward across every allowed day: each day gets its free time plus an even
        // share of the overflow, so the overload is visible but spread out.
        for (const d of Object.keys(mine)) used[d] -= mine[d];
        for (const k of Object.keys(mine)) delete mine[k];
        const span = [];
        for (let x = lower; x <= p.target; x = addDays(x, 1)) span.push(x);
        const free = span.map(d => Math.max(0, Math.min(cap(d) - (used[d] || 0), dayCap)));
        const totalFree = free.reduce((t, x) => t + x, 0);
        const need = undone.reduce((t, s) => t + s.hours, 0);
        const extra = Math.max(0, need - totalFree) / span.length;
        const scale = totalFree > need ? need / totalFree : 1;
        const bucket = free.map(f => f * scale + extra);
        p.shortfall = Math.max(0, need - totalFree);
        let di = 0;
        for (const st of undone) {
          const sa = p.stepAlloc[st.i] = {};
          let rem = st.hours;
          while (rem > 1e-6 && di < span.length) {
            const take = Math.min(rem, bucket[di]);
            if (take > 1e-6) { put(sa, span[di], take); bucket[di] -= take; rem -= take; }
            if (bucket[di] <= 1e-6) di++;
          }
          if (rem > 1e-6) put(sa, span[span.length - 1], rem);
        }
      }

      p.alloc = mine;
      const days = Object.keys(mine).sort();
      p.start = days[0]; p.finish = days[days.length - 1];
      for (const st of undone) {
        const sd = Object.keys(p.stepAlloc[st.i]).sort();
        p.stepDates[st.i] = sd[sd.length - 1];
        sd.forEach(d => (p.dayTasks[d] ||= []).push({ i: st.i, hours: p.stepAlloc[st.i][d] }));
        if (st.by && p.stepDates[st.i] > st.by && st.by >= t0) p.lateSteps.push(st.i);
      }
    }

    // Daily totals.
    const daily = {};
    for (const p of active) for (const [d, h] of Object.entries(p.alloc)) {
      daily[d] ||= { total: 0, cap: cap(d), by: {} };
      daily[d].total += h; daily[d].by[p.a.id] = h;
    }
    return { plans, daily, cap, t0 };
  }

  /* ---------- Priority ---------- */
  function priority(plan, t0 = today()) {
    if (plan.status === 'done') return { label: 'Complete', level: 0 };
    if (plan.status === 'pastdue') return { label: 'Past due', level: 4 };
    const a = plan.a, w = +a.weight || 0;
    let pts = w >= 25 ? 3 : w >= 15 ? 2 : 1;
    pts += a.difficulty === 'hard' ? 2 : a.difficulty === 'moderate' ? 1 : 0;
    const lead = diffDays(t0, plan.start);
    pts += lead <= 1 ? 3 : lead <= 5 ? 2 : 0;
    if (plan.shortfall > 0 || plan.compressed) pts += 3;
    return pts >= 7 ? { label: 'High', level: 3 } : pts >= 4 ? { label: 'Moderate', level: 2 } : { label: 'Low', level: 1 };
  }

  /** Steps whose original milestone date has passed but are not done. */
  function missedSteps(a, t0 = today()) {
    return a.steps.filter(s => !s.done && s.baseline && s.baseline < t0);
  }
  /** Save current milestone dates as the baseline to measure against. */
  function setBaseline(state, id) {
    const sch = schedule(state);
    const p = sch.plans[id]; if (!p) return;
    p.a.steps.forEach((s, i) => { if (!s.done) s.baseline = p.stepDates[i] || p.target || s.baseline; });
  }

  /** HTML list of the work scheduled for one day across all assignments. */
  function dayListHTML(state, sch, date) {
    const items = Object.values(sch.plans).filter(p => p.alloc[date] > 0);
    if (!items.length) return '';
    return `<ul class="todo">${items.map(p => `
      <li style="--c:var(--s${(p.a.color % COLORS) + 1})">
        <span class="swatch" aria-hidden="true" style="margin-top:7px"></span>
        <div><a href="plan.html?id=${encodeURIComponent(p.a.id)}"><strong>${esc(p.a.title)}</strong></a>
          <div class="small muted">${(p.dayTasks[date] || []).map(t => `${esc(p.steps[t.i].name)} (${mins(t.hours)})`).join(' · ')}</div>
          <div class="small muted">${sessionsText(state, p.alloc[date])}</div></div>
        <span class="h">${hrs(p.alloc[date])}</span></li>`).join('')}</ul>`;
  }

  /** Give a baseline date to steps that don't have one yet (e.g. newly added). */
  function fillBaselines(state, id) {
    const p = schedule(state).plans[id]; if (!p) return;
    p.a.steps.forEach((s, i) => { if (!s.done && !s.baseline) s.baseline = p.stepDates[i] || p.target || null; });
  }

  /* ---------- Step editor (used on New Assignment and Action Plan) ----------
     Edits a.steps in place. getA() must return the assignment being edited. */
  function stepEditor(root, { state, getA, onChange }) {
    const touch = () => { getA().customSteps = true; onChange(); totals(); };
    function totals() {
      const a = getA(), sw = stepsWithHours(state, a);
      const tot = sw.reduce((t, s) => t + s.hours, 0), own = sw.filter(s => !s.auto).length;
      const el = root.querySelector('.se-total');
      if (el) el.innerHTML = `Total: <strong>${hrs(tot)}</strong> across ${sw.length} step${sw.length === 1 ? '' : 's'}` +
        (own ? ` · ${own} with your own time` : '') + `. Blank minutes use the suggested time shown in grey.`;
      sw.forEach(s => { const m = root.querySelector(`[data-i="${s.i}"] [data-f=minutes]`); if (m) m.placeholder = Math.round(+s.weight * estimate(state, a).hours * 60) || ''; });
    }
    function render(focusIndex) {
      const a = getA();
      root.innerHTML = `<ol class="step-editor">${a.steps.map((s, i) => `
        <li data-i="${i}" class="${s.done ? 'done' : ''}">
          <span class="se-num" aria-hidden="true">${s.done ? '✓' : i + 1}</span>
          <div class="se-fields">
            <input type="text" data-f="name" value="${esc(s.name)}" placeholder="Describe this step" aria-label="Step ${i + 1} name">
            <div class="se-row">
              <label>Minutes <input type="number" min="0" step="5" data-f="minutes" value="${s.minutes ?? ''}" aria-label="Step ${i + 1} minutes"></label>
              <label>Finish by <span class="muted">(optional)</span> <input type="date" data-f="by" value="${s.by || ''}" aria-label="Step ${i + 1} finish-by date"></label>
            </div>
          </div>
          <div class="se-btns">
            <button type="button" class="icon-btn" data-act="up" aria-label="Move step ${i + 1} up" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon-btn" data-act="down" aria-label="Move step ${i + 1} down" ${i === a.steps.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon-btn" data-act="del" aria-label="Remove step ${i + 1}" ${a.steps.length === 1 ? 'disabled' : ''}>✕</button>
          </div>
        </li>`).join('')}</ol>
        <div class="btn-row"><button type="button" class="btn sm" data-act="add">+ Add a step</button>
          <button type="button" class="btn sm quiet" data-act="reset">Reset to suggested steps</button></div>
        <p class="small muted se-total" style="margin-top:10px"></p>`;
      totals();
      if (focusIndex != null) root.querySelector(`[data-i="${focusIndex}"] [data-f=name]`)?.focus();
    }
    root.addEventListener('input', e => {
      const f = e.target.dataset.f, li = e.target.closest('[data-i]'); if (!f || !li) return;
      const st = getA().steps[+li.dataset.i];
      if (f === 'name') st.name = e.target.value;
      if (f === 'minutes') st.minutes = e.target.value === '' || +e.target.value <= 0 ? null : +e.target.value;
      if (f === 'by') st.by = e.target.value || null;
      touch();
    });
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = getA(), li = b.closest('[data-i]'), i = li ? +li.dataset.i : -1;
      const act = b.dataset.act;
      if (act === 'add') { a.steps.push(newStep('', averageWeight(a))); touch(); render(a.steps.length - 1); return; }
      if (act === 'reset') {
        if (!confirm('Replace these steps with the suggested ones? Your custom steps, times and checkmarks will be cleared.')) return;
        a.steps = makeSteps(a.type); a.customSteps = false; onChange(); render(); return;
      }
      if (act === 'del') {
        if (a.steps.length === 1) return;
        if (a.steps[i].name && !confirm(`Remove “${a.steps[i].name}”?`)) return;
        a.steps.splice(i, 1); touch(); render(Math.min(i, a.steps.length - 1)); return;
      }
      const j = act === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= a.steps.length) return;
      [a.steps[i], a.steps[j]] = [a.steps[j], a.steps[i]];
      touch(); render();
      root.querySelector(`[data-i="${j}"] [data-act="${act}"]:not([disabled])`)?.focus();
    });
    render();
    return { render };
  }

  /* ---------- Month calendar grid ---------- */
  function monthHTML(y, m, cell, t0 = today()) {
    const first = new Date(y, m, 1, 12), lead = first.getDay(), n = new Date(y, m + 1, 0).getDate();
    let html = `<div class="month"><h3 class="month-title">${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
      <div class="month-grid" role="grid">${DAYS.map(d => `<div class="dow" role="columnheader">${d}</div>`).join('')}`;
    for (let i = 0; i < lead; i++) html += '<div class="day empty" aria-hidden="true"></div>';
    for (let d = 1; d <= n; d++) {
      const isoD = `${y}-${pad(m + 1)}-${pad(d)}`;
      html += `<div class="day${isoD === t0 ? ' today' : ''}${isoD < t0 ? ' past' : ''}" data-date="${isoD}" role="gridcell"><div class="dnum">${d}</div>${cell(isoD)}</div>`;
    }
    return html + '</div></div>';
  }
  /** Months (as [year, month]) spanning two ISO dates. */
  function monthsBetween(a, b) {
    const out = []; let d = parse(a); d.setDate(1);
    const end = parse(b);
    while (d <= end || (d.getFullYear() === end.getFullYear() && d.getMonth() === end.getMonth())) {
      out.push([d.getFullYear(), d.getMonth()]); d = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12);
      if (out.length > 12) break;
    }
    return out;
  }
  function icsFile(events) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Due Process//Assignment Planner//EN', 'CALSCALE:GREGORIAN'];
    events.forEach(e => lines.push('BEGIN:VEVENT', `UID:${e.uid}@dueprocess`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsEscape(e.summary)}`, `DESCRIPTION:${icsEscape(e.description || '')}`, 'END:VEVENT'));
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
  function googleCalURL(date, title, details = '') {
    const d0 = date.replace(/-/g, ''), d1 = addDays(date, 1).replace(/-/g, '');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${d0}/${d1}&details=${encodeURIComponent(details)}`;
  }

  /* ---------- Sessions ---------- */
  function sessionsText(state, h) {
    const len = +state.profile.sessionLength || 60, m = Math.round(h * 60 / 5) * 5;
    let full = Math.floor(m / len), rest = m - full * len;
    if (rest > 0 && rest < 15 && full > 0) { rest += len; full -= 1; } // fold tiny leftovers into one longer session
    const parts = [];
    if (full) parts.push(`${full} × ${len}-min session${full > 1 ? 's' : ''}`);
    if (rest) parts.push(`${rest}-min session`);
    return parts.join(' + ') || '1 short session';
  }


  /* ---------- Export ---------- */
  function download(name, text, type = 'text/plain') {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function toICS(state, ids) {
    const sch = schedule(state);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Due Process//Assignment Planner//EN', 'CALSCALE:GREGORIAN'];
    const ev = (uidv, date, summary, desc) => lines.push('BEGIN:VEVENT', `UID:${uidv}@dueprocess`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsEscape(summary)}`, `DESCRIPTION:${icsEscape(desc)}`, 'END:VEVENT');
    for (const id of ids) {
      const p = sch.plans[id]; if (!p) continue;
      const a = p.a;
      for (const [d, tasks] of Object.entries(p.dayTasks)) {
        const total = p.alloc[d];
        ev(`${a.id}-${d}`, d, `${a.title}: ${hrs(total)}`,
          tasks.map(t => `• ${p.steps[t.i].name} (${mins(t.hours)})`).join('\n'));
      }
      ev(`${a.id}-due`, a.due, `DUE: ${a.title}`, `${TYPES[a.type]?.label || ''} — ${a.weight || 0}% of grade`);
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  /* ---------- Sample data ---------- */
  function sampleState() {
    const s = defaults(), t = today();
    s.profile = { ...s.profile, name: 'Sample student', studyHours: 4, freeHours: 9, buffer: 2, sessionLength: 60,
      classes: [
        { id: 'fin', name: 'Intermediate Finance', difficulty: 3, meetDays: [1, 3], meetHours: 1.25 },
        { id: 'phil', name: 'Philosophy', difficulty: 2, meetDays: [2, 4], meetHours: 1.25 },
        { id: 'acct', name: 'Accounting', difficulty: 2, meetDays: [1, 3, 5], meetHours: 1 },
        { id: 'bmis', name: 'BMIS 235', difficulty: 1, meetDays: [2, 4], meetHours: 1.25 },
      ],
      commitments: [{ id: 'job', label: 'Campus job', days: [2, 4], hours: 4 }],
    };
    const mk = (id, title, classId, type, offset, size, weight, difficulty, done, research = false) => {
      const steps = makeSteps(type);
      steps.forEach((st, i) => { if (i < done) { st.done = true; st.actual = null; } });
      return { id, title, classId, type, due: addDays(t, offset), size, weight, difficulty, research, notes: '', color: 0, created: t, steps };
    };
    s.assignments = [
      mk('a1', 'Finance Final Exam', 'fin', 'exam', 9, 5, 25, 'hard', 1),
      mk('a2', 'Research Paper', 'phil', 'paper', 13, 8, 20, 'moderate', 2, true),
      mk('a3', 'Chapter 12 Homework', 'acct', 'homework', 7, 12, 5, 'easy', 2),
      mk('a4', 'Final Website Project', 'bmis', 'project', 10, 3, 15, 'moderate', 2),
    ];
    s.assignments.forEach((a, i) => { a.color = i; });
    s.assignments.forEach(a => setBaseline(s, a.id));
    return s;
  }
  function nextColor(state) {
    const usedC = new Set(state.assignments.map(a => a.color));
    for (let i = 0; i < COLORS; i++) if (!usedC.has(i)) return i;
    return state.assignments.length % COLORS;
  }

  /* ---------- Shared chrome ---------- */
  const OWNER = 'Elle Pratt';
  const NAV = [
    ['index.html', 'Home'], ['breakdown.html', 'AI Planner'], ['new.html', 'New Assignment'],
    ['plan.html', 'Action Plan'], ['dashboard.html', 'Dashboard'], ['calendar.html', 'Calendar'],
    ['profile.html', 'Profile'], ['settings.html', 'Settings'],
  ];
  function chrome() {
    const page = document.body.dataset.page;
    const header = document.getElementById('site-header');
    if (header) header.innerHTML = `
      <div class="wrap header-inner">
        <a class="brand" href="index.html"><span class="seal" aria-hidden="true">§</span><span>Due Process</span></a>
        <button class="nav-toggle" aria-expanded="false" aria-controls="site-nav">Menu</button>
        <nav id="site-nav" aria-label="Main">${NAV.map(([href, label]) =>
          `<a href="${href}"${href === page ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
      </div>`;
    const tog = header?.querySelector('.nav-toggle');
    tog?.addEventListener('click', () => {
      const open = header.classList.toggle('open'); tog.setAttribute('aria-expanded', open);
    });
    const footer = document.getElementById('site-footer');
    if (footer) footer.innerHTML = `<div class="wrap footer-grid">
      <div><p><strong>Due Process</strong> — because knowing when it's due isn't knowing when to start.</p>
      <p class="muted small">Your plans stay in this browser (localStorage). Only what you type into the AI Planner or the study coach is sent to the AI to answer you. Estimates are starting assumptions; tune them in <a href="settings.html">Settings</a>.</p></div>
      <div class="footer-name"><p class="footer-owner">${OWNER}</p><p class="muted small">BMIS 235 Final Project · Gonzaga University · <a href="presentation.html">Presentation</a></p></div></div>`;
  }
  // When the visitor came from the presentation deck, show a way back to the slide.
  function deckBack() {
    let on = false;
    try {
      if (new URLSearchParams(location.search).get('from') === 'deck') sessionStorage.setItem('dueProcess.deck', '1');
      on = sessionStorage.getItem('dueProcess.deck') === '1';
    } catch (e) { /* storage blocked */ }
    if (!on || document.querySelector('.deck-back')) return;
    const a = document.createElement('a');
    a.className = 'deck-back'; a.href = 'presentation.html'; a.textContent = '← Back to presentation';
    document.body.appendChild(a);
  }
  document.addEventListener('DOMContentLoaded', deckBack);
  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
  }
  document.addEventListener('DOMContentLoaded', chrome);

  return { OWNER, monthHTML, monthsBetween, icsFile, googleCalURL, TYPES, DAYS, COLORS, iso, parse, addDays, today, diffDays, fmt, fmtShort, hrs, mins, esc, uid,
    defaults, load, save, reset, typeDef, classOf, estimate, makeSteps, stepsWithHours, progress,
    studyDays, busyHours, weekdayCapacity, capacity, bufferDays, schedule, priority, missedSteps, setBaseline,
    sessionsText, dayListHTML, newStep, averageWeight, fillBaselines, stepEditor, download, toICS, sampleState, nextColor, toast };
})();
