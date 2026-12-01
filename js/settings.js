(() => {
  let state = DP.load();
  const s = () => state.settings;
  const $ = id => document.getElementById(id);

  let timer;
  function persist() {
    DP.save(state);
    $('saved').textContent = '✓ Saved';
    clearTimeout(timer); timer = setTimeout(() => ($('saved').textContent = ''), 1500);
  }

  // Checkboxes & simple numbers
  ['earlyCompletion', 'excludeWeekends', 'weightInfluence'].forEach(k => {
    $(k).checked = !!s()[k];
    $(k).addEventListener('change', () => { s()[k] = $(k).checked; persist(); });
  });
  $('earlyDays').value = s().earlyDays;
  $('earlyDays').addEventListener('input', () => { s().earlyDays = Math.max(0, +$('earlyDays').value || 0); persist(); });

  // Multipliers (dot paths)
  document.querySelectorAll('[data-m]').forEach(el => {
    const path = el.dataset.m.split('.');
    const get = () => path.reduce((o, k) => o[k], s());
    el.value = get();
    el.addEventListener('input', () => {
      const v = +el.value; if (!(v > 0)) return;
      let o = s(); path.slice(0, -1).forEach(k => (o = o[k])); o[path[path.length - 1]] = v;
      persist();
    });
  });

  // Days off
  function renderOff() {
    const list = [...(s().daysOff || [])].sort();
    $('offList').innerHTML = list.length ? list.map(d => `<span class="badge" style="padding:4px 4px 4px 10px">${DP.fmt(d)}
      <button class="icon-btn" data-off="${d}" aria-label="Remove ${DP.fmt(d)}" type="button" style="padding:0 6px">✕</button></span>`).join('') : '<span class="muted small">None</span>';
  }
  $('addOff').addEventListener('click', () => {
    const d = $('dayOff').value; if (!d) return;
    s().daysOff = [...new Set([...(s().daysOff || []), d])];
    $('dayOff').value = ''; persist(); renderOff();
  });
  $('offList').addEventListener('click', e => {
    const b = e.target.closest('[data-off]'); if (!b) return;
    s().daysOff = s().daysOff.filter(d => d !== b.dataset.off); persist(); renderOff();
  });

  // Type hours
  function renderTypes() {
    $('types').innerHTML = `<thead><tr><th>Type</th><th class="num">Setup hrs</th><th class="num">Hrs per unit</th></tr></thead><tbody>` +
      Object.entries(DP.TYPES).map(([k, t]) => {
        const d = DP.typeDef(state, k);
        return `<tr><td>${t.label}<div class="small muted">per ${t.unit.replace(/s$/, '').replace('minutes', 'minute').replace('chapters', 'chapter')}</div></td>
          <td class="num"><input type="number" step="0.25" min="0" data-t="${k}" data-f="base" value="${d.base}" aria-label="${t.label} setup hours" style="width:90px"></td>
          <td class="num"><input type="number" step="0.05" min="0" data-t="${k}" data-f="per" value="${d.per}" aria-label="${t.label} hours per unit" style="width:90px"></td></tr>`;
      }).join('') + '</tbody>';
  }
  $('types').addEventListener('input', e => {
    const el = e.target; if (!el.dataset.t || el.value === '' || +el.value < 0) return;
    (s().typeOverrides[el.dataset.t] ||= {})[el.dataset.f] = +el.value;
    persist();
  });
  $('resetTypes').addEventListener('click', () => { s().typeOverrides = {}; persist(); renderTypes(); });

  // Data
  $('export').addEventListener('click', () => DP.download(`due-process-backup-${DP.today()}.json`, JSON.stringify(state, null, 2), 'application/json'));
  $('import').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !data.profile || !Array.isArray(data.assignments)) throw new Error('bad');
      if (!confirm('Replace your current data with this backup?')) return;
      localStorage.setItem('dueProcess.v1', JSON.stringify(data));
      DP.toast('Backup imported'); setTimeout(() => location.reload(), 600);
    } catch { alert("That file doesn't look like a Due Process backup."); }
    e.target.value = '';
  });
  $('sample').addEventListener('click', () => {
    if ((state.assignments.length || state.profile.classes.length) && !confirm('Replace your current profile and assignments with sample data?')) return;
    const smp = DP.sampleState(); smp.testing = state.testing; DP.save(smp);
    location.href = 'dashboard.html';
  });
  $('reset').addEventListener('click', () => {
    if (!confirm('Erase your profile, assignments, settings and testing notes from this browser?')) return;
    DP.reset(); location.reload();
  });

  renderOff(); renderTypes();
})();
