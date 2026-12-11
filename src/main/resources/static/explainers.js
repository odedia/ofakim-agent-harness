/* Explainer "videos": scripted animations with captions that play inside a slide.
 * Auto-play when the slide opens, click to pause/resume, ↻ to replay. Pause when you leave the slide. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Step mode (default): the video stops at the end of every part and waits for the presenter.
  let stepMode = localStorage.getItem('videoStepMode') !== 'off';

  /**
   * A tiny timeline player: [ms, fn, isChapter] events fire as the clock passes them.
   * Chapter events (one per caption) start a new part; in step mode the clock holds just before
   * each one until next() is called (click, PageDown, ←, Space).
   */
  function makeVideo(root, { build, timeline, total }) {
    root.insertAdjacentHTML('beforeend', `<div class="scene"></div><div class="cap fade"></div>
      <div class="ended-badge">✓ הסוף · <span>↻ לצפייה חוזרת</span></div>
      <div class="next-hint">לחצו להמשך ‹</div>
      <div class="ctl"><button class="replay" title="מההתחלה">↻</button><button class="mode"></button><span class="steps"></span><span class="clock"></span></div>
      <div class="vprog"><i></i></div>`);
    const scene = $('.scene', root), capEl = $('.cap', root), bar = $('.vprog i', root), clock = $('.clock', root);
    const stepsEl = $('.steps', root), modeBtn = $('.mode', root);
    const chapterAt = timeline.map((e, i) => (e[2] ? i : -1)).filter((i) => i >= 0);
    const mmss = (ms) => { const s = Math.min(total, Math.max(0, ms)) / 1000 | 0; return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
    let t = 0, last = 0, playing = false, held = false, release = false, fired = 0, raf = 0;
    const part = () => chapterAt.filter((i) => i < fired).length; // parts started so far
    function ui() {
      clock.textContent = `${mmss(t)} / ${mmss(total)}`;
      bar.style.width = Math.min(100, t / total * 100) + '%';
      const p = part();
      stepsEl.innerHTML = chapterAt.map((_, k) => `<i class="${k < p - 1 ? 'done' : k === p - 1 ? 'now' : ''}"></i>`).join('');
      modeBtn.textContent = stepMode ? '⏯ צעד-צעד' : '▶ רציף';
      root.classList.toggle('held', held);
    }
    const api = {
      scene, root,
      cap(html) {
        capEl.classList.add('fade');
        setTimeout(() => { capEl.innerHTML = html; capEl.classList.toggle('fade', !html); }, 300);
      },
      /** scale of the deck stage, for positions measured on screen */
      scale: () => root.getBoundingClientRect().width / root.offsetWidth,
    };
    function reset() {
      cancelAnimationFrame(raf);
      t = 0; fired = 0; playing = false; held = false; release = false;
      root.classList.remove('ended');
      scene.innerHTML = ''; capEl.innerHTML = ''; capEl.classList.add('fade');
      build(scene, api);
      ui();
    }
    /** fire events up to time T; returns false if it stopped at a chapter (step mode) */
    function fireUntil(T, honorHolds) {
      while (fired < timeline.length && timeline[fired][0] <= T) {
        const ev = timeline[fired];
        if (honorHolds && stepMode && ev[2] && fired > 0 && !release) {
          t = ev[0]; held = true; playing = false; ui(); return false;
        }
        release = false;
        ev[1](api); fired++;
      }
      return true;
    }
    function tick(now) {
      if (!playing) return;
      t += now - last; last = now;
      if (!fireUntil(t, true)) return;
      ui();
      if (t >= total) { playing = false; root.classList.add('ended'); ui(); return; }
      raf = requestAnimationFrame(tick);
    }
    function play() {
      if (playing) return;
      if (t >= total) reset();
      playing = true; held = false; ui();
      last = performance.now(); raf = requestAnimationFrame(tick);
    }
    /** Next part. Returns false when the video is over (so the deck can move to the next slide). */
    function next() {
      if (root.classList.contains('ended')) return false;
      if (held) { release = true; play(); return true; }
      // still playing this part: jump to its end (the next hold point), or to the end of the video
      cancelAnimationFrame(raf); playing = false;
      // the next hold point; a part that was just released (not fired yet) counts as already started
      const nextChapter = chapterAt.find((i) => i > 0 && (i > fired || (i === fired && !release)));
      if (nextChapter === undefined || !stepMode) {
        fireUntil(total, false); t = total; root.classList.add('ended'); ui(); return true;
      }
      fireUntil(timeline[nextChapter][0] - 1, false);
      t = timeline[nextChapter][0]; held = true; ui();
      return true;
    }
    /** Previous part. Returns false at the first part (so the deck can go to the previous slide). */
    function prev() {
      const p = part();
      if (p <= 1 && !root.classList.contains('ended')) return false;
      const target = root.classList.contains('ended') ? chapterAt.length - 1 : p - 2; // start of the part before this one
      reset();
      const idx = chapterAt[Math.max(0, target)];
      fireUntil(timeline[idx][0] - 1, false);
      t = timeline[idx][0]; release = true; play();
      return true;
    }
    root.addEventListener('click', (e) => {
      if (e.target.closest('.mode')) {
        stepMode = !stepMode; localStorage.setItem('videoStepMode', stepMode ? 'on' : 'off');
        Object.values(videos).forEach((v) => v.refresh());
        if (held && !stepMode) { release = true; play(); }
        return;
      }
      if (e.target.closest('.replay') || root.classList.contains('ended')) { reset(); setTimeout(play, 200); return; }
      next();
    });
    reset();
    return {
      play, reset, next, prev, refresh: ui,
      pause() { cancelAnimationFrame(raf); playing = false; },
      get playing() { return playing; },
    };
  }

  // ===================================================================
  // 🎬 1. What happens inside an LLM (~41s)
  // ===================================================================
  const TOKENS = [['המ', 3721], ['יט', 9814], ['אפ', 2207], [' בא', 15502], ['ופ', 6630], ['קים', 11873], [' הוא', 4190]];
  const ROUNDS = [
    [[' הזדמנות', .76], [' אירוע', .22], [' מפגש', .02]],
    [[' מצוינת', .81], [' נהדרת', .14], [' טובה', .03]],
    [[' להכיר', .62], [' ללמוד', .30], [' לשמוע', .05]],
  ];

  function netSvg() {
    const layers = [5, 7, 7, 7, 4], W = 760, H = 300, xs = layers.map((_, i) => 60 + i * (W - 120) / (layers.length - 1));
    const ys = (n) => Array.from({ length: n }, (_, j) => 30 + j * (H - 60) / Math.max(1, n - 1));
    let s = `<svg class="net" viewBox="0 0 ${W} ${H + 40}">`; // extra room under the nodes for the label
    for (let i = 0; i < layers.length; i++) {
      s += `<g data-l="${i}">`;
      if (i > 0) for (const y1 of ys(layers[i - 1])) for (const y2 of ys(layers[i])) s += `<line x1="${xs[i - 1]}" y1="${y1}" x2="${xs[i]}" y2="${y2}"/>`;
      for (const y of ys(layers[i])) s += `<circle cx="${xs[i]}" cy="${y}" r="11"/>`;
      s += '</g>';
    }
    return s + `<text class="label" x="${W / 2}" y="${H + 28}" text-anchor="middle">מיליארדי פרמטרים</text></svg>`;
  }

  function llmBuild(scene) {
    scene.innerHTML = `
      <div class="sentence fx hidden"><span class="base">המיטאפ באופקים הוא</span><span class="new"></span><span class="caret"></span></div>
      <div class="tokens">${TOKENS.map(([t, n]) => `<div class="tok"><div class="t">${t.replace(' ', '␣')}</div><div class="n">${n}</div></div>`).join('')}</div>
      ${netSvg()}
      <div class="probs"></div>
      <div class="flyer"></div>
      <div class="loopbadge">🔁 שוב, עם הטקסט החדש</div>
      <div class="final"><div><h2>זה כל הקסם: <span class="hl">ניחוש של הטוקן הבא</span>.</h2>
        <p>בלי זיכרון. בלי שעון. בלי אינטרנט. בלי ידיים.<br>את כל אלה מוסיף <b class="hl2">ה-Harness</b>, ועליו כל שאר הערב.</p>
        <div class="chips"><span class="chip on k-session">💬 זיכרון</span><span class="chip on k-tools">🔧 Tools</span><span class="chip on k-mcp">🔌 MCP</span><span class="chip on k-rag">📚 RAG</span><span class="chip on k-skills">🎓 Skills</span></div></div></div>`;
  }

  // right to left, like the Hebrew text that feeds it
  const fire = (scene, speed = 600) => $$('.net g', scene).reverse().forEach((g, i) => {
    setTimeout(() => g.classList.add('on'), i * speed);
    setTimeout(() => g.classList.remove('on'), i * speed + speed * 1.6);
  });
  function showProbs(scene, round) {
    const box = $('.probs', scene);
    box.innerHTML = round.map(([w, p]) => `<div class="prow"><div class="w">${w.trim()}</div><div class="tr"><div class="fill"></div></div><div class="pc">${Math.round(p * 100)}%</div></div>`).join('');
    box.classList.add('in');
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.fill', box).forEach((f, i) => f.style.width = round[i][1] * 100 + '%')));
  }
  function pickWinner(scene) {
    const rows = $$('.prow', scene);
    rows.forEach((r, i) => r.classList.add(i === 0 ? 'win' : 'lose'));
  }
  function flyWinner(api, word) {
    const scene = api.scene, s = api.scale(), base = scene.getBoundingClientRect();
    const from = $('.prow.win .w', scene).getBoundingClientRect(), to = $('.caret', scene).getBoundingClientRect();
    const f = $('.flyer', scene);
    f.textContent = word.trim();
    f.style.transition = 'none';
    f.style.left = (from.left - base.left) / s + 'px'; f.style.top = (from.top - base.top) / s + 'px'; f.style.opacity = 1;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transition = '';
      // RTL: the new word goes to the LEFT of the caret, so the flyer's right edge lands there
      f.style.left = (to.left - base.left) / s - f.offsetWidth - 8 + 'px'; f.style.top = (to.top - base.top) / s + 'px';
    }));
  }
  function append(scene, word) {
    const f = $('.flyer', scene);
    f.style.transition = 'none'; // vanish the moment the word lands in the sentence
    f.style.opacity = 0;
    $('.sentence .new', scene).textContent += word;
  }
  /** one full "next token" round, compressed for the repeats */
  function round(at, n, speed) {
    return [
      [at, (a) => { $('.probs', a.scene).classList.remove('in'); $('.net', a.scene).classList.add('in'); fire(a.scene, speed / 6); }],
      [at + speed * 1.1, (a) => { $('.net', a.scene).classList.remove('in'); setTimeout(() => showProbs(a.scene, ROUNDS[n]), 350); }],
      [at + speed * 2.1, (a) => pickWinner(a.scene)],
      [at + speed * 2.5, (a) => flyWinner(a, ROUNDS[n][0][0])],
      [at + speed * 3.4, (a) => append(a.scene, ROUNDS[n][0][0])],
    ];
  }

  const llmTimeline = [
    [300, (a) => { a.cap('מה בעצם קורה כשאנחנו שולחים טקסט ל-<b>LLM</b>?'); $('.sentence', a.scene).classList.remove('hidden'); }, true],
    [3000, (a) => { a.cap('1. הטקסט נחתך לחתיכות קטנות שנקראות <b>טוקנים</b> (לפעמים מילה, לפעמים חצי מילה)');
      $$('.tok', a.scene).forEach((t, i) => setTimeout(() => t.classList.add('in'), i * 160)); }, true],
    [7200, (a) => { a.cap('2. כל טוקן הופך ל<b>מספר</b>. המודל לא רואה אותיות, רק מספרים');
      $$('.tok', a.scene).forEach((t, i) => setTimeout(() => t.classList.add('num'), i * 160)); }, true],
    [11200, (a) => { a.cap('3. המספרים עוברים דרך <b>רשת נוירונים</b>: מיליארדי פרמטרים שלמדו מטקסטים מכל האינטרנט');
      $('.tokens', a.scene).classList.add('sink'); }, true],
    [12000, (a) => { $('.net', a.scene).classList.add('in'); fire(a.scene, 520); }],
    [14800, (a) => fire(a.scene, 420)],
    [17200, (a) => { a.cap('4. מה שיוצא בסוף: <b>הסתברות</b> לכל טוקן שיכול לבוא עכשיו');
      $('.net', a.scene).classList.remove('in'); setTimeout(() => showProbs(a.scene, ROUNDS[0]), 400); }, true],
    [21000, (a) => { a.cap('5. בוחרים טוקן (הכי סביר, או קצת אקראי לפי <b>הטמפרטורה</b>) ומוסיפים אותו לטקסט'); pickWinner(a.scene); }, true],
    [22200, (a) => flyWinner(a, ROUNDS[0][0][0])],
    [23300, (a) => append(a.scene, ROUNDS[0][0][0])],
    [24800, (a) => { a.cap('6. ועכשיו הכל מתחיל מחדש, עם הטקסט הארוך יותר. <b>טוקן אחרי טוקן</b>'); $('.loopbadge', a.scene).classList.add('in'); }, true],
    ...round(25300, 1, 900),
    ...round(29000, 2, 700),
    [32200, (a) => { a.cap('ככה בדיוק נכתבת כל תשובה של <bdi>ChatGPT</bdi>, <bdi>Claude</bdi> או <bdi>Gemini</bdi>: מילה אחרי מילה'); $('.loopbadge', a.scene).classList.remove('in'); }, true],
    [36000, (a) => { a.cap(''); $('.final', a.scene).classList.add('in'); }, true],
  ];

  const videos = {};
  const llmRoot = $('#v-llm');
  if (llmRoot) videos['s-vid-llm'] = makeVideo(llmRoot, { build: llmBuild, timeline: llmTimeline, total: 42000 });

  // auto-play when its slide opens, pause when leaving ('enter' does not bubble: listen in the capture phase)
  document.addEventListener('enter', (e) => {
    for (const [slideId, v] of Object.entries(videos)) {
      if (e.target.id === slideId) { v.reset(); setTimeout(v.play, 700); } else v.pause();
    }
  }, true);

  // On a video slide the clicker steps through the video's parts; past the last part it moves on.
  addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (document.querySelector('#lightbox.show')) return;
    const v = videos[document.querySelector('.slide.active')?.id];
    if (!v) return;
    let handled = false;
    if (['ArrowLeft', 'PageDown', ' '].includes(e.key)) handled = v.next();
    else if (['ArrowRight', 'PageUp'].includes(e.key)) handled = v.prev();
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // more videos register from videos.js; check the opening slide once they are all in
  window.Explainers = { makeVideo, videos };
  setTimeout(() => {
    const active = $('.slide.active');
    if (active && videos[active.id]) videos[active.id].play();
  }, 700);
})();
