/* The topic videos. Each one: a few "actors" on a stage, packets flying between them, captions.
 * Coordinates are in stage pixels (about 1456 × 650), RTL layout: the user stands on the right. */
(() => {
  const { makeVideo, videos } = window.Explainers;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };

  // ---------- building blocks ----------
  const X = { user: 1270, harness: 728, llm: 186 }, Y = 190;
  function actor(scene, id, x, y, icon, label, cls = '') {
    const el = html(`<div class="act ${cls}" data-id="${id}" style="left:${x}px;top:${y}px"><div class="bubble"></div><div class="ico">${icon}</div><div class="box">${label}</div></div>`);
    el.dataset.x = x; el.dataset.y = y; scene.append(el); return el;
  }
  const A = (scene, id) => $(`[data-id="${id}"]`, scene);
  const show = (scene, ...ids) => ids.forEach((id, i) => {
    const el = A(scene, id); if (!el) return;
    clearTimeout(el._showTimer);
    el._showTimer = setTimeout(() => el.classList.add('in'), i * 150);
  });
  // a hide also cancels a show that is still waiting (jumping between parts fires both at once)
  const hide = (scene, ...ids) => ids.forEach((id) => { const el = A(scene, id); if (!el) return; clearTimeout(el._showTimer); el.classList.remove('in'); });
  const hot = (scene, id, on = true) => A(scene, id)?.classList.toggle('hot', on);
  const at = (scene, p) => typeof p === 'string' ? { x: +A(scene, p).dataset.x, y: +A(scene, p).dataset.y } : p;
  /** packets that already landed fade away (when a new one flies, or a new part starts) */
  function clearPackets(scene, newPart = false) {
    $$(newPart ? '.pkt:not(.keep)' : '.pkt:not(.keep):not(.stack)', scene).forEach((p) => { p.style.opacity = 0; setTimeout(() => p.remove(), 300); });
  }
  /**
   * A chip that flies from one actor (or point) to another and STAYS there, so the presenter can
   * point at it, until the next packet or the next part. Lands just under an actor, not on top of it.
   */
  function pkt(scene, from, to, label, cls = '', keep = false) {
    // mode: undefined = replaces the previous packet · 'stack' = piles up until the next part · 'keep' = the video moves it itself
    const mode = keep === true ? 'keep' : keep || '';
    if (!mode) clearPackets(scene);
    const el = html(`<div class="pkt ${cls} ${mode}">${label}</div>`);
    scene.append(el);
    const pa = at(scene, from), pb = at(scene, to);
    // where a packet sits next to an actor: just under it, or, when a card stack lives under
    // the actor, beside it (on the side the packet travels), so it never covers the cards
    const near = (id, p, other) => {
      const act = typeof id === 'string' && A(scene, id);
      if (!act || !act.classList.contains('act')) return p;
      const blocked = $$('.stack', scene).some((st) => Math.abs(+st.dataset.x - p.x) < 120 && +st.dataset.y - p.y >= 0 && +st.dataset.y - p.y < 200);
      if (!blocked) return { x: p.x, y: p.y + 95 };
      const side = Math.sign(other.x - p.x) || 1;
      return { x: p.x + side * ($('.box', act).offsetWidth / 2 + el.offsetWidth / 2 + 28), y: p.y + 35 };
    };
    const a = near(from, pa, pb), b = near(to, pb, pa);
    el.style.left = a.x + 'px'; el.style.top = a.y + 'px';
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = 1; el.style.left = b.x + 'px'; el.style.top = b.y + 'px'; }));
    return el;
  }
  /** a speech bubble; it stays until the video removes it (no timer: the presenter sets the pace) */
  function bubble(scene, id, text) {
    const b = $('.bubble', A(scene, id)); b.textContent = text; b.classList.add('in');
  }
  function file(scene, id, x, y, name, lines = []) {
    const el = html(`<div class="file" data-id="${id}" style="left:${x}px;top:${y}px"><div class="fh">${name}</div><div class="fb">${lines.map((l) => `<div>${l}</div>`).join('')}</div></div>`);
    el.dataset.x = x; el.dataset.y = y + 40; scene.append(el); return el;
  }
  const fileAdd = (scene, id, line) => $('.fb', A(scene, id)).append(html(`<div>${line}</div>`));
  function stack(scene, id, x, y) {
    const el = html(`<div class="stack" data-id="${id}" style="left:${x}px;top:${y}px"></div>`);
    el.dataset.x = x; el.dataset.y = y; scene.append(el); return el;
  }
  function card(scene, id, text, cls = '') {
    const c = html(`<div class="card ${cls}">${text}</div>`); A(scene, id).append(c);
    requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('in'))); return c;
  }
  function banner(scene, text, ms = 2200) {
    const b = html(`<div class="banner">${text}</div>`); scene.append(b);
    requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add('in')));
    setTimeout(() => b.classList.remove('in'), ms); setTimeout(() => b.remove(), ms + 500);
  }
  function big(scene, x, y, emoji, ms = 1800) {
    const b = html(`<div class="big" style="left:${x}px;top:${y}px">${emoji}</div>`); scene.append(b);
    requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add('in')));
    if (ms) { setTimeout(() => b.classList.remove('in'), ms); setTimeout(() => b.remove(), ms + 400); }
    return b;
  }
  const title = (scene, text) => { const t = html(`<div class="title">${text}</div>`); scene.append(t); requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('in'))); return t; };
  const threeActors = (scene) => {
    actor(scene, 'user', X.user, Y, '🙂', 'משתמש');
    actor(scene, 'harness', X.harness, Y, '⚙️', 'Harness', 'k-harness');
    actor(scene, 'llm', X.llm, Y, '🧠', 'LLM', 'k-llm');
  };
  // a caption starts a new part: last part's packets and speech bubbles make room
  const C = (ms, text) => [ms, (a) => { clearPackets(a.scene, true); $$('.bubble.in', a.scene).forEach((b) => b.classList.remove('in')); a.cap(text); }, true]; // a caption starts a new part
  const T = (ms, fn) => [ms, (a) => fn(a.scene, a)];

  function register(slideId, rootId, total, build, timeline) {
    const root = document.getElementById(rootId);
    if (root) videos[slideId] = makeVideo(root, { build, total, timeline: timeline.sort((p, q) => p[0] - q[0]) });
  }

  // ===================================================================
  // 🎬 Reasoning: a draft before the answer (same next-token machine, more tokens)
  // ===================================================================
  const RZ_FAST = ['הכדור', 'עולה', '10', 'אגורות'];
  const RZ_DRAFT = [
    'אם הכדור 10 אג׳, המחבט 1.10 ₪…',
    'ביחד <bdi dir="ltr">1.20 ₪</bdi>. לא מסתדר ✗',
    'כדור = x, מחבט = <bdi dir="ltr">x + 1</bdi>',
    '<bdi dir="ltr">2x + 1 = 1.10 → x = 0.05</bdi> ✓',
  ];
  const RZ_EFFORT = ['none', 'low', 'medium', 'high'];
  register('s-vid-reasoning', 'v-reasoning', 33000, (s) => {
    s.append(html(`<div class="rz-q rz-fade">❓ מחבט וכדור עולים יחד <bdi dir="ltr">1.10 ₪</bdi>. המחבט יקר מהכדור ב-<bdi dir="ltr">1 ₪</bdi>. כמה עולה הכדור?</div>`));
    s.append(html(`<div class="rz-effort rz-fade"><span class="k">reasoning_effort</span>${RZ_EFFORT.map((e) => `<span class="lv" data-lv="${e}">${e}</span>`).join('')}</div>`));
    s.append(html(`<div class="rz-row r1 rz-fade"><div class="rz-tag">⚡ בלי חשיבה</div><div class="rz-out">${RZ_FAST.map((t) => `<span class="rz-tok">${t}</span>`).join('')}<span class="rz-verdict bad">❌</span></div><div class="rz-meter"><div class="tr"><i></i></div><span>≈ 10 טוקנים</span></div></div>`));
    s.append(html(`<div class="rz-row r2 rz-fade"><div class="rz-tag">🧠 עם חשיבה</div><div class="rz-think"><div class="lbl">💭 טיוטה</div>${RZ_DRAFT.map((l) => `<div class="ln">${l}</div>`).join('')}</div><div class="rz-out ans"><span class="rz-tok">הכדור עולה 5 אגורות</span><span class="rz-verdict ok">✅</span></div><div class="rz-meter"><div class="tr"><i></i></div><span>≈ 300 טוקנים</span></div></div>`));
  }, [
    C(300, 'שאלה קטנה, עם מלכודת'),
    T(300, (s) => $('.rz-q', s).classList.add('in')),

    C(3200, 'מודל רגיל מתחיל <b>מיד</b> לכתוב את התשובה, טוקן אחרי טוקן'),
    T(3300, (s) => $('.r1', s).classList.add('in')),
    ...RZ_FAST.map((_, i) => T(3800 + i * 500, (s) => $$('.r1 .rz-tok', s)[i].classList.add('in'))),
    T(6000, (s) => $('.r1 .rz-verdict', s).classList.add('in')),

    C(8200, 'אין לו טיוטה: טוקן שנכתב <b>נשאר</b>, ואי אפשר לחזור אחורה'),
    T(8300, (s) => $('.r1 .rz-out', s).classList.add('frozen')),

    C(11600, 'מודל חושב כותב קודם <b>טיוטה</b> לעצמו: מנסה, בודק, מתקן'),
    T(11700, (s) => $('.r2', s).classList.add('in')),
    ...RZ_DRAFT.map((_, i) => T(12300 + i * 1000, (s) => $$('.r2 .ln', s)[i].classList.add('in'))),

    C(16800, 'ורק אז עונה. והפעם, נכון'),
    T(16900, (s) => $('.r2 .ans', s).classList.add('in')),

    C(19800, '"חשיבה" היא <b>אותו מנגנון</b>: חיזוי הטוקן הבא. פשוט עוד טוקנים, לפני התשובה'),
    T(19900, (s) => { const t = $('.r2 .rz-think', s); t.classList.add('toks'); $('.lbl', t).textContent = '💭 גם אלה טוקנים'; }),

    C(23200, 'והמחיר: <b>יותר טוקנים</b> = יותר זמן, ויותר כסף'),
    T(23300, (s) => $$('.rz-meter', s).forEach((m) => m.classList.add('in'))),

    C(26400, 'ה-Harness מחליט כמה לחשוב: <b>reasoning_effort</b>'),
    T(26500, (s) => { $('.rz-q', s).classList.remove('in'); $('.rz-effort', s).classList.add('in'); }),
    ...RZ_EFFORT.map((e, i) => T(27000 + i * 450, (s) => $$('.rz-effort .lv', s).forEach((x) => x.classList.toggle('on', x.dataset.lv === e)))),

    C(29600, 'בהדגמות היום: <b>none</b>, כדי שיהיה מהיר. למשימה קשה: מעלים'),
    T(29700, (s) => $$('.rz-effort .lv', s).forEach((x) => x.classList.toggle('on', x.dataset.lv === 'none'))),
  ]);

  // ===================================================================
  // 🎬 Session memory
  // ===================================================================
  register('s-vid-session', 'v-session', 30000, (s) => {
    threeActors(s);
    stack(s, 'hist', X.harness, 300);
    const cb = html(`<div class="ctxbar" style="left:${X.llm}px;top:330px"><div class="lbl"><span>חלון ההקשר</span><span class="n"></span></div><div class="tr"><div class="fill"></div></div></div>`);
    cb.style.opacity = 0; cb.style.transition = 'opacity .5s'; s.append(cb);
  }, [
    C(300, 'המודל עצמו <b>לא זוכר כלום</b>. בואו נראה למה'),
    T(400, (s) => show(s, 'user', 'harness', 'llm')),
    C(2600, 'הודעה ראשונה'),
    T(2600, (s) => pkt(s, 'user', 'harness', 'קוראים לי עודד', 'u')),
    T(3700, (s) => pkt(s, 'harness', 'llm', 'קוראים לי עודד')),
    T(4900, (s) => pkt(s, 'llm', 'harness', 'נעים מאוד, עודד! 👋', 'res')),
    T(6000, (s) => pkt(s, 'harness', 'user', 'נעים מאוד, עודד! 👋', 'res')),
    C(7600, 'הודעה שנייה. ה-Harness שולח <b>רק אותה</b>'),
    T(7700, (s) => pkt(s, 'user', 'harness', 'איך קוראים לי?')),
    T(8800, (s) => pkt(s, 'harness', 'llm', 'איך קוראים לי?')),
    T(10000, (s) => bubble(s, 'llm', 'אין לי מושג 🤷', 2400)),
    C(10000, 'המודל רואה רק את מה שנשלח עכשיו. ההודעה הקודמת? <b>לא קיימת</b> בשבילו'),
    C(13200, 'הפתרון: ה-Harness שומר את השיחה, ושולח <b>את כולה</b> בכל פעם'),
    T(13400, (s) => { card(s, 'hist', '🙂 קוראים לי עודד', 'u'); }),
    T(13800, (s) => { card(s, 'hist', '🧠 נעים מאוד, עודד!'); }),
    T(14200, (s) => { card(s, 'hist', '🙂 איך קוראים לי?', 'u'); }),
    T(15400, (s) => { pkt(s, 'harness', 'llm', '📜 כל 3 ההודעות'); const cb = $('.ctxbar', s); cb.style.opacity = 1; $('.fill', cb).style.width = '22%'; }),
    T(16700, (s) => pkt(s, 'llm', 'harness', 'קוראים לך עודד! 😊', 'res')),
    T(17800, (s) => pkt(s, 'harness', 'user', 'קוראים לך עודד! 😊', 'res')),
    C(19400, 'אבל השיחה מתארכת, וכל קריאה שולחת יותר טוקנים: <b>יותר זמן, יותר כסף</b>'),
    T(19500, (s) => { card(s, 'hist', '🧠 קוראים לך עודד!'); $('.ctxbar .fill', s).style.width = '40%'; }),
    T(20300, (s) => { card(s, 'hist', '🙂 …', 'u'); card(s, 'hist', '🧠 …'); $('.ctxbar .fill', s).style.width = '68%'; }),
    T(21300, (s) => { card(s, 'hist', '🙂 …', 'u'); $('.ctxbar .fill', s).style.width = '92%'; $('.ctxbar .fill', s).classList.add('warn'); }),
    C(23600, 'כשהחלון מתמלא, ה-Harness <b>מסכם</b> את ההתחלה ומפנה מקום (compaction)'),
    T(24200, (s) => {
      const h = A(s, 'hist'); $$('.card', h).slice(0, 5).forEach((c) => { c.style.opacity = 0; setTimeout(() => c.remove(), 450); });
      setTimeout(() => { h.prepend(html('<div class="card sum in">📝 סיכום: המשתמש הוא עודד…</div>')); }, 500);
      const f = $('.ctxbar .fill', s); f.classList.remove('warn'); f.style.width = '30%';
    }),
  ]);

  // ===================================================================
  // 🎬 Long-term memory
  // ===================================================================
  register('s-vid-memory', 'v-memory', 25000, (s) => {
    threeActors(s);
    file(s, 'mem', X.harness, 330, '📒 MEMORY.md', ['<span class="dim"># זיכרון על המשתמש</span>']);
  }, [
    C(300, 'זיכרון שיחה נמחק כשהשיחה נגמרת. איך זוכרים <b>בין שיחות</b>?'),
    T(400, (s) => { show(s, 'user', 'harness', 'llm'); setTimeout(() => A(s, 'mem').classList.add('in'), 500); }),
    C(3000, 'נותנים למודל Tool בשם <b>remember</b>, והוא מחליט לבד מה שווה לזכור'),
    T(3100, (s) => pkt(s, 'user', 'harness', 'אגב, אני צמחוני 🥗', 'u')),
    T(4200, (s) => pkt(s, 'harness', 'llm', 'אגב, אני צמחוני 🥗')),
    T(5500, (s) => pkt(s, 'llm', 'harness', 'remember("צמחוני")', 'json')),
    T(6700, (s) => { pkt(s, 'harness', 'mem', 'צמחוני', 'res'); }),
    T(8200, (s) => { clearPackets(s); fileAdd(s, 'mem', '- המשתמש צמחוני 🥗'); A(s, 'mem').classList.add('hot'); setTimeout(() => A(s, 'mem').classList.remove('hot'), 1200); }),
    C(9400, 'השיחה נגמרת. הכל נמחק… <b>חוץ מהקובץ</b>'),
    T(9600, (s) => banner(s, '🔄 שיחה חדשה, למחרת', 2200)),
    T(9600, (s) => { ['user', 'harness', 'llm'].forEach((id) => A(s, id).classList.add('dim')); setTimeout(() => ['user', 'harness', 'llm'].forEach((id) => A(s, id).classList.remove('dim')), 2400); }),
    C(12600, 'בשיחה חדשה, ה-Harness <b>קורא את הקובץ</b> ומדביק אותו להקשר'),
    T(12700, (s) => pkt(s, 'user', 'harness', 'מה כדאי לי להזמין?', 'u')),
    T(13900, (s) => pkt(s, 'mem', 'harness', '📒 MEMORY.md', 'res')),
    T(15100, (s) => pkt(s, 'harness', 'llm', '📒 + מה כדאי לי להזמין?')),
    T(16500, (s) => pkt(s, 'llm', 'harness', 'פיצה צמחונית! 🍕', 'res')),
    T(17600, (s) => pkt(s, 'harness', 'user', 'פיצה צמחונית! 🍕', 'res')),
    C(19500, 'ככה עובד הזיכרון של ChatGPT ו-Claude: <b>קובץ + Tool + הדבקה להקשר</b>'),
  ]);

  // ===================================================================
  // 🎬 Tool calling
  // ===================================================================
  register('s-vid-tools', 'v-tools', 23000, (s) => {
    threeActors(s);
    actor(s, 'api', X.harness, 420, '☁️', 'Open-Meteo API', 'k-ext');
  }, [
    C(300, 'המודל לא יודע מה מזג האוויר מחר. אבל הוא יכול <b>לבקש</b>'),
    T(400, (s) => show(s, 'user', 'harness', 'llm')),
    T(2600, (s) => pkt(s, 'user', 'harness', 'מה מזג האוויר באופקים מחר?', 'u')),
    C(3800, 'ה-Harness שולח את השאלה, ואיתה <b>רשימת Tools</b>: שם, תיאור, פרמטרים'),
    T(3800, (s) => pkt(s, 'harness', 'llm', 'שאלה + 🔧 get_weather(city)')),
    C(6600, 'המודל לא עונה. הוא מחזיר <b>בקשה</b>, בפורמט JSON'),
    T(6700, (s) => pkt(s, 'llm', 'harness', '{"tool":"get_weather","city":"אופקים"}', 'json')),
    C(9400, 'ה-Harness, כלומר <b>הקוד שלנו</b>, מריץ את ה-Tool באמת'),
    T(9400, (s) => { show(s, 'api'); hot(s, 'harness'); }),
    T(10000, (s) => pkt(s, 'harness', 'api', 'GET /forecast?city=אופקים')),
    T(11300, (s) => { pkt(s, 'api', 'harness', '☀️ 24°, 10% גשם', 'res'); hot(s, 'harness', false); }),
    C(13000, 'התוצאה חוזרת למודל, ועכשיו הוא עונה'),
    T(13000, (s) => pkt(s, 'harness', 'llm', '☀️ 24°, 10% גשם', 'res')),
    T(14400, (s) => pkt(s, 'llm', 'harness', 'מחר באופקים 24° ושמש ☀️', 'res')),
    T(15500, (s) => pkt(s, 'harness', 'user', 'מחר באופקים 24° ושמש ☀️', 'res')),
    C(17400, 'המודל <b>אף פעם</b> לא מריץ כלום. הוא מבקש, וה-Harness מחליט אם ואיך'),
    T(17500, (s) => hot(s, 'harness')),
  ]);

  // ===================================================================
  // 🎬 The agent loop
  // ===================================================================
  const RING = { x: 980, y: 300, r: 175 };
  const NODES = { think: [RING.x, RING.y - RING.r], act: [RING.x + RING.r * .87, RING.y + RING.r * .5], see: [RING.x - RING.r * .87, RING.y + RING.r * .5] };
  const STEPS = [
    ['צריך לדעת מה התאריך היום', 'get_current_time()', 'רביעי, 2 בדצמבר'],
    ['צריך לבדוק חגים ביום שלישי הבא', 'get_jewish_holidays()', 'אין חג ב-8.12 ✓'],
    ['ומה עם מזג האוויר?', 'get_weather("אופקים")', 'שמש, 22° ✓'],
  ];
  register('s-vid-loop', 'v-loop', 25000, (s) => {
    title(s, '"האם יום שלישי הבא מתאים למיטאפ?"');
    s.append(html(`<div class="ring" style="left:${RING.x - RING.r}px;top:${RING.y - RING.r}px;width:${RING.r * 2}px;height:${RING.r * 2}px"></div>`));
    actor(s, 'think', ...NODES.think, '🧠', 'חושב', 'k-llm');
    actor(s, 'act', ...NODES.act, '🔧', 'פועל', 'k-harness');
    actor(s, 'see', ...NODES.see, '👀', 'רואה תוצאה', 'k-ext');
    s.append(html(`<div class="runner" style="left:${NODES.think[0]}px;top:${NODES.think[1]}px"></div>`));
    s.append(html(`<div class="counter2" style="left:${RING.x - 60}px;top:${RING.y - 22}px">סיבוב 0</div>`));
    s.append(html('<div class="log compact" style="left:90px;top:95px"></div>'));
    const done = actor(s, 'done', RING.x, RING.y, '✅', 'כן! שלישי 8.12 מתאים', 'k-harness');
    done.style.zIndex = 5;
  }, (() => {
    const tl = [
      C(300, 'שאלה אחת, הרבה צעדים. זה ההבדל בין צ\'אטבוט ל<b>סוכן</b>'),
      T(400, (s) => { show(s, 'think', 'act', 'see'); $('.runner', s).classList.add('in'); }),
    ];
    const move = (s, n) => { const r = $('.runner', s); r.style.left = NODES[n][0] + 'px'; r.style.top = NODES[n][1] + 'px'; ['think', 'act', 'see'].forEach((k) => hot(s, k, k === n)); };
    const log = (s, text, c) => $('.log', s).append(html(`<div style="--c:${c}">${text}</div>`));
    STEPS.forEach(([thought, tool, result], i) => {
      const t0 = 2400 + i * 5400;
      tl.push(C(t0, ['סיבוב 1: המודל מחליט מה חסר לו', 'סיבוב 2: עוד מידע, עוד Tool', 'סיבוב 3: ועוד אחד'][i]));
      tl.push(T(t0, (s) => { $('.counter2', s).textContent = 'סיבוב ' + (i + 1); move(s, 'think'); log(s, '🧠 ' + thought, '#ffb547'); }));
      tl.push(T(t0 + 1700, (s) => { move(s, 'act'); log(s, '🔧 ' + tool, '#2dd4bf'); }));
      tl.push(T(t0 + 3400, (s) => { move(s, 'see'); log(s, '👀 ' + result, '#38bdf8'); }));
    });
    tl.push(C(18800, 'עכשיו יש לו הכל. המודל מחליט <b>מתי לעצור</b>, ועונה'));
    tl.push(T(18800, (s) => { move(s, 'think'); }));
    tl.push(T(19800, (s) => { ['think', 'act', 'see'].forEach((k) => hot(s, k, false)); $('.counter2', s).style.opacity = 0; $('.runner', s).classList.remove('in'); show(s, 'done'); }));
    tl.push(C(21600, 'זו כל הלולאה: <b>כל עוד המודל מבקש Tool</b>, ממשיכים. ענה? עוצרים. אף אחד לא תכנת את סדר הצעדים'));
    return tl;
  })());

  // ===================================================================
  // 🎬 MCP
  // ===================================================================
  const APPS = ['Claude', 'ChatGPT', 'Cursor', 'שלנו'], SYS = ['Jira', 'GitHub', 'DB', 'קהילה'];
  const appY = (i) => 90 + i * 95;
  register('s-vid-mcp', 'v-mcp', 33500, (s) => {
    let lines = '<svg class="lines" viewBox="0 0 1456 650">';
    APPS.forEach((_, i) => SYS.forEach((__, j) => { lines += `<line class="nm" x1="1080" y1="${appY(i)}" x2="380" y2="${appY(j)}" stroke="#f87171" style="opacity:0;transition:opacity .4s;transition-delay:${(i * 4 + j) * 70}ms"/>`; }));
    APPS.forEach((_, i) => { lines += `<line class="hub" x1="1080" y1="${appY(i)}" x2="728" y2="232" stroke="#a78bfa" style="opacity:0;transition:opacity .4s"/>`; });
    SYS.forEach((_, j) => { lines += `<line class="hub" x1="728" y1="232" x2="380" y2="${appY(j)}" stroke="#a78bfa" style="opacity:0;transition:opacity .4s"/>`; });
    s.append(html(lines + '</svg>'));
    APPS.forEach((a, i) => actor(s, 'app' + i, 1150, appY(i), '', a));
    SYS.forEach((a, j) => actor(s, 'sys' + j, 310, appY(j), '', a, 'k-ext'));
    actor(s, 'hub', 728, 232, '🔌', 'MCP', 'k-mcp');
    // part 2: the real handshake
    actor(s, 'harness', X.user - 60, 200, '⚙️', 'ה-Harness שלנו', 'k-harness');
    actor(s, 'server', 300, 200, '🔌', 'ofakim-community', 'k-mcp');
    stack(s, 'tools', X.user - 60, 300);
  }, [
    C(300, 'בלי תקן: כל אפליקציה צריכה חיבור נפרד לכל מערכת'),
    T(300, (s) => { show(s, ...APPS.map((_, i) => 'app' + i), ...SYS.map((_, j) => 'sys' + j)); }),
    T(1400, (s) => $$('.nm', s).forEach((l) => { l.style.opacity = '.55'; })),
    C(3200, '<bdi dir="ltr">4 × 4 = 16</bdi>: <b>16 חיבורים</b> לכתוב ולתחזק'),
    C(6400, 'עם MCP: כל מערכת כותבת <b>שרת אחד</b>, וכל אפליקציה מדברת אותה שפה. <bdi dir="ltr">4 + 4 = 8</bdi>'),
    T(6400, (s) => { $$('.nm', s).forEach((l) => { l.style.transitionDelay = '0ms'; l.style.opacity = '0'; }); show(s, 'hub'); $$('.hub', s).forEach((l) => { l.style.transitionDelay = '500ms'; l.style.opacity = '.9'; }); }),
    // the wire, one message per click: request, then reply
    T(10800, (s) => { $$('.lines line', s).forEach((l) => { l.style.transitionDelay = '0ms'; l.style.opacity = '0'; }); hide(s, 'hub', ...APPS.map((_, i) => 'app' + i), ...SYS.map((_, j) => 'sys' + j)); }),
    C(11200, 'ואיך זה נראה על החוט? <b>JSON-RPC</b> פשוט על HTTP'),
    T(11400, (s) => show(s, 'harness', 'server')),
    C(13600, 'בקשה: <b>initialize</b>. "שלום, אני Harness"'),
    T(13700, (s) => pkt(s, 'harness', 'server', 'initialize', 'mcp')),
    C(16200, 'תשובה: <b>capabilities</b>. השרת מציג את עצמו: "יש לי Tools"'),
    T(16300, (s) => pkt(s, 'server', 'harness', 'capabilities ✓', 'mcp')),
    C(18800, 'בקשה: <b>tools/list</b>. "אילו Tools יש לך?"'),
    T(18900, (s) => pkt(s, 'harness', 'server', 'tools/list', 'mcp')),
    C(21400, 'תשובה: <b>3 Tools</b>, כל אחד עם שם, תיאור ופרמטרים. בלי שורת קוד אצלנו'),
    T(21500, (s) => pkt(s, 'server', 'harness', '3 tools', 'mcp')),
    T(22900, (s) => card(s, 'tools', '🔧 list_audience_submissions')),
    T(23200, (s) => card(s, 'tools', '🔧 publish_page')),
    T(23500, (s) => card(s, 'tools', '🔧 post_to_telegram')),
    C(25200, 'בקשה: <b>tools/call</b>. בדיוק כמו Tool מקומי, רק דרך הרשת'),
    T(25300, (s) => pkt(s, 'harness', 'server', 'tools/call list_audience_submissions', 'mcp')),
    C(27800, 'תשובה: <b>התוצאה</b>. מה שאתם שלחתם מהטלפון'),
    T(27900, (s) => pkt(s, 'server', 'harness', '📱 מה שאתם שלחתם', 'res')),
    C(30400, 'ואותו שרת עובד גם עם <bdi>Claude</bdi>, <bdi>ChatGPT</bdi> ו-<bdi>Cursor</bdi>. <b>כותבים פעם אחת</b>'),
  ]);

  // ===================================================================
  // 🎬 RAG
  // ===================================================================
  const DOCS = [['📄 venue.md', '#38bdf8'], ['📄 faq.md', '#fbbf24'], ['📄 past-meetups.md', '#f472b6']];
  const CHUNKS = [
    [0, 'עד 80 משתתפים בישיבה', 300, 180], [0, 'חניה חופשית מאחורי הבניין', 470, 430], [0, 'פנוי בימים ב׳–ד׳', 250, 300],
    [1, 'הכניסה חינם תמיד', 560, 380], [1, 'מציעים הרצאה בשתי שורות', 620, 230], [1, 'ההרצאות בעברית', 520, 160],
    [2, 'מיטאפ #3: 62 משתתפים', 760, 330], [2, 'פיצה בהפסקה היא חובה', 650, 455], [2, 'ימי שלישי עובדים הכי טוב', 820, 200],
  ];
  register('s-vid-rag', 'v-rag', 28000, (s) => {
    DOCS.forEach(([name], i) => actor(s, 'doc' + i, 1250, 130 + i * 120, '', name, 'k-ext'));
    s.append(html('<div class="mapbox" style="left:170px;top:90px;width:760px;height:410px"><span class="ml">🗺️ מפת המשמעות</span></div>'));
    CHUNKS.forEach(([d, text], i) => {
      s.append(html(`<div class="chunk" data-c="${i}" style="left:1250px;top:${130 + d * 120}px;opacity:0">${text}</div>`));
      s.append(html(`<div class="dot" data-d="${i}" style="left:${CHUNKS[i][2]}px;top:${CHUNKS[i][3]}px;background:${DOCS[d][1]}"></div>`));
    });
    s.append(html(`<svg class="lines" viewBox="0 0 1456 650"></svg>`));
    actor(s, 'q', 1150, 470, '❓', 'כמה עולה להגיע?', '');
    s.append(html('<div class="dot" data-d="star" style="left:1150px;top:470px;background:none;font-size:40px;width:auto;height:auto">⭐</div>'));
    actor(s, 'prompt', 1100, 300, '🧠', 'LLM', 'k-llm');
  }, [
    C(300, '1. לוקחים את המסמכים שלנו, וחותכים אותם ל<b>קטעים</b>'),
    T(300, (s) => show(s, 'doc0', 'doc1', 'doc2')),
    T(1600, (s) => $$('.chunk', s).forEach((c, i) => setTimeout(() => { c.style.opacity = 1; c.style.left = (980 - (i % 3) * 10) + 'px'; c.style.top = (110 + i * 48) + 'px'; }, i * 130))),
    C(5000, '2. כל קטע הופך ל<b>וקטור</b>: רשימת מספרים שמייצגת את המשמעות. קטעים דומים נוחתים קרוב'),
    T(5100, (s) => { $('.mapbox', s).classList.add('in'); hide(s, 'doc0', 'doc1', 'doc2'); }),
    T(5600, (s) => $$('.chunk', s).forEach((c, i) => setTimeout(() => { c.style.left = CHUNKS[i][2] + 'px'; c.style.top = CHUNKS[i][3] + 'px'; c.style.opacity = 0; $(`.dot[data-d="${i}"]`, s).classList.add('in'); }, i * 160))),
    C(9600, '3. השאלה עוברת את אותו תהליך, והופכת לנקודה במפה'),
    T(9600, (s) => show(s, 'q')),
    T(11000, (s) => { hide(s, 'q'); const st = $('.dot[data-d="star"]', s); st.classList.add('in'); st.style.left = '555px'; st.style.top = '410px'; }),
    C(13000, '4. מוצאים את הקטעים <b>הכי קרובים</b>. לפי משמעות, לא לפי מילים'),
    T(13200, (s) => {
      const svg = $('svg.lines', s);
      [3, 1, 7].forEach((i, k) => setTimeout(() => { // the 3 closest, on screen and in meaning
        svg.insertAdjacentHTML('beforeend', `<line x1="555" y1="410" x2="${CHUNKS[i][2]}" y2="${CHUNKS[i][3]}" stroke="#ffb547" stroke-dasharray="7 6"/>`);
        $(`.dot[data-d="${i}"]`, s).classList.add('near');
      }, k * 350));
    }),
    C(16400, '5. מדביקים את הקטעים להקשר, <b>לפני השאלה</b>, ושולחים למודל'),
    T(16400, (s) => show(s, 'prompt')),
    T(16900, (s) => { pkt(s, { x: 560, y: 380 }, { x: 1100, y: 372 }, '📄 "הכניסה חינם תמיד"', 'res', 'stack'); }),
    T(17900, (s) => { pkt(s, { x: 470, y: 430 }, { x: 1100, y: 414 }, '📄 "חניה חופשית"', 'res', 'stack'); }),
    T(18900, (s) => { pkt(s, { x: 1150, y: 520 }, { x: 1100, y: 456 }, '❓ כמה עולה להגיע?', 'u', 'stack'); }),
    C(20800, 'והתשובה <b>מעוגנת</b> במסמכים, עם מקור. לא ניחוש'),
    T(20800, (s) => bubble(s, 'prompt', 'חינם! 🎉 (מקור: faq.md)', 0)),
    C(23600, 'בייצור עושים את זה עם מסד וקטורים, כמו <bdi>pgvector</bdi> או <bdi>Milvus</bdi>, על מיליוני קטעים'),
  ]);

  // ===================================================================
  // 🎬 AGENTS.md
  // ===================================================================
  register('s-vid-agents', 'v-agents', 27500, (s) => {
    file(s, 'f', 1080, 70, '📜 AGENTS.md', []);
    actor(s, 'llm', X.llm + 40, 260, '🧠', 'LLM', 'k-llm');
    stack(s, 'ctx', 640, 130);
    actor(s, 'user', 1080, 410, '🙂', 'משתמש');
  }, [
    C(300, 'AGENTS.md: קובץ טקסט רגיל, עם <b>אישיות וחוקים</b>'),
    T(300, (s) => A(s, 'f').classList.add('in')),
    T(1000, (s) => fileAdd(s, 'f', 'אתה "אופק" 🌵, עוזר הקהילה')),
    T(1700, (s) => fileAdd(s, 'f', 'עונים בעברית, קצר וברור')),
    T(2400, (s) => fileAdd(s, 'f', 'אירועים רק בימים ב׳–ד׳ בערב')),
    // one step per part: the rules go in, the user writes, everything goes to the model, the answer
    C(4600, 'ה-Harness מדביק אותו <b>בראש כל קריאה</b> למודל, בכל שיחה'),
    T(4700, (s) => { show(s, 'llm'); pkt(s, 'f', { x: 640, y: 150 }, '📜 AGENTS.md', 'json', true); }),
    T(5900, (s) => { $$('.pkt', s).forEach((p) => p.remove()); card(s, 'ctx', '📜 AGENTS.md (הוראות קבועות)', 'sum'); }),
    // the user only TYPES here: the message waits in a speech bubble until the next click
    C(7400, 'המשתמש כותב: <b>"בוא נקבע מיטאפ ביום שישי"</b>'),
    T(7500, (s) => show(s, 'user')),
    T(8000, (s) => bubble(s, 'user', 'בוא נקבע מיטאפ ביום שישי', 0)),
    C(10400, 'ה-Harness מוסיף את ההודעה להקשר, <b>אחרי</b> החוקים'),
    T(10500, (s) => { $('.bubble', A(s, 'user')).classList.remove('in'); pkt(s, 'user', { x: 640, y: 200 }, 'בוא נקבע מיטאפ ביום שישי', 'u', true); }),
    T(12200, (s) => { $$('.pkt', s).forEach((p) => p.remove()); card(s, 'ctx', '🙂 בוא נקבע מיטאפ ביום שישי', 'u'); }),
    C(13800, 'הכל נשלח למודל <b>ביחד</b>: החוקים, ואחריהם ההודעה'),
    T(13900, (s) => pkt(s, { x: 640, y: 180 }, 'llm', '📜 AGENTS.md + 🙂 ההודעה')),
    C(16400, 'המודל "מכיר" את החוקים, ועונה לפיהם'),
    T(16800, (s) => bubble(s, 'llm', 'לא אצלנו 🙂 רק ב׳–ד׳ בערב. אולי שלישי?', 0)),
    C(19800, 'זה סטנדרט פתוח: גם <bdi>Claude Code</bdi>, גם <bdi>Codex</bdi> וגם <bdi>Cursor</bdi> קוראים <b><bdi>AGENTS.md</bdi></b>'),
    C(23200, 'אבל זה עדיין רק טקסט. הוא <b>משפיע</b>, לא <b>מבטיח</b>. להבטחה צריך קוד'),
  ]);

  // ===================================================================
  // 🎬 Skills
  // ===================================================================
  const SKILLS = ['talk-abstract', 'meetup-planner', 'pdf-report', 'invoice-check', 'brand-voice'];
  register('s-vid-skills', 'v-skills', 30000, (s) => {
    SKILLS.forEach((k, i) => actor(s, 'sk' + i, 1250, 90 + i * 92, '', '📁 ' + k, 'k-ext'));
    s.append(html(`<div class="ctxbar" style="left:560px;top:110px;width:640px;opacity:0;transition:opacity .5s"><div class="lbl"><span>חלון ההקשר</span><span class="n">0 טוקנים</span></div><div class="tr" style="height:30px"><div class="fill"></div></div></div>`));
    stack(s, 'ctx', 560, 190);
    A(s, 'ctx').style.width = '640px';
    actor(s, 'llm', 210, 330, '🧠', 'LLM', 'k-llm');
  }, [
    // every step leaves its result on screen: nothing flies past and disappears
    C(300, 'Skill = תיקייה עם הוראות מקצועיות למשימה מסוימת'),
    T(300, (s) => show(s, ...SKILLS.map((_, i) => 'sk' + i))),

    C(3400, 'בהקשר נמצאים <b>רק השם והתיאור</b> של כל Skill: כ-30 טוקנים לכל אחד'),
    T(3500, (s) => { $('.ctxbar', s).style.opacity = 1; card(s, 'ctx', '📁 Skills: <bdi dir="ltr" class="names"></bdi>', 'sum'); }),
    ...SKILLS.map((k, i) => T(3900 + i * 700, (s) => {
      SKILLS.forEach((_, j) => hot(s, 'sk' + j, j === i));
      const names = $('.names', s); names.textContent += (i ? ' · ' : '') + k;
      $('.ctxbar .fill', s).style.width = (i + 1) * 3 + '%';
      $('.ctxbar .n', s).textContent = (i + 1) * 30 + ' טוקנים';
    })),
    T(7600, (s) => SKILLS.forEach((_, j) => hot(s, 'sk' + j, false))),

    C(9000, 'מגיעה משימה שמתאימה לאחד מהם…'),
    T(9100, (s) => { show(s, 'llm'); bubble(s, 'llm', '"יש לי רעיון להרצאה, תכתוב תקציר"', 0); }),

    C(12000, 'המודל מזהה ש-<bdi>talk-abstract</bdi> מתאים, ו<b>מבקש לטעון אותו</b>'),
    T(12100, (s) => pkt(s, 'llm', { x: 560, y: 360 }, 'load_skill("talk-abstract")', 'json')),

    C(15000, 'ה-Harness טוען את <b>ההוראות המלאות</b>, רק של ה-Skill הזה'),
    T(15100, (s) => { hot(s, 'sk0'); pkt(s, 'sk0', { x: 560, y: 300 }, '📄 SKILL.md המלא', 'res', 'keep'); }),
    T(16900, (s) => {
      $$('.pkt.keep', s).forEach((p) => p.remove());
      card(s, 'ctx', '📄 <bdi dir="ltr">talk-abstract/SKILL.md</bdi>: מבנה, כללים, דוגמה', 'u');
      $('.ctxbar .fill', s).style.width = '32%'; $('.ctxbar .n', s).textContent = '~1,000 טוקנים';
    }),

    C(19000, 'גם עם מאה Skills, בהקשר יש רק <b>3,000</b> טוקנים'),
    T(19100, (s) => { hot(s, 'sk0', false); card(s, 'ctx', '✅ <bdi dir="ltr">100 × 30 = 3,000</bdi> טוקנים'); }),
    C(22000, 'לטעון את כולם מראש? <b>200,000</b> טוקנים. החלון היה נחנק'),
    T(22100, (s) => card(s, 'ctx', '❌ <bdi dir="ltr">100 × 2,000 = 200,000</bdi> טוקנים')),
    C(25200, 'ככה סוכן יכול לדעת <b>המון</b>, בלי לחנוק את חלון ההקשר'),
  ]);

  // ===================================================================
  // 🎬 Skills over MCP
  // ===================================================================
  register('s-vid-mcpskills', 'v-mcpskills', 23000, (s) => {
    actor(s, 'server', 300, 200, '🔌', 'שרת MCP של הקהילה', 'k-mcp');
    stack(s, 'srv', 300, 280);
    actor(s, 'harness', 1170, 200, '⚙️', 'Harness', 'k-harness');
    stack(s, 'reg', 1170, 280);
  }, [
    C(300, 'החדש ביותר: שרת MCP שמביא <b>גם Tools וגם Skills</b>'),
    T(300, (s) => { show(s, 'server'); setTimeout(() => { card(s, 'srv', '🔧 list_audience_submissions'); card(s, 'srv', '🔧 publish_page'); card(s, 'srv', '📁 skill://event-announcement', 'sum'); }, 500); }),
    T(2400, (s) => { show(s, 'harness'); card(s, 'reg', '📁 talk-abstract · מקומי'); }),
    C(3600, '<b>skills/list</b>: השרת שולח רק שם, תיאור, ורשימת קבצים עם חתימת sha256'),
    T(3700, (s) => pkt(s, 'harness', 'server', 'skills/list', 'mcp')),
    T(5000, (s) => pkt(s, 'server', 'harness', 'event-announcement + sha256', 'mcp')),
    T(6200, (s) => card(s, 'reg', '🔌 event-announcement · משרת MCP', 'sum')),
    C(7600, 'ה-Harness מאחד את הכל לרשימה אחת: Skills מקומיים + Skills מכל שרת'),
    C(11000, 'כשצריך: <b>resources/read</b> מביא את ה-SKILL.md'),
    T(11100, (s) => pkt(s, 'harness', 'server', 'resources/read skill://…/SKILL.md', 'mcp')),
    T(12500, (s) => pkt(s, 'server', 'harness', '📄 SKILL.md', 'res')),
    C(13800, 'ובודק: 🔐 החתימה תואמת? ⚠️ ומסמן אותו כתוכן <b>חיצוני, לא אמין</b>'),
    T(13900, (s) => { card(s, 'reg', '🔐 sha256 ✓'); setTimeout(() => card(s, 'reg', '⚠️ untrusted content'), 500); }),
    C(17400, 'מי שמחזיק את המערכת מפרסם גם את <b>הנוהל</b>. מעדכנים פעם אחת, וכל הסוכנים מקבלים'),
  ]);

  // ===================================================================
  // 🎬 Human in the loop
  // ===================================================================
  register('s-vid-hitl', 'v-hitl', 21000, (s) => {
    actor(s, 'agent', 1150, 200, '🤖', 'הסוכן', 'k-harness');
    actor(s, 'web', 260, 200, '🌐', 'האינטרנט', 'k-ext');
    actor(s, 'human', 728, 395, '🙋', 'אתם', '');
  }, [
    C(300, 'הסוכן מוכן לפעולה ציבורית: לפרסם עמוד באינטרנט'),
    T(300, (s) => show(s, 'agent', 'web')),
    T(2000, (s) => { const p = pkt(s, 'agent', { x: 728, y: 200 }, 'publish_page(…)', 'json', true); p.classList.add('hold'); }),
    C(3300, 'לפני Tool "מסוכן", ה-Harness <b>עוצר את הלולאה</b>'),
    T(3300, (s) => big(s, 728, 110, '✋', 0)),
    C(5200, 'ושואל בן אדם'),
    T(5200, (s) => { show(s, 'human'); bubble(s, 'human', 'לאשר פרסום?', 0); }),
    T(7600, (s) => { $('.bubble', A(s, 'human')).textContent = '✅ מאשר'; $$('.big', s).forEach((b) => b.remove()); }),
    T(8200, (s) => { const p = $('.pkt', s); p.style.left = '260px'; setTimeout(() => { p.style.opacity = 0; bubble(s, 'web', '✨ פורסם', 0); }, 1000); }),
    C(8600, 'רק אחרי האישור, הפעולה ממשיכה'),
    C(11400, 'ולפעמים הסוכן פשוט <b>שואל</b>: ask_user'),
    T(11400, (s) => { $('.bubble', A(s, 'human')).classList.remove('in'); $('.bubble', A(s, 'web')).classList.remove('in'); bubble(s, 'agent', 'איזה תאריך נוח לכם?', 0); }),
    T(12600, (s) => { const b = $('.bubble', A(s, 'agent')); b.insertAdjacentHTML('beforeend', '<div class="opts"><span>שלישי 29.12</span><span>רביעי 30.12</span><span>שלישי 12.1</span></div>'); }),
    T(14600, (s) => $$('.opts span', s)[0].classList.add('pick')),
    C(16200, 'זה קוד ב-Harness, לא "בקשה מנומסת" בפרומפט. <b>הסוכן כותב, האדם מחליט</b>'),
  ]);
})();
