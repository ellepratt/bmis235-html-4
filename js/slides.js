/* Presentation hub: keyboard shortcuts and a 2-minute practice timer that
   keeps running while you move between the slide, the tool and takeaways. */
(function () {
  const KEY = 'dueProcess.timer';
  const LIMIT = 120;
  const isTakeaways = /takeaways\.html$/.test(location.pathname);

  try { sessionStorage.setItem('dueProcess.deck', '1'); } catch (e) { /* storage blocked */ }

  function read() {
    try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch (e) { return null; }
  }
  function write(t) { try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* ignore */ } }

  let t = read() || { shown: false, running: false, startedAt: 0, elapsed: 0 };
  const btn = document.getElementById('timer');

  function elapsed() { return t.running ? t.elapsed + (Date.now() - t.startedAt) / 1000 : t.elapsed; }
  function render() {
    if (!btn) return;
    btn.hidden = !t.shown;
    const left = LIMIT - elapsed();
    const s = Math.round(Math.abs(left));
    btn.textContent = (left < 0 ? '+' : '') + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    btn.classList.toggle('over', left < 0);
    btn.classList.toggle('warn', left >= 0 && left <= 20);
    btn.classList.toggle('paused', !t.running);
  }
  function toggleRun() {
    if (t.running) { t.elapsed = elapsed(); t.running = false; }
    else { t.startedAt = Date.now(); t.running = true; }
    write(t); render();
  }
  function reset() { t = { shown: t.shown, running: false, startedAt: 0, elapsed: 0 }; write(t); render(); }

  btn?.addEventListener('click', toggleRun);
  btn?.addEventListener('dblclick', reset);
  setInterval(render, 250);
  render();

  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't') { t.shown = !t.shown; write(t); render(); }
    else if (k === ' ' && t.shown) { e.preventDefault(); toggleRun(); }
    else if (k === 'r' && t.shown) reset();
    else if (!isTakeaways && k === '1') document.getElementById('card-solution')?.click();
    else if (!isTakeaways && k === '2') document.getElementById('card-takeaways')?.click();
    else if (isTakeaways && (k === 'escape' || k === 'backspace')) location.href = 'presentation.html';
  });
})();
