/* Due Process — AI client + study coach chat widget.
   Talks to /api/* on the Cloudflare deployment. When AI isn't reachable
   (GitHub Pages, opened as a local file, quota used up), it falls back to
   built-in offline helpers so every feature still works. */
const DPAI = (() => {
  const { esc } = DP;
  let healthPromise = null;

  function available() {
    healthPromise ??= fetch('api/health', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { ai: false }))
      .then(j => Boolean(j && j.ai))
      .catch(() => false);
    return healthPromise;
  }

  async function post(path, body, timeoutMs = 60000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
      let j = {};
      try { j = await r.json(); } catch { /* not JSON */ }
      if (!r.ok) { const e = new Error(j.error || `Request failed (${r.status}).`); e.code = j.code; e.status = r.status; throw e; }
      return j;
    } catch (e) {
      if (e.name === 'AbortError') { const t = new Error('The AI took too long to answer. Try again.'); t.code = 'timeout'; throw t; }
      throw e;
    } finally { clearTimeout(timer); }
  }

  /* ---------- Context about the student's plans (for personalized advice) ---------- */
  function context() {
    const st = DP.load(), sch = DP.schedule(st), t0 = sch.t0, p = st.profile;
    const lines = [`Today is ${DP.fmt(t0, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${t0}).`];
    lines.push(`Study limit: ${p.studyHours} h/day; study days: ${DP.studyDays(st).map(d => DP.DAYS[d]).join(', ') || 'none set'}; completion buffer: ${DP.bufferDays(st)} day(s); preferred session: ${p.sessionLength} min.`);
    if (p.classes.length) lines.push(`Classes: ${p.classes.map(c => `${c.name || 'Untitled'} (${['', 'easier', 'average', 'harder'][c.difficulty] || 'average'})`).join('; ')}.`);
    const plans = Object.values(sch.plans);
    if (!plans.length) lines.push('No assignments saved in Due Process yet.');
    plans.sort((a, b) => a.a.due.localeCompare(b.a.due)).forEach(pl => {
      const a = pl.a, cls = DP.classOf(st, a.classId), prog = Math.round(DP.progress(st, a) * 100);
      const next = pl.steps.find(s => !s.done);
      let line = `- ${a.title}${cls ? ` [${cls.name}]` : ''}: ${DP.TYPES[a.type]?.label || a.type}, due ${a.due}, ${a.weight}% of grade, ${prog}% done, ${DP.hrs(pl.remaining)} left`;
      if (pl.status === 'active') line += `, recommended start ${pl.start}, finish by ${pl.finish}`;
      if (pl.status === 'pastdue') line += ', PAST DUE';
      if (next && pl.status === 'active') line += `; next step: "${next.name}" (by ${pl.stepDates[next.i] || '?'})`;
      const missed = DP.missedSteps(a, t0).length;
      if (missed) line += `; ${missed} milestone(s) behind`;
      lines.push(line);
    });
    const today = plans.filter(pl => pl.alloc[t0] > 0);
    if (today.length) lines.push(`Scheduled today: ${today.map(pl => `${pl.a.title} ${DP.hrs(pl.alloc[t0])}`).join('; ')}.`);
    const over = Object.entries(sch.daily).filter(([, v]) => v.total > v.cap + 1e-6).map(([d]) => d);
    if (over.length) lines.push(`Overloaded days (more work than available time): ${over.join(', ')}.`);
    return lines.join('\n');
  }

  /* ---------- Tiny, safe markdown (bold, italics, lists, headings, line breaks) ---------- */
  function md(text) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/`([^`]+)`/g, '<code>$1</code>');
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of String(text).split('\n')) {
      const line = raw.trimEnd();
      let m;
      if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = line.match(/^#{1,4}\s+(.*)/))) { close(); out.push(`<p><strong>${inline(m[1])}</strong></p>`); }
      else if (!line.trim()) { close(); }
      else { close(); out.push(`<p>${inline(line)}</p>`); }
    }
    close();
    return out.join('');
  }

  /* ---------- Offline coach (no AI available) ---------- */
  function offlineReply(q) {
    const t = q.toLowerCase(), st = DP.load(), sch = DP.schedule(st), t0 = sch.t0;
    const plans = Object.values(sch.plans);
    const note = '\n\n*Offline tips: the AI coach isn\'t connected on this copy of the site. On the Cloudflare version it can answer any question.*';
    if (/(today|work on|what should i|where do i start|first)/.test(t)) {
      const today = plans.filter(p => p.alloc[t0] > 0);
      if (today.length) return `Here's what your plan has for **today**:\n${today.map(p => `- **${p.a.title}**: ${DP.hrs(p.alloc[t0])}, ${(p.dayTasks[t0] || []).map(x => p.steps[x.i].name).join(', ')}`).join('\n')}\n\nStart with the one due soonest, and work in ${st.profile.sessionLength}-minute sessions.` + note;
      const next = plans.filter(p => p.status === 'active').sort((a, b) => a.start.localeCompare(b.start))[0];
      if (next) return `Nothing is scheduled today, so you're on track. Next up: start **${next.a.title}** on ${DP.fmt(next.start)}. If you have free time now, getting a head start on its first step ("${next.steps.find(s => !s.done)?.name}") makes the rest of the week lighter.` + note;
      return `You don't have any assignments saved yet. Add one with the **AI Planner** or **New Assignment**, and I'll tell you what to do each day.` + note;
    }
    if (/(behind|catch up|missed|late|overwhelm|too much|stress)/.test(t)) {
      const behind = plans.filter(p => DP.missedSteps(p.a, t0).length);
      return `When you're behind:\n1. **Triage by deadline and weight.** Finish what's due soonest and counts most; ${behind.length ? `right now that's ${behind.map(p => `**${p.a.title}**`).join(', ')}.` : 'your dashboard sorts this for you.'}\n2. **Shrink the next step** to something you can finish in 25 minutes.\n3. **Cut scope, not sleep.** Aim for "good and submitted" over "perfect and late."\n4. **Email your professor early** if you need an extension. Ask before the deadline, not after.\n5. Due Process already moved your missed milestones forward from today. Check **Action Plan** for the new dates.` + note;
    }
    if (/(procrastinat|motivat|focus|distract|lazy|can't start|cant start)/.test(t)) {
      return `Ways to get started:\n- **Two-minute start:** open the document and write one sentence or one heading. Starting is the hardest part.\n- **Timebox it:** one ${st.profile.sessionLength}-minute session, phone in another room, then a 5–10 minute break.\n- **Make the step tiny:** "find 3 sources," not "do research."\n- **Work in public:** a library or study group adds accountability.\n- **Track it:** log actual minutes on your Action Plan; seeing progress builds momentum.` + note;
    }
    if (/(exam|test|final|quiz|midterm|study for)/.test(t)) {
      return `Exam prep that works:\n- **Active recall:** close the notes and quiz yourself; flashcards beat rereading.\n- **Spaced practice:** short sessions over several days instead of one cram night (Due Process's *Exam* type schedules this).\n- **Practice problems under time pressure**, especially past exams.\n- **Teach it:** explain each topic out loud in plain words.\n- **Sleep the night before**; memory consolidates during sleep.` + note;
    }
    if (/(essay|paper|write|writing|thesis|draft)/.test(t)) {
      return `A writing process that avoids the all-nighter:\n1. Read the prompt and rubric, and highlight what's graded.\n2. Make a one-sentence thesis, then a bullet outline.\n3. Draft fast without editing; aim for done, not perfect.\n4. Revise for argument (big picture) before style (sentences).\n5. Proofread out loud and check citations.\n\nPaste your directions into the **AI Planner** to space these steps out before your deadline.` + note;
    }
    if (/(email|professor|extension|office hours)/.test(t)) {
      return `A short, respectful email to a professor:\n\n**Subject:** [Course] – question about [assignment]\n\nHi Professor [Name],\n\nI'm working on [assignment] due [date]. [One sentence: your question, or why you need more time.] Would [specific ask, e.g. a two-day extension / a few minutes in office hours] be possible?\n\nThank you,\n[Your name]\n\nSend it **before** the deadline and keep it brief.` + note;
    }
    return `Here's how I can help:\n- "What should I work on today?"\n- "I'm behind, how do I catch up?"\n- "How do I study for a final?"\n- "How should I start a research paper?"\n- "Help me write an email to my professor."` + note;
  }

  /* ---------- Chat widget ---------- */
  const KEY = 'dueProcess.chat';
  const loadChat = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; } };
  const saveChat = m => { try { sessionStorage.setItem(KEY, JSON.stringify(m.slice(-30))); } catch { /* ignore */ } };
  let messages = loadChat(), busy = false, els = null;

  const STARTERS = ['What should I work on today?', "I'm behind. How do I catch up?", 'How do I study for a final exam?', 'Help me start a research paper'];

  function mount() {
    if (document.body.dataset.noChat !== undefined) return;
    const wrap = document.createElement('div');
    wrap.className = 'coach';
    wrap.innerHTML = `
      <button class="coach-fab" type="button" aria-expanded="false" aria-controls="coach-panel">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 6.5A1.5 1.5 0 1 0 7 13.5 1.5 1.5 0 0 0 7 10.5Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/></svg>
        <span>Ask the coach</span>
      </button>
      <section class="coach-panel" id="coach-panel" role="dialog" aria-label="Study coach" hidden>
        <header class="coach-head">
          <div><strong>Study coach</strong><div class="coach-status small" aria-live="polite">Checking AI…</div></div>
          <div class="coach-head-btns">
            <button type="button" class="coach-icon" data-clear title="Clear conversation" aria-label="Clear conversation">↺</button>
            <button type="button" class="coach-icon" data-close aria-label="Close study coach">✕</button>
          </div>
        </header>
        <div class="coach-log" aria-live="polite"></div>
        <form class="coach-form">
          <label class="check small coach-share"><input type="checkbox" checked data-share> Use my saved assignments for personal advice</label>
          <div class="coach-input">
            <textarea rows="2" placeholder="Ask about an assignment, studying, time management…" aria-label="Your question" maxlength="4000"></textarea>
            <button class="btn" type="submit" aria-label="Send">Send</button>
          </div>
        </form>
      </section>`;
    document.body.appendChild(wrap);
    els = {
      wrap, fab: wrap.querySelector('.coach-fab'), panel: wrap.querySelector('.coach-panel'), log: wrap.querySelector('.coach-log'),
      form: wrap.querySelector('form'), input: wrap.querySelector('textarea'), status: wrap.querySelector('.coach-status'), share: wrap.querySelector('[data-share]'),
    };
    els.fab.addEventListener('click', () => (els.panel.hidden ? open() : close()));
    wrap.querySelector('[data-close]').addEventListener('click', close);
    wrap.querySelector('[data-clear]').addEventListener('click', () => { messages = []; saveChat(messages); render(); els.input.focus(); });
    els.form.addEventListener('submit', e => { e.preventDefault(); send(els.input.value); });
    els.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(els.input.value); } });
    els.panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    els.log.addEventListener('click', e => { const b = e.target.closest('[data-starter]'); if (b) send(b.textContent); });
    available().then(ok => { els.status.textContent = ok ? 'AI-powered · may make mistakes' : 'Offline tips · AI not connected here'; });
    render();
  }

  function open(prefill) {
    if (!els) return;
    els.panel.hidden = false; els.fab.setAttribute('aria-expanded', 'true'); els.wrap.classList.add('open');
    if (prefill) els.input.value = prefill;
    els.input.focus();
    els.log.scrollTop = els.log.scrollHeight;
  }
  function close() {
    els.panel.hidden = true; els.fab.setAttribute('aria-expanded', 'false'); els.wrap.classList.remove('open'); els.fab.focus();
  }

  function render(thinking = false) {
    const intro = `<div class="msg bot"><p>Hi! I'm your study coach. Ask me anything about your assignments, studying or school. I can see the plans you've saved here, so I can tell you what to focus on.</p></div>`;
    const starters = messages.length ? '' : `<div class="coach-starters">${STARTERS.map(s => `<button type="button" class="chip-btn" data-starter>${esc(s)}</button>`).join('')}</div>`;
    els.log.innerHTML = intro + starters + messages.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}${m.error ? ' err' : ''}">${m.role === 'user' ? `<p>${esc(m.content)}</p>` : md(m.content)}</div>`).join('') +
      (thinking ? `<div class="msg bot typing" aria-label="Coach is typing"><span></span><span></span><span></span></div>` : '');
    els.log.scrollTop = els.log.scrollHeight;
  }

  async function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true; els.input.value = '';
    messages.push({ role: 'user', content: text }); saveChat(messages); render(true);
    let reply, error = false;
    if (await available()) {
      try {
        const res = await post('api/chat', {
          messages: messages.filter(m => !m.error).slice(-12).map(({ role, content }) => ({ role, content })),
          context: els.share.checked ? context() : '',
        });
        reply = res.reply;
      } catch (e) {
        reply = `Sorry, I couldn't reach the AI (${e.message}). Here are some offline tips instead:\n\n` + offlineReply(text);
        error = true;
      }
    } else reply = offlineReply(text);
    messages.push({ role: 'assistant', content: reply, error }); saveChat(messages);
    busy = false; render(); els.input.focus();
  }

  document.addEventListener('DOMContentLoaded', mount);

  return { available, post, context, md, openChat: open };
})();
