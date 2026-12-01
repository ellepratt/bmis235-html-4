(() => {
  let state = DP.load();
  const p = () => state.profile;
  const $ = id => document.getElementById(id);
  const { DAYS, esc } = DP;
  const order = [1, 2, 3, 4, 5, 6, 0]; // Mon-first

  let savedTimer;
  function persist() {
    DP.save(state);
    $('saved').textContent = '✓ Saved';
    clearTimeout(savedTimer); savedTimer = setTimeout(() => ($('saved').textContent = ''), 1500);
    renderWeek();
  }

  const dayPicker = (name, selected) => order.map(d =>
    `<label><input type="checkbox" name="${name}" value="${d}" ${selected.includes(d) ? 'checked' : ''}><span>${DAYS[d]}</span></label>`).join('');

  // Simple fields
  document.querySelectorAll('[data-p]').forEach(el => {
    el.value = p()[el.dataset.p];
    el.addEventListener('input', () => {
      const k = el.dataset.p;
      p()[k] = el.type === 'number' || el.tagName === 'SELECT' && k !== 'name' ? +el.value : el.value;
      persist();
    });
  });

  // Study days
  $('studyDays').innerHTML = dayPicker('studyDay', p().studyDays);
  $('studyDays').addEventListener('change', () => {
    p().studyDays = [...$('studyDays').querySelectorAll('input:checked')].map(i => +i.value);
    persist();
  });

  // Classes
  function renderClasses() {
    const list = p().classes;
    $('classes').innerHTML = list.length ? list.map((c, i) => `
      <div class="rep" data-i="${i}">
        <button class="icon-btn" data-del aria-label="Remove ${esc(c.name || 'class')}" type="button">✕</button>
        <div class="row">
          <div class="field"><label for="cn${i}">Class name</label><input type="text" id="cn${i}" data-k="name" value="${esc(c.name)}" placeholder="e.g. Intermediate Finance"></div>
          <div class="field"><label for="cd${i}">Difficulty for you</label>
            <select id="cd${i}" data-k="difficulty">
              <option value="1" ${c.difficulty == 1 ? 'selected' : ''}>Easier</option>
              <option value="2" ${c.difficulty == 2 ? 'selected' : ''}>Average</option>
              <option value="3" ${c.difficulty == 3 ? 'selected' : ''}>Harder</option>
            </select></div>
        </div>
        <div class="row">
          <div class="field"><span style="display:block;font-weight:600;font-size:.9rem;margin-bottom:6px">Meets on</span>
            <div class="daypicker" data-days>${dayPicker('cm' + i, c.meetDays || [])}</div></div>
          <div class="field" style="max-width:180px"><label for="ch${i}">Hours per meeting</label>
            <input type="number" id="ch${i}" data-k="meetHours" min="0" max="8" step="0.25" value="${c.meetHours ?? 1.25}"></div>
        </div>
      </div>`).join('') : `<div class="empty">No classes yet. Add the classes you're taking this term.</div>`;
  }
  function wireRep(container, key) {
    container.addEventListener('input', e => {
      const rep = e.target.closest('.rep'); if (!rep) return;
      const item = p()[key][+rep.dataset.i];
      if (e.target.dataset.k) {
        const k = e.target.dataset.k;
        item[k] = k === 'name' || k === 'label' ? e.target.value : +e.target.value;
      } else if (e.target.closest('[data-days]')) {
        const daysKey = key === 'classes' ? 'meetDays' : 'days';
        item[daysKey] = [...e.target.closest('[data-days]').querySelectorAll('input:checked')].map(i => +i.value);
      }
      persist();
    });
    container.addEventListener('click', e => {
      if (!e.target.closest('[data-del]')) return;
      const i = +e.target.closest('.rep').dataset.i;
      const item = p()[key][i];
      if (key === 'classes' && state.assignments.some(a => a.classId === item.id) &&
        !confirm(`Some assignments use ${item.name}. Remove the class anyway?`)) return;
      p()[key].splice(i, 1);
      persist(); key === 'classes' ? renderClasses() : renderCommits();
    });
  }
  $('addClass').addEventListener('click', () => {
    p().classes.push({ id: DP.uid(), name: '', difficulty: 2, meetDays: [], meetHours: 1.25 });
    persist(); renderClasses();
    $('cn' + (p().classes.length - 1)).focus();
  });

  // Commitments
  function renderCommits() {
    const list = p().commitments;
    $('commitments').innerHTML = list.length ? list.map((c, i) => `
      <div class="rep" data-i="${i}">
        <button class="icon-btn" data-del aria-label="Remove ${esc(c.label || 'commitment')}" type="button">✕</button>
        <div class="row">
          <div class="field"><label for="ml${i}">What is it?</label><input type="text" id="ml${i}" data-k="label" value="${esc(c.label)}" placeholder="e.g. Campus job"></div>
          <div class="field" style="max-width:180px"><label for="mh${i}">Hours that day</label>
            <input type="number" id="mh${i}" data-k="hours" min="0" max="16" step="0.5" value="${c.hours ?? 2}"></div>
        </div>
        <div class="field"><span style="display:block;font-weight:600;font-size:.9rem;margin-bottom:6px">Days</span>
          <div class="daypicker" data-days>${dayPicker('md' + i, c.days || [])}</div></div>
      </div>`).join('') : `<div class="empty">No regular commitments added.</div>`;
  }
  $('addCommit').addEventListener('click', () => {
    p().commitments.push({ id: DP.uid(), label: '', days: [], hours: 2 });
    persist(); renderCommits();
    $('ml' + (p().commitments.length - 1)).focus();
  });

  function renderWeek() {
    const caps = order.map(d => DP.weekdayCapacity(state, d));
    const busy = order.map(d => DP.busyHours(state, d));
    const total = caps.reduce((a, b) => a + b, 0);
    $('week').innerHTML = `
      <thead><tr><th></th>${order.map(d => `<th class="num">${DAYS[d]}</th>`).join('')}<th class="num">Week</th></tr></thead>
      <tbody>
        <tr><td class="muted">Busy</td>${busy.map(b => `<td class="num muted">${b ? b : '–'}</td>`).join('')}<td></td></tr>
        <tr><td><strong>Study</strong></td>${caps.map(c => `<td class="num"><strong>${c ? c : '–'}</strong></td>`).join('')}<td class="num"><strong>${total}</strong></td></tr>
      </tbody>`;
  }

  wireRep($('classes'), 'classes');
  wireRep($('commitments'), 'commitments');
  renderClasses(); renderCommits(); renderWeek();
})();
