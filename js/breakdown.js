(() => {
  const $ = id => document.getElementById(id);
  const { esc, fmt, fmtShort, hrs, TYPES } = DP;
  let state = DP.load();
  const t0 = DP.today();

  /* ---------- Draft persistence (survives refresh) ---------- */
  const DKEY = 'dueProcess.aiDraft';
  const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DKEY)) || null; } catch { return null; } };
  const saveDraft = () => { try { localStorage.setItem(DKEY, JSON.stringify({ form: readForm(), plan })); } catch { /* ignore */ } };
  let plan = null;   // { summary, items[], tips[], source }
  let view = 'edit';

  /* ---------- Form setup ---------- */
  $('classId').innerHTML = state.profile.classes.map(c => `<option value="${esc(c.id)}">${esc(c.name || 'Untitled class')}</option>`).join('') + '<option value="">No class / other</option>';
  $('type').innerHTML = `<option value="auto">Let the planner decide</option>` + Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
  $('start').value = t0; $('start').min = t0;
  $('due').value = DP.addDays(t0, 14); $('due').min = t0;

  function readForm() {
    return {
      title: $('title').value.trim(), classId: $('classId').value, type: $('type').value,
      start: $('start').value || t0, due: $('due').value, weight: +$('weight').value || 0,
      directions: $('directions').value, notes: $('notes').value.trim(),
    };
  }
  function fillForm(f) {
    if (!f) return;
    $('title').value = f.title || ''; if ([...$('classId').options].some(o => o.value === f.classId)) $('classId').value = f.classId;
    $('type').value = f.type || 'auto'; if (f.start && f.start >= t0) $('start').value = f.start;
    if (f.due) $('due').value = f.due; $('weight').value = f.weight ?? 15;
    $('directions').value = f.directions || ''; $('notes').value = f.notes || '';
  }
  const counter = () => { $('counter').textContent = `${$('directions').value.length.toLocaleString()} / 20,000`; };
  $('directions').addEventListener('input', counter);
  $('form').addEventListener('input', () => { if (plan) saveDraft(); });

  /* ---------- AI status ---------- */
  DPAI.available().then(ok => {
    $('aiStatus').className = 'ai-status ' + (ok ? 'on' : 'off');
    $('aiStatus').textContent = ok ? 'AI connected' : 'AI not connected here: the offline planner will be used';
    if (!ok) $('goBtn').textContent = 'Build my plan';
  });

  /* ---------- File upload (txt, md, pdf, docx) ---------- */
  const loadScript = src => new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the file reader.'));
    document.head.appendChild(s);
  });
  async function readFile(file) {
    if (file.size > 10 * 1024 * 1024) throw new Error('That file is over 10 MB. Paste the directions instead.');
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf') || file.type === 'application/pdf') {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      const lib = window.pdfjsLib;
      lib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
        const tc = await (await pdf.getPage(i)).getTextContent();
        pages.push(tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join(''));
      }
      return pages.join('\n\n');
    }
    if (name.endsWith('.docx')) {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js');
      const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return r.value;
    }
    if (name.endsWith('.doc')) throw new Error('Old .doc files aren\'t supported. Save it as .docx or PDF, or paste the text.');
    return await file.text();
  }
  async function takeFile(file) {
    if (!file) return;
    $('fileMsg').textContent = `Reading ${file.name}…`;
    try {
      let text = (await readFile(file)).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!text) throw new Error('No text found. If it\'s a scanned PDF, paste the directions instead.');
      const cut = text.length > 20000;
      text = text.slice(0, 20000);
      $('directions').value = text; counter();
      if (!$('title').value) $('title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80);
      $('fileMsg').textContent = `Loaded ${file.name}${cut ? ' (trimmed to the first 20,000 characters)' : ''}. Review the text below, then build your plan.`;
    } catch (e) { $('fileMsg').textContent = e.message || 'Could not read that file.'; }
  }
  $('file').addEventListener('change', e => { takeFile(e.target.files[0]); e.target.value = ''; });
  const drop = $('drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', e => takeFile(e.dataTransfer.files[0]));

  $('sampleBtn').addEventListener('click', () => {
    const d = n => fmt(DP.addDays(t0, n), { month: 'long', day: 'numeric' });
    $('title').value = 'Business Ethics Research Paper';
    $('type').value = 'paper';
    $('due').value = DP.addDays(t0, 16);
    $('weight').value = 25;
    $('directions').value = `Research Paper: Ethics in the Workplace (25% of final grade)

Write an 8–10 page (double-spaced) research paper analyzing a real ethical dilemma faced by a company in the last five years. Explain what happened, evaluate the company's decision using two ethical frameworks from class, and recommend what the company should do next.

Requirements:
- At least 6 credible sources, including 3 peer-reviewed journal articles
- APA 7th edition formatting and citations
- Clear thesis statement in the introduction

Deliverables:
1. Topic proposal (one paragraph + research question) due ${d(3)}
2. Annotated bibliography (6 sources) due ${d(7)}
3. Rough draft for in-class peer review due ${d(11)}
4. Final paper submitted on Canvas by 11:59 pm on ${d(16)}

Grading: thesis & argument 30%, use of frameworks 25%, research & sources 20%, organization 15%, mechanics & APA 10%.`;
    counter();
    $('fileMsg').textContent = 'Example loaded. Press “Build my plan” to see the breakdown.';
  });

  /* ---------- Availability (free study hours per day after existing plans) ---------- */
  function availability(start, due) {
    const sch = DP.schedule(state), out = [];
    for (let d = start; d <= due && out.length < 60; d = DP.addDays(d, 1)) {
      const used = sch.daily[d]?.total || 0;
      out.push({ date: d, hours: Math.max(0, Math.round((DP.capacity(state, d) - used) * 4) / 4) });
    }
    return out;
  }

  /* ---------- Offline planner (heuristic, no AI) ---------- */
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function findDate(s) {
    let m = s.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    let mo, day, yr;
    m = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?/i);
    if (m) { mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; day = +m[2]; yr = m[3] && +m[3]; }
    else if ((m = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) { mo = +m[1]; day = +m[2]; yr = m[3] && (+m[3] < 100 ? 2000 + +m[3] : +m[3]); }
    if (!mo || mo > 12 || !day || day > 31) return null;
    const y0 = +t0.slice(0, 4);
    let iso = `${yr || y0}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (!yr && DP.diffDays(iso, t0) > 60) iso = `${y0 + 1}${iso.slice(4)}`;
    return iso;
  }
  function guessType(t) {
    if (/\b(exam|midterm|final exam|quiz|test)\b/.test(t)) return 'exam';
    if (/\b(presentation|slides|speech|pitch)\b/.test(t) && !/\bpaper\b/.test(t)) return 'presentation';
    if (/\blab report\b/.test(t)) return 'lab';
    if (/\b(research paper|sources|citations?|bibliography|literature review)\b/.test(t)) return 'paper';
    if (/\b(essay|reflection|paper|memo)\b/.test(t)) return 'essay';
    if (/\b(problem set|problems|homework|exercises)\b/.test(t)) return 'homework';
    if (/\b(reading|chapter|response)\b/.test(t)) return 'reading';
    return 'project';
  }
  const DELIVS = [
    [/\bproposal\b/, 'Submit topic proposal', 'planning', 1],
    [/annotated bibliography|\bbibliography\b|works cited list/, 'Submit annotated bibliography', 'research', 2],
    [/\boutline\b/, 'Submit outline', 'planning', 3],
    [/\b(rough|first) draft\b|\bdraft\b/, 'Submit rough draft', 'writing', 4],
    [/peer review/, 'Complete peer review', 'revising', 5],
    [/\b(present|presentation)\b/, 'Give presentation', 'presenting', 6],
  ];
  function offlinePlan(f) {
    const text = f.directions, t = text.toLowerCase();
    const type = f.type !== 'auto' ? f.type : guessType(t + ' ' + f.title.toLowerCase());
    // Size
    let size = TYPES[type].size, m;
    if ((m = t.match(/(\d+)\s*(?:-|–|to)\s*(\d+)\s*(?:double[- ]spaced\s+|single[- ]spaced\s+)?pages?/))) size = Math.round((+m[1] + +m[2]) / 2);
    else if ((m = t.match(/(\d+)\s*(?:double[- ]spaced\s+|single[- ]spaced\s+)?pages?/))) size = +m[1];
    else if ((m = t.match(/(\d[\d,]{2,})\s*words?/))) size = Math.max(1, Math.round(+m[1].replace(/,/g, '') / 275));
    if (type === 'presentation' && (m = t.match(/(\d+)\s*(?:-|–|to)?\s*(\d+)?\s*min(?:ute)?s?/))) size = +(m[2] || m[1]);
    if (/single[- ]spaced/.test(t) && ['paper', 'essay', 'lab'].includes(type)) size *= 2;
    const research = /research|sources|cite|citation|bibliograph|peer[- ]reviewed|scholarly/.test(t);
    const draft = { type, size, weight: f.weight, difficulty: 'moderate', research, classId: f.classId, steps: DP.makeSteps(type) };
    const est = DP.estimate(state, draft).hours;
    const items = DP.makeSteps(type).map(s => ({ title: s.name, description: '', minutes: Math.max(15, Math.round(est * s.weight * 60 / 5) * 5), date: null, deliverable: false, category: 'other', order: 0 }));

    // Deliverables mentioned in the directions (with dates when given)
    const sentences = text.split(/\n+|(?<=[.;])\s+/);
    const found = [];
    for (const [re, title, cat, order] of DELIVS) {
      const sent = sentences.find(s => re.test(s.toLowerCase()) && /(due|submit|turn in|upload|bring|present|by\s)/i.test(s));
      if (!sent || found.some(x => x.title === title)) continue;
      const date = findDate(sent);
      found.push({ title, description: sent.replace(/^\s*[-*\d.)]+\s*/, '').trim().slice(0, 200), minutes: title === 'Give presentation' ? 30 : 20, date: date && date >= f.start && date <= f.due ? date : null, deliverable: true, category: cat, order, fixed: Boolean(date) });
    }
    // Insert deliverables after the step that naturally precedes them
    const anchors = { 1: /topic|angle|brainstorm|scope/i, 2: /source|research|gather/i, 3: /outline/i, 4: /draft|build|core/i, 5: /draft|build|core/i, 6: /rehearse|run-through|polish/i };
    found.sort((a, b) => a.order - b.order).forEach(d => {
      let idx = -1;
      items.forEach((it, i) => { if (!it.deliverable && anchors[d.order].test(it.title)) idx = i; });
      if (d.order === 5) idx = items.findIndex(it => it.title === 'Submit rough draft');
      items.splice(idx >= 0 ? idx + 1 : items.length - 1, 0, d);
    });
    // Final submission
    const last = items[items.length - 1];
    if (!/submit/i.test(last.title) || !last.deliverable) items.push({ title: type === 'exam' ? 'Take the exam' : 'Submit the final version', description: 'Double-check the requirements and submit.', minutes: type === 'exam' ? 60 : 15, date: f.due, deliverable: true, category: 'submitting', fixed: true });

    // Tips from the directions
    const tips = [];
    if ((m = t.match(/(\d+)\s+(?:credible\s+|scholarly\s+|academic\s+|peer[- ]reviewed\s+)?sources/))) tips.push(`You need at least ${m[1]} sources. Save each one with its citation as you find it, so the bibliography isn't a last-minute job.`);
    if ((m = t.match(/\b(apa|mla|chicago)\b/))) tips.push(`Format in ${m[1].toUpperCase()} from the first draft; fixing citations at the end takes longer than it seems.`);
    if (/rubric|grading|graded on|points/.test(t)) tips.push('Turn the rubric into a checklist and review your draft against it before submitting.');
    if (/group|team|partner/.test(t)) tips.push('Assign owners for each part at the first meeting and set an internal deadline two days before the real one.');
    if (found.some(d => d.fixed)) tips.push('Checkpoint dates from the directions are locked in as deliverables. Work before each one is scheduled to finish on time.');
    tips.push('Do the hardest step when you have the most energy, and keep sessions short and focused.');

    return { summary: `${TYPES[type].label}${size ? ` (${size} ${TYPES[type].unit})` : ''}, planned from the directions you provided${found.length ? ` with ${found.length} checkpoint deliverable${found.length > 1 ? 's' : ''}` : ''}.`, items, tips: tips.slice(0, 4), source: 'offline', type };
  }

  /* ---------- Fit dates to the student's real availability (uses the Due Process scheduler) ---------- */
  function fitToSchedule(f) {
    const inc = plan.items.filter(i => i.include);
    if (!inc.length) return;
    const st = JSON.parse(JSON.stringify(state));
    const a = {
      id: '__ai', title: f.title || 'Draft', classId: f.classId, type: TYPES[plan.type] ? plan.type : 'project', due: f.due, size: 0,
      weight: f.weight, difficulty: 'moderate', research: false, color: 0, created: t0,
      startAfter: f.start > t0 ? f.start : null,
      steps: inc.map(it => ({ id: it.id, name: it.title, weight: 0, minutes: it.minutes, by: it.deliverable && it.fixed && it.date ? it.date : null, done: false })),
    };
    st.assignments.push(a);
    const sch = DP.schedule(st), p = sch.plans.__ai;
    if (!p || p.status !== 'active') return;
    // Free time per day once the student's other assignments are scheduled around this one.
    plan.free = {};
    for (let d = f.start < t0 ? t0 : f.start; d <= f.due; d = DP.addDays(d, 1)) {
      const others = (sch.daily[d]?.total || 0) - (p.alloc[d] || 0);
      plan.free[d] = Math.max(0, Math.round((sch.cap(d) - others) * 4) / 4);
    }
    // Items that span several days become one part per day, so the to-do list is accurate.
    const out = [];
    plan.items.forEach(it => {
      const k = inc.indexOf(it);
      if (k < 0) { out.push(it); return; }
      const sa = p.stepAlloc[k] || {}, ds = Object.keys(sa).sort();
      if (ds.length <= 1) { if (ds[0]) it.date = ds[0]; out.push(it); return; }
      const base = it.title.replace(/ \(part \d+ of \d+\)$/, '');
      ds.forEach((d, j) => out.push({ ...it, id: j === ds.length - 1 ? it.id : DP.uid(), title: `${base} (part ${j + 1} of ${ds.length})`,
        minutes: Math.max(5, Math.round(sa[d] * 60 / 5) * 5), date: d, deliverable: j === ds.length - 1 && it.deliverable, fixed: j === ds.length - 1 && it.fixed }));
    });
    plan.items = out;
    plan.overflow = p.shortfall;
  }
  const freeMap = f => plan.free || Object.fromEntries(availability(t0, f.due > t0 ? f.due : t0).map(a => [a.date, a.hours]));

  /* ---------- Build the plan ---------- */
  async function build(useAI) {
    const f = readForm();
    $('formError').textContent = '';
    if (f.directions.trim().length < 20) { $('formError').textContent = 'Paste or upload the assignment directions first (at least a sentence or two).'; $('directions').focus(); return; }
    if (!f.due) { $('formError').textContent = 'Choose a due date.'; $('due').focus(); return; }
    if (f.due < t0) { $('formError').textContent = 'The due date has already passed.'; $('due').focus(); return; }
    if (f.start > f.due) { $('formError').textContent = 'The start date is after the due date.'; $('start').focus(); return; }
    if (!f.title) $('title').value = f.title = 'Untitled assignment';

    $('goBtn').disabled = $('offlineBtn').disabled = true;
    $('busy').innerHTML = useAI ? '<span class="spinner" aria-hidden="true"></span> Reading the directions and building your plan… (about 10–30 seconds)' : 'Building your plan…';
    let result, note = '';
    try {
      if (useAI && await DPAI.available()) {
        try {
          const cls = DP.classOf(state, f.classId);
          result = await DPAI.post('api/breakdown', {
            title: f.title, className: cls?.name || '', type: f.type === 'auto' ? '' : TYPES[f.type].label,
            directions: f.directions, notes: f.notes, today: t0, start: f.start, due: f.due,
            bufferDays: DP.bufferDays(state), availability: availability(f.start, f.due),
          }, 90000);
          result.type = f.type !== 'auto' ? f.type : guessType((f.directions + ' ' + f.title).toLowerCase());
        } catch (e) {
          note = `AI couldn't build this one (${e.message}). Here's the offline planner's version instead.`;
          result = offlinePlan(f);
        }
      } else {
        if (useAI) note = 'AI isn\'t connected on this copy of the site, so the offline planner built this. On the Cloudflare version, AI reads the directions in detail.';
        result = offlinePlan(f);
      }
      plan = {
        ...result,
        items: result.items.map(it => ({ id: DP.uid(), include: true, done: false, fixed: Boolean(it.fixed || (result.source === 'ai' && it.deliverable)), ...it })),
      };
      if (result.source === 'offline') fitToSchedule(f);
      plan.items.forEach(it => { if (!it.date) it.date = f.due; });
      plan.note = note;
      if (result.source !== 'offline') delete plan.free;
      saveDraft(); renderResult(); setView('edit');
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('s2').setAttribute('tabindex', '-1'); $('s2').focus({ preventScroll: true });
    } finally {
      $('goBtn').disabled = $('offlineBtn').disabled = false; $('busy').textContent = '';
    }
  }
  $('form').addEventListener('submit', e => { e.preventDefault(); build(true); });
  $('offlineBtn').addEventListener('click', () => build(false));

  /* ---------- Render ---------- */
  const included = () => plan.items.filter(i => i.include);
  function renderResult() {
    if (!plan) { $('result').hidden = true; return; }
    $('result').hidden = false;
    const f = readForm(), inc = included();
    const total = inc.reduce((t, i) => t + (+i.minutes || 0), 0) / 60;
    const days = new Set(inc.map(i => i.date)).size;
    const first = inc.map(i => i.date).sort()[0];
    $('sourceBadge').textContent = plan.source === 'ai' ? 'Built with AI' : 'Offline planner';
    $('sourceBadge').className = 'badge ' + (plan.source === 'ai' ? 'p1' : 'p2');
    $('summary').textContent = plan.summary || '';
    $('stats').innerHTML = `
      <div class="stat"><div class="k">Total time</div><div class="v">${hrs(total)}</div></div>
      <div class="stat"><div class="k">Start</div><div class="v">${first ? fmtShort(first) : '—'}</div></div>
      <div class="stat"><div class="k">Work days</div><div class="v">${days}</div></div>
      <div class="stat"><div class="k">Deliverables</div><div class="v">${inc.filter(i => i.deliverable).length}</div></div>
      <div class="stat"><div class="k">Due</div><div class="v">${fmtShort(f.due)}</div></div>`;
    renderWarnings();
    renderItems();
    $('tipsWrap').innerHTML = plan.tips?.length ? `<h3>Tips for this assignment</h3><ul class="tips">${plan.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    if (view === 'todo') renderTodo();
    if (view === 'cal') renderCal();
  }

  function renderWarnings() {
    const f = readForm(), inc = included(), w = [];
    if (plan.note) w.push(['info', 'Heads up', esc(plan.note)]);
    const late = inc.filter(i => i.date > f.due);
    if (late.length) w.push(['bad', 'After the due date', `${late.map(i => esc(i.title)).join(', ')} ${late.length > 1 ? 'are' : 'is'} scheduled after ${fmt(f.due)}.`]);
    const early = inc.filter(i => i.date < t0);
    if (early.length) w.push(['warn', 'Dates in the past', `${early.map(i => esc(i.title)).join(', ')} ${early.length > 1 ? 'have' : 'has'} a date that already passed.`]);
    // Day load vs availability
    const av = freeMap(f);
    const load = {};
    inc.forEach(i => { load[i.date] = (load[i.date] || 0) + (+i.minutes || 0) / 60; });
    const over = Object.entries(load).filter(([d, h]) => av[d] !== undefined && h > av[d] + 0.01).sort();
    if (over.length) w.push(['warn', 'Busy days', `${over.map(([d, h]) => `${fmt(d)} (${hrs(h)} planned, ${hrs(av[d])} free after your other assignments)`).join('; ')}. ` +
      (plan.free ? 'Even fitted to your schedule, the checkpoint dates and your other deadlines don\'t leave enough time on these days. Start sooner, add study hours in your <a href="profile.html">Profile</a>, or trim the scope.' : 'Use <em>Fit to my schedule</em> or move items.')]);
    $('planWarnings').innerHTML = w.map(([k, t, b]) => `<div class="notice ${k}"><strong>${t}</strong>${b}</div>`).join('');
  }

  function renderItems(focus) {
    const f = readForm();
    $('items').innerHTML = plan.items.map((it, i) => `
      <li data-i="${i}" class="${it.include ? '' : 'excluded'}">
        <input type="checkbox" class="inc" data-k="include" ${it.include ? 'checked' : ''} aria-label="Include “${esc(it.title)}”">
        <div class="item-main">
          <input type="text" data-k="title" value="${esc(it.title)}" aria-label="Item ${i + 1} name" placeholder="What needs to happen">
          <div class="item-row">
            <label><input type="checkbox" data-k="deliverable" ${it.deliverable ? 'checked' : ''}> Deliverable</label>
            <label>Minutes <input type="number" min="5" max="600" step="5" data-k="minutes" value="${it.minutes}"></label>
            <label>Day <input type="date" data-k="date" value="${it.date || ''}" min="${t0}" max="${f.due}"></label>
            ${it.category && it.category !== 'other' ? `<span class="cat">${esc(it.category)}</span>` : ''}
          </div>
          <textarea class="item-desc" data-k="description" rows="1" placeholder="Notes (optional)" aria-label="Item ${i + 1} notes">${esc(it.description || '')}</textarea>
        </div>
        <div class="item-btns">
          <button type="button" class="icon-btn" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="icon-btn" data-act="down" aria-label="Move down" ${i === plan.items.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="icon-btn" data-act="del" aria-label="Delete “${esc(it.title)}”">✕</button>
        </div>
      </li>`).join('');
    if (focus != null) $('items').querySelector(`[data-i="${focus}"] [data-k=title]`)?.focus();
  }

  $('items').addEventListener('input', e => {
    const li = e.target.closest('[data-i]'), k = e.target.dataset.k; if (!li || !k) return;
    const it = plan.items[+li.dataset.i];
    if (k === 'include' || k === 'deliverable') { it[k] = e.target.checked; if (k === 'include') li.classList.toggle('excluded', !it.include); }
    else if (k === 'minutes') it.minutes = Math.max(5, Math.min(600, +e.target.value || 5));
    else if (k === 'date') { it.date = e.target.value || it.date; it.fixed = true; }
    else it[k] = e.target.value;
    saveDraft();
    if (k !== 'title' && k !== 'description') { renderWarningsAndStats(); }
  });
  function renderWarningsAndStats() {
    const keep = document.activeElement;
    const savedItems = $('items');
    // re-render the summary pieces without touching the item editor
    const f = readForm(), inc = included();
    const total = inc.reduce((t, i) => t + (+i.minutes || 0), 0) / 60;
    $('stats').querySelectorAll('.v')[0].textContent = hrs(total);
    $('stats').querySelectorAll('.v')[1].textContent = inc.length ? fmtShort(inc.map(i => i.date).sort()[0]) : '—';
    $('stats').querySelectorAll('.v')[2].textContent = new Set(inc.map(i => i.date)).size;
    $('stats').querySelectorAll('.v')[3].textContent = inc.filter(i => i.deliverable).length;
    renderWarnings();
    if (keep && savedItems.contains(keep)) keep.focus();
    void f;
  }
  $('items').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const i = +b.closest('[data-i]').dataset.i, act = b.dataset.act;
    if (act === 'del') { plan.items.splice(i, 1); saveDraft(); renderResult(); $('items').querySelector(`[data-i="${Math.min(i, plan.items.length - 1)}"] [data-k=title]`)?.focus(); return; }
    const j = act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= plan.items.length) return;
    [plan.items[i], plan.items[j]] = [plan.items[j], plan.items[i]];
    saveDraft(); renderItems();
    $('items').querySelector(`[data-i="${j}"] [data-act="${act}"]:not([disabled])`)?.focus();
  });
  $('addItem').addEventListener('click', () => {
    const f = readForm();
    const lastDate = included().map(i => i.date).sort().pop() || f.start;
    plan.items.push({ id: DP.uid(), title: '', description: '', minutes: 60, date: lastDate > f.due ? f.due : lastDate, deliverable: false, category: 'other', include: true, done: false, fixed: false });
    saveDraft(); renderResult(); renderItems(plan.items.length - 1);
  });
  $('fitBtn').addEventListener('click', () => {
    fitToSchedule(readForm()); saveDraft(); renderResult();
    DP.toast(plan.overflow > 0 ? `Re-spaced. About ${hrs(plan.overflow)} doesn't fit your free time.` : 'Re-spaced around your free time');
  });
  $('sortBtn').addEventListener('click', () => {
    plan.items.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.deliverable - b.deliverable));
    saveDraft(); renderItems(); DP.toast('Sorted by day');
  });

  /* ---------- Views ---------- */
  function setView(v) {
    view = v;
    document.querySelectorAll('.tabs [role=tab]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.view === v)));
    $('view-edit').hidden = v !== 'edit'; $('view-todo').hidden = v !== 'todo'; $('view-cal').hidden = v !== 'cal';
    if (v === 'todo') renderTodo();
    if (v === 'cal') renderCal();
  }
  document.querySelector('.tabs').addEventListener('click', e => { const t = e.target.closest('[role=tab]'); if (t) setView(t.dataset.view); });
  document.querySelector('.tabs').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = [...document.querySelectorAll('.tabs [role=tab]')], i = tabs.indexOf(document.activeElement);
    const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]; n.focus(); setView(n.dataset.view);
  });

  function byDate() {
    const g = {};
    included().forEach(it => (g[it.date] ||= []).push(it));
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  }
  function renderTodo() {
    const f = readForm(), groups = byDate();
    $('view-todo').innerHTML = groups.length ? groups.map(([d, list]) => `
      <div class="todo-day">
        <h3><span>${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })}${d === t0 ? ' · Today' : ''}</span><span class="muted">${hrs(list.reduce((t, i) => t + i.minutes, 0) / 60)}</span></h3>
        <ul class="todo-list">${list.map(it => `
          <li class="${it.done ? 'done' : ''}">
            <input type="checkbox" data-done="${esc(it.id)}" ${it.done ? 'checked' : ''} aria-label="Mark “${esc(it.title)}” done">
            <div><span class="t">${esc(it.title || 'Untitled')}</span>${it.deliverable ? '<span class="tag-deliv">Deliverable</span>' : ''}
              ${it.description ? `<div class="small muted">${esc(it.description)}</div>` : ''}
              <a class="gcal" href="${DP.googleCalURL(d, `${it.deliverable ? 'DELIVERABLE: ' : ''}${it.title} (${it.minutes} min)`, `${f.title}\n${it.description || ''}`)}" target="_blank" rel="noopener noreferrer">Add to Google Calendar ↗</a></div>
            <span class="h">${it.minutes} min</span>
          </li>`).join('')}</ul>
      </div>`).join('') + `<p class="small muted">Due: <strong>${fmt(f.due, { weekday: 'long', month: 'long', day: 'numeric' })}</strong></p>`
      : '<div class="empty">No items included.</div>';
  }
  $('view-todo').addEventListener('change', e => {
    const id = e.target.dataset.done; if (!id) return;
    const it = plan.items.find(x => x.id === id); it.done = e.target.checked;
    e.target.closest('li').classList.toggle('done', it.done); saveDraft();
  });

  function renderCal() {
    const f = readForm(), inc = included();
    const startD = [f.start, ...inc.map(i => i.date)].sort()[0];
    const load = {};
    inc.forEach(i => (load[i.date] ||= []).push(i));
    const av = freeMap(f);
    $('view-cal').innerHTML = DP.monthsBetween(startD, f.due).map(([y, m]) => DP.monthHTML(y, m, d => {
      const list = load[d] || [];
      const h = list.reduce((t, i) => t + i.minutes, 0) / 60;
      const over = av[d] !== undefined && h > av[d] + 0.01;
      return list.map(it => `<span class="ev${it.deliverable ? ' deliv' : ''}${over ? ' over' : ''}" title="${esc(it.title)} · ${it.minutes} min">${esc(it.title || 'Untitled')}</span>`).join('') +
        (d === f.due ? `<span class="ev due" title="Due">Due: ${esc(f.title)}</span>` : '') +
        (h ? `<span class="day-hours">${hrs(h)}${av[d] !== undefined ? ` / ${hrs(av[d])} free` : ''}</span>` : '');
    })).join('') + '<p class="small muted">Bold items are deliverables. A red outline means that day has more planned than your free time.</p>';
  }

  /* ---------- Actions ---------- */
  function todoText() {
    const f = readForm();
    const lines = [`${f.title}: due ${fmt(f.due)}`, ''];
    byDate().forEach(([d, list]) => {
      lines.push(fmt(d, { weekday: 'long', month: 'short', day: 'numeric' }));
      list.forEach(it => lines.push(`  [${it.done ? 'x' : ' '}] ${it.title}${it.deliverable ? ' (DELIVERABLE)' : ''}: ${it.minutes} min`));
    });
    return lines.join('\n');
  }
  $('copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(todoText()); DP.toast('To-do list copied'); }
    catch { DP.download('todo.txt', todoText()); }
  });
  $('icsBtn').addEventListener('click', () => {
    const f = readForm();
    const events = included().map(it => ({ uid: `${it.id}-${it.date}`, date: it.date, summary: `${it.deliverable ? 'DELIVERABLE: ' : ''}${it.title} (${it.minutes} min)`, description: `${f.title}\n${it.description || ''}` }));
    events.push({ uid: `due-${f.due}-${f.title.length}`, date: f.due, summary: `DUE: ${f.title}`, description: plan.summary || '' });
    DP.download(`${(f.title || 'plan').replace(/[^\w-]+/g, '_')}.ics`, DP.icsFile(events), 'text/calendar');
  });
  $('printBtn').addEventListener('click', () => { setView('todo'); setTimeout(() => window.print(), 50); });
  $('askBtn').addEventListener('click', () => {
    const f = readForm();
    DPAI.openChat(`I'm planning "${f.title}" (due ${f.due}). My plan: ${included().map(i => `${i.title} ${i.minutes}min on ${i.date}`).join('; ')}. Does this look realistic? What would you change?`);
  });
  $('clearBtn').addEventListener('click', () => {
    if (!confirm('Clear this plan and the directions?')) return;
    plan = null; try { localStorage.removeItem(DKEY); } catch { /* ignore */ }
    $('form').reset(); $('start').value = t0; $('due').value = DP.addDays(t0, 14); counter(); renderResult(); $('title').focus();
  });
  $('saveBtn').addEventListener('click', () => {
    const f = readForm(), inc = included();
    if (!inc.length) { DP.toast('Include at least one item'); return; }
    state = DP.load();
    const type = TYPES[plan.type] ? plan.type : 'project';
    const ordered = [...inc].sort((a, b) => a.date.localeCompare(b.date));
    const a = {
      id: DP.uid(), title: f.title || 'Untitled assignment', classId: f.classId, type, due: f.due, size: 0,
      weight: f.weight, difficulty: 'moderate', research: false, color: DP.nextColor(state), created: t0,
      notes: [plan.summary, ...(plan.tips || []).map(t => '• ' + t)].filter(Boolean).join('\n'),
      startAfter: f.start > t0 ? f.start : null, customSteps: true, fromAI: plan.source,
      steps: ordered.map(it => ({ ...DP.newStep(it.title || 'Untitled step', 0), minutes: it.minutes, by: it.date, deliverable: it.deliverable, done: it.done })),
    };
    state.assignments.push(a);
    DP.setBaseline(state, a.id);
    DP.save(state);
    location.href = 'plan.html?id=' + encodeURIComponent(a.id);
  });

  /* ---------- Restore a saved draft ---------- */
  const draft = loadDraft();
  if (draft?.plan) { fillForm(draft.form); plan = draft.plan; renderResult(); }
  counter();
})();
