/* ===== Deck engine + live harness console =====
 * Keys: ← / PageDown / Space = next (RTL), → / PageUp = back, N = speaker notes, A = admin panel, F = fullscreen
 */
(() => {
  // ---------- presenter key (needed when served through cloudflared) ----------
  const qs = new URLSearchParams(location.search);
  if (qs.get('key')) {
    localStorage.setItem('demoKey', qs.get('key'));
    document.cookie = 'demo_key=' + qs.get('key') + '; path=/; SameSite=Lax; max-age=2592000';
    history.replaceState(null, '', location.pathname + location.hash);
  }
  const KEY = localStorage.getItem('demoKey') || '';
  const api = (path, opts = {}) => fetch(path, {
    ...opts, headers: { 'Content-Type': 'application/json', 'X-Demo-Key': KEY, ...(opts.headers || {}) },
  });
  const getJson = async (path) => (await api(path)).json();
  const postJson = async (path, body) => (await api(path, { method: 'POST', body: JSON.stringify(body || {}) })).json();
  window.deckApi = { api, getJson, postJson };

  // ---------- helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');

  function jsonHtml(value) {
    let obj = value;
    if (typeof value === 'string') { try { obj = JSON.parse(value); } catch { return esc(value); } }
    const s = JSON.stringify(obj, null, 2);
    return esc(s).replace(/(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g,
      (m, str, colon, kw) => str ? (colon ? `<span class="j-key">${str}</span>${colon}` : `<span class="j-str">${str}</span>`)
        : kw ? `<span class="j-kw">${m}</span>` : `<span class="j-num">${m}</span>`);
  }
  window.jsonHtml = jsonHtml;

  /** Small Markdown renderer for the chat (headings, bold, code, links, lists, tables). */
  function md(src) {
    const lines = esc(src || '').split('\n');
    const out = []; let list = null; let table = null;
    const inline = (t) => t.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank">$2</a>');
    const flush = () => { if (list) { out.push(`<${list.t}>${list.items.join('')}</${list.t}>`); list = null; }
      if (table) { out.push('<table>' + table.map((r, i) => '<tr>' + r.map((c) => i === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</table>'); table = null; } };
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (/^\|.*\|$/.test(line.trim())) { if (/^\|[\s:-|]+\|$/.test(line.trim())) continue; table = table || []; table.push(line.trim().slice(1, -1).split('|').map((c) => c.trim())); continue; }
      let m;
      if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (!list || list.t !== 'ul') { flush(); list = { t: 'ul', items: [] }; } list.items.push(`<li>${inline(m[1])}</li>`); continue; }
      if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (!list || list.t !== 'ol') { flush(); list = { t: 'ol', items: [] }; } list.items.push(`<li>${inline(m[1])}</li>`); continue; }
      flush();
      if ((m = line.match(/^(#{1,4})\s+(.*)/))) { out.push(`<h3>${inline(m[2])}</h3>`); continue; }
      if (line.trim() === '') continue;
      out.push(`<p>${inline(line)}</p>`);
    }
    flush();
    return out.join('');
  }
  window.mdHtml = md;

  // ---------- slides ----------
  const slides = $$('.slide');
  let cur = 0;
  const stage = $('#stage');
  function fit() {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.transform = `scale(${s})`;
  }
  addEventListener('resize', fit); fit();

  function show(i) {
    cur = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((s, j) => s.classList.toggle('active', j === cur));
    $('#progress').style.width = ((cur + 1) / slides.length * 100) + '%';
    $('#pageno').textContent = `${cur + 1} / ${slides.length}`;
    const notes = $('aside.notes', slides[cur]);
    $('#notes-body').innerHTML = notes ? notes.innerHTML : '<i>אין הערות לשקופית הזו</i>';
    history.replaceState(null, '', '#' + (cur + 1));
    if (document.activeElement && !slides[cur].contains(document.activeElement)) document.activeElement.blur();
    slides[cur].dispatchEvent(new CustomEvent('enter'));
  }
  window.deckGo = show;
  const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  addEventListener('keydown', (e) => {
    if (typing()) {
      if (e.key === 'Escape') document.activeElement.blur();
      if (e.key !== 'PageDown' && e.key !== 'PageUp') return; // presentation clickers always navigate
      document.activeElement.blur();
    }
    if (['ArrowLeft', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); show(cur + 1); }
    else if (['ArrowRight', 'PageUp'].includes(e.key)) { e.preventDefault(); show(cur - 1); }
    else if (e.key === 'Escape') { $('#notes').classList.remove('show'); $('#admin').classList.remove('show'); $('#subs').classList.remove('show'); }
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(slides.length - 1);
    // e.code = physical key, so it also works with a Hebrew keyboard layout
    else if (e.code === 'KeyN') $('#notes').classList.toggle('show');
    else if (e.code === 'KeyA') $('#admin').classList.toggle('show');
    else if (e.code === 'KeyF') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  });
  $('#prev').onclick = () => show(cur - 1);
  $('#next').onclick = () => show(cur + 1);
  $('#notes-btn').onclick = () => $('#notes').classList.toggle('show');
  $('#notes-close').onclick = () => $('#notes').classList.remove('show');
  $('#admin-btn').onclick = () => $('#admin').classList.toggle('show');

  // ---------- building blocks ----------
  const FEATURES = [
    ['session', '💬 זיכרון שיחה', 'k-session'],
    ['memory', '📒 זיכרון ארוך', 'k-memory'],
    ['tools', '🔧 Tools', 'k-tools'],
    ['mcp', '🔌 MCP', 'k-mcp'],
    ['rag', '📚 RAG', 'k-rag'],
    ['agentsMd', '📜 AGENTS.md', 'k-agents'],
    ['skills', '🎓 Skills', 'k-skills'],
    ['mcpSkills', '🎓 Skills מ-MCP', 'k-skills'],
    ['approval', '🙋 אדם בלולאה', 'k-human'],
  ];
  const KIND_ICON = { local: '🔧', memory: '📒', mcp: '🔌', skill: '🎓', human: '🙋' };
  const SECTION_ORDER = ['base', 'agents', 'memory', 'mcp', 'skills', 'rag', 'tools', 'history', 'user'];
  const SECTION_LABEL = { base: 'הוראות Harness', agents: 'AGENTS.md', memory: 'MEMORY.md', mcp: 'הוראות שרת MCP', skills: 'אינדקס Skills', rag: 'RAG: קטעים שנשלפו', tools: 'הגדרות Tools', history: 'היסטוריית השיחה', user: 'ההודעה שלך' };

  // ===== The live console =====
  function mountConsole(host) {
    const cfg = {
      features: (host.dataset.features || '').split(',').filter(Boolean),
      toggles: (host.dataset.toggles || '').split(',').filter(Boolean),
      prompts: JSON.parse(host.dataset.prompts || '[]'),
      tab: host.dataset.tab || 'loop',
      session: host.dataset.session || ('s' + Math.random().toString(36).slice(2, 7)),
      wide: host.hasAttribute('data-wide-chat'),
      hideChips: host.hasAttribute('data-hide-chips'),
    };
    const state = Object.fromEntries(FEATURES.map(([k]) => [k, cfg.features.includes(k)]));
    let sessionId = cfg.session + '-' + Date.now().toString(36);
    const slide = host.closest('.slide');

    const root = el(`
      <div class="console ${cfg.wide ? 'wide-chat' : ''}">
        <div class="chat">
          <div class="chat-head">
            <div class="chips"></div><span class="spacer"></span>
            <button class="btn ghost newsess" title="שיחה חדשה" style="font-size:14px;padding:5px 10px">🔄 שיחה חדשה</button>
          </div>
          <div class="msgs"></div>
          <div class="suggest"></div>
          <form class="composer"><input class="txt" placeholder="כתבו לסוכן…" autocomplete="off"><button class="btn">שלח</button></form>
        </div>
        <div class="inspector">
          <div class="tabs">
            <button class="tab" data-t="context">🪟 חלון ההקשר</button>
            <button class="tab" data-t="loop">🔁 הלולאה <span class="badge" data-b="loop">0</span></button>
            <button class="tab" data-t="json">{ } מה נשלח למודל</button>
            <button class="tab" data-t="wire">🔌 MCP על החוט <span class="badge" data-b="wire">0</span></button>
          </div>
          <div class="pane" data-p="context"><div class="empty">שלחו הודעה, ונראה בדיוק מה נכנס לחלון ההקשר של המודל</div></div>
          <div class="pane" data-p="loop"><div class="empty">כאן נראה כל צעד של ה-Harness: קריאה למודל, Tools, תוצאות</div></div>
          <div class="pane" data-p="json"><div class="empty">ה-JSON המלא של הקריאה האחרונה למודל</div></div>
          <div class="pane" data-p="wire"><div class="empty">הודעות JSON-RPC בין ה-Harness לשרת ה-MCP</div></div>
        </div>
      </div>`);
    host.replaceWith(root);
    const msgs = $('.msgs', root), input = $('input', root), chips = $('.chips', root);
    const panes = Object.fromEntries($$('.pane', root).map((p) => [p.dataset.p, p]));
    const badges = Object.fromEntries($$('.badge', root).map((b) => [b.dataset.b, b]));
    const counts = { loop: 0, wire: 0 };

    function selectTab(t) { $$('.tab', root).forEach((b) => b.classList.toggle('on', b.dataset.t === t)); Object.entries(panes).forEach(([k, p]) => p.classList.toggle('on', k === t)); }
    $$('.tab', root).forEach((b) => b.onclick = () => selectTab(b.dataset.t));
    selectTab(cfg.tab);

    function renderChips() {
      chips.innerHTML = '';
      if (cfg.hideChips) return;
      for (const [k, label, cls] of FEATURES) {
        const isToggle = cfg.toggles.includes(k);
        if (!state[k] && !isToggle) continue;
        const c = el(`<span class="chip ${cls} ${state[k] ? 'on' : ''} ${isToggle ? 'toggle' : ''}" data-k="${k}">${label}</span>`);
        if (isToggle) c.onclick = () => {
          state[k] = !state[k]; renderChips();
          // new conditions: the inspector starts clean (the conversation, and its memory, stay)
          clearInspector();
          addMsg('bot', `${label}: ${state[k] ? 'דולק ✅' : 'כבוי ⛔'}`, 'thinking divider');
        };
        chips.append(c);
      }
    }
    renderChips();
    const flashChip = (k) => { const c = $(`.chip[data-k="${k}"]`, chips); if (c) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); } };

    const sug = $('.suggest', root);
    cfg.prompts.forEach((p) => { const b = el(`<button>${esc(p)}</button>`); b.onclick = () => send(p); sug.append(b); });

    $('.newsess', root).onclick = () => {
      sessionId = cfg.session + '-' + Date.now().toString(36);
      msgs.innerHTML = ''; addMsg('bot', '🔄 שיחה חדשה. היסטוריית השיחה ריקה.', 'thinking');
      clearInspector();
      slide?.dispatchEvent(new CustomEvent('harness', { detail: { type: 'newsession', data: {} } }));
    };

    /** a clean inspector (the MCP wire log is kept: the connection is not per conversation) */
    function clearInspector() {
      panes.loop.innerHTML = '<div class="empty">כאן נראה כל צעד של ה-Harness: קריאה למודל, Tools, תוצאות</div>';
      panes.json.innerHTML = '<div class="empty">ה-JSON המלא של הקריאה האחרונה למודל</div>';
      panes.context.innerHTML = '<div class="empty">שלחו הודעה, ונראה בדיוק מה נכנס לחלון ההקשר של המודל</div>';
      counts.loop = 0; badges.loop.textContent = 0;
      epoch++;
    }

    function addMsg(who, html, extra = '') {
      const m = el(`<div class="msg ${who} ${extra}"></div>`); m.innerHTML = html; msgs.append(m); msgs.scrollTop = msgs.scrollHeight; return m;
    }
    let epoch = 0, runEpoch = 0; // a run started before a reset no longer writes to the inspector
    const stale = () => runEpoch !== epoch;
    function addEv(cls, icon, headHtml, bodyHtml = '', kindVar) {
      if (stale()) return null;
      if (counts.loop === 0 && panes.loop.querySelector('.empty')) panes.loop.innerHTML = '<div class="tl"></div>';
      const tl = $('.tl', panes.loop) || panes.loop.appendChild(el('<div class="tl"></div>'));
      const e = el(`<div class="ev ${cls}"><div class="ico">${icon}</div><div class="body"><div class="h">${headHtml}</div>${bodyHtml}</div></div>`);
      if (kindVar) e.style.setProperty('--c', `var(--c-${kindVar})`);
      tl.append(e); counts.loop++; badges.loop.textContent = counts.loop; panes.loop.scrollTop = panes.loop.scrollHeight;
      return e;
    }
    function addWire(ex) {
      if (counts.wire === 0) panes.wire.innerHTML = '<div class="wirelog"></div>';
      const log = $('.wirelog', panes.wire);
      log.append(el(`<div class="wire-item"><div class="wh">→ <b>${esc(ex.method)}</b><span style="margin-left:auto;color:var(--dim)">JSON-RPC over HTTP POST /mcp</span></div>
        <div class="wb"><pre class="code">${jsonHtml(ex.request)}</pre><pre class="code">${ex.response ? jsonHtml(ex.response) : '<span class="j-kw">202 Accepted (notification)</span>'}</pre></div></div>`));
      counts.wire++; badges.wire.textContent = counts.wire; panes.wire.scrollTop = panes.wire.scrollHeight;
    }

    function renderContext(d, lastPrompt) {
      if (stale()) return;
      const parts = [];
      for (const s of d.sections) parts.push({ key: s.key, label: s.label === 'Harness' ? SECTION_LABEL.base : s.label, tokens: s.tokens, text: s.text });
      if (d.tools.length) parts.push({ key: 'tools', label: `${SECTION_LABEL.tools} (${d.tools.length})`, tokens: d.tools.reduce((a, t) => a + t.tokens, 0),
        text: d.tools.map((t) => `${KIND_ICON[t.kind] || '🔧'} ${t.name}: ${t.description}\n${t.schema}`).join('\n\n'), ltr: true });
      parts.push({ key: 'history', label: `${SECTION_LABEL.history} (${d.history.messages} הודעות)`, tokens: d.history.tokens, text: d.history.messages ? 'כל ההודעות הקודמות נשלחות שוב, בכל פעם.' : 'ריק: המודל לא יודע מה נאמר קודם.' });
      parts.push({ key: 'user', label: SECTION_LABEL.user, tokens: d.user.tokens, text: d.user.text });
      const total = parts.reduce((a, p) => a + p.tokens, 0);
      const scale = Math.max(total, 1200);
      panes.context.innerHTML = `
        <div class="ctx-total"><span>מה המודל רואה (הערכה): <b>${fmt(total)}</b> טוקנים</span><span class="dim">${lastPrompt ? 'בפועל בקריאה האחרונה: ' + fmt(lastPrompt) : ''} · חלון של 400K</span></div>
        <div class="ctx-bar">${parts.map((p) => `<div class="k-${p.key}" title="${esc(p.label)}: ${p.tokens}" style="width:${p.tokens / scale * 100}%"></div>`).join('')}</div>
        ${parts.map((p) => `<details class="ctx-sec k-${p.key}"><summary><span class="t">■</span>${esc(p.label)}<span class="n">${fmt(p.tokens)} tok</span></summary><pre class="${p.ltr ? '' : 'rtl'}">${esc(p.text)}</pre></details>`).join('')}`;
    }

    let busy = false;
    async function send(text) {
      runEpoch = epoch;
      text = (text ?? input.value).trim();
      if (!text || busy) return;
      busy = true; input.value = '';
      addMsg('user', esc(text));
      const pending = addMsg('bot', '<span class="dots">חושב…</span>', 'thinking');
      if (counts.loop) addEv('', '·', '<span class="dim">— הודעה חדשה —</span>');
      let lastPrompt = 0, contextData = null;
      const features = { ...state };
      const emit = (type, data) => slide?.dispatchEvent(new CustomEvent('harness', { detail: { type, data, features } }));
      try {
        const res = await api('/api/run', { method: 'POST', body: JSON.stringify({ sessionId, text, features }) });
        if (!res.ok) throw new Error('HTTP ' + res.status + (res.status === 401 ? ' — חסר מפתח מציג (?key=…)' : ''));
        const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
            let ev = 'message', data = '';
            for (const l of chunk.split('\n')) { if (l.startsWith('event:')) ev = l.slice(6).trim(); else if (l.startsWith('data:')) data += l.slice(5); }
            if (!data) continue;
            const d = JSON.parse(data);
            handle(ev, d); emit(ev, d);
          }
        }
      } catch (e) {
        pending.remove(); addMsg('err', '⚠️ ' + esc(e.message));
      } finally { busy = false; input.focus({ preventScroll: true }); }

      function handle(ev, d) {
        switch (ev) {
          case 'context': contextData = d; renderContext(d); break;
          case 'rag': flashChip('rag');
            addEv('', '📚', `<b>RAG</b> נשלפו ${d.hits.length} קטעים רלוונטיים`, `<details><summary>הצג</summary>${d.hits.map((h) => `<div class="hit"><span class="sc">${h.score.toFixed(3)}</span><b>${esc(h.source)}</b> › ${esc(h.heading)}</div>`).join('')}</details>`, 'rag');
            break;
          case 'llm_request':
            if (!stale()) panes.json.innerHTML = `<div class="dim" style="margin-bottom:6px">POST /v1/chat/completions · צעד ${d.step} · ${d.messages.length} הודעות · ${d.tools.length} Tools</div><pre class="code" style="max-height:none">${jsonHtml({ model: '…', messages: d.messages, tools: d.tools.map((n) => ({ type: 'function', function: { name: n, parameters: '…' } })) })}</pre>`;
            addEv('llm', '🧠', `<b>קריאה למודל #${d.step}</b><span>שולחים ${d.messages.length} הודעות${d.tools.length ? ' + ' + d.tools.length + ' הגדרות Tools' : ''}</span>`);
            break;
          case 'llm_response': {
            lastPrompt = d.usage.prompt; if (contextData) renderContext(contextData, lastPrompt);
            const meta = `<span class="meta">${(d.ms / 1000).toFixed(1)}s · ${fmt(d.usage.prompt)}→${fmt(d.usage.completion)} tok</span>`;
            if (d.toolCalls.length) addEv('llm', '🧠', `<span>המודל לא עונה. הוא <b>מבקש להריץ ${d.toolCalls.length === 1 ? 'Tool' : d.toolCalls.length + ' Tools'}</b></span>${meta}`,
              `<pre class="code">${jsonHtml(d.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })))}</pre>`);
            else addEv('answer', '💬', `<b>המודל עונה</b>${meta}`);
            break;
          }
          case 'tool_call': {
            const k = { local: 'tools', memory: 'memory', mcp: 'mcp', skill: 'skills', human: 'human' }[d.kind] || 'tools';
            flashChip(k === 'skills' ? (d.name && state.mcpSkills && !state.skills ? 'mcpSkills' : 'skills') : k === 'human' ? 'approval' : k);
            const tag = el(`<span class="tool-tag k-${k}">${KIND_ICON[d.kind] || '🔧'} ${esc(d.name)}</span>`);
            pending.innerHTML = pending.innerHTML.replace('<span class="dots">חושב…</span>', ''); pending.append(tag);
            addEv('', KIND_ICON[d.kind] || '🔧', `<b>ה-Harness מריץ: ${esc(d.name)}</b><span class="meta">${esc(d.kind)}</span>`, `<pre class="code">${jsonHtml(d.arguments)}</pre>`, k);
            break;
          }
          case 'tool_result': {
            const k = { local: 'tools', memory: 'memory', mcp: 'mcp', skill: 'skills', human: 'human' }[d.kind] || 'tools';
            const r = String(d.result);
            addEv('', d.denied ? '⛔' : '📦', `<span>תוצאה מ-<b>${esc(d.name)}</b> חוזרת למודל</span><span class="meta">${d.ms}ms · ${fmt(r.length)} chars</span>`,
              `<details ${r.length < 260 ? 'open' : ''}><summary>הצג תוצאה</summary><pre class="code">${jsonHtml(r)}</pre></details>`, k);
            break;
          }
          case 'mcp_wire': addWire(d); break;
          case 'approval': askCard(d, true); addEv('', '✋', `<b>עצירה: מחכה לאישור אנושי</b><span>${esc(d.name)}</span>`, '', 'human'); break;
          case 'question': askCard(d, false); addEv('', '🙋', `<b>ask_user</b><span>המודל שואל אתכם</span>`, '', 'human'); break;
          case 'final':
            pending.classList.remove('thinking');
            pending.innerHTML = [...pending.querySelectorAll('.tool-tag')].map((t) => t.outerHTML).join('') + md(d.text);
            addEv('answer', '✅', `<b>סיום</b><span>${d.steps} ${d.steps === 1 ? 'קריאה' : 'קריאות'} למודל · ${fmt(d.promptTokens + d.completionTokens)} טוקנים בסך הכל</span>`);
            msgs.scrollTop = msgs.scrollHeight;
            break;
          case 'error': pending.remove(); addMsg('err', '⚠️ ' + esc(d.message)); break;
        }
      }
      function askCard(d, isApproval) {
        let args = {}; try { args = JSON.parse(d.arguments || '{}'); } catch {}
        const card = el(`<div class="ask-card"><div class="q">${isApproval ? `✋ הסוכן רוצה להריץ <code>${esc(d.name)}</code>. לאשר?` : '🙋 ' + esc(d.question)}</div>
          ${isApproval && args.markdown ? `<pre>${esc(args.title || '')}\n\n${esc(args.markdown)}</pre>` : ''}${isApproval && args.text ? `<pre>✈️ טלגרם:\n\n${esc(args.text)}</pre>` : ''}<div class="opts"></div></div>`);
        const opts = $('.opts', card);
        const choices = isApproval ? [['approve', '✅ אשר ופרסם', 'ok'], ['deny', '⛔ דחה', 'bad']] : d.options.map((o) => [o, o, '']);
        for (const [val, label, cls] of choices) {
          const b = el(`<button class="btn ${cls}">${esc(label)}</button>`);
          b.onclick = async () => { $$('button', card).forEach((x) => x.disabled = true); card.classList.add('done'); b.style.outline = '3px solid #fff'; await postJson('/api/approve', { approvalId: d.approvalId, answer: val }); };
          opts.append(b);
        }
        msgs.insertBefore(card, pending); msgs.scrollTop = msgs.scrollHeight;
      }
    }
    $('form', root).onsubmit = (e) => { e.preventDefault(); send(); };
    return { send, addWire, selectTab, state, root, reset: () => $('.newsess', root).click() };
  }
  window.consoles = {};
  $$('.console-mount').forEach((h) => { const id = h.dataset.id; const c = mountConsole(h); if (id) window.consoles[id] = c; });

  // ---------- admin ----------
  (async () => {
    try {
      const cfg = await getJson('/api/config');
      window.deckConfig = cfg;
      $('#admin-urls').innerHTML = `deck: ${esc(cfg.publicUrl)}/?key=…<br>join: ${esc(cfg.joinUrl)}`;
      $$('[data-qr]').forEach((img) => { const target = img.dataset.qr === 'join' ? cfg.joinUrl : cfg.publicUrl + img.dataset.qr; img.src = '/api/public/qr?text=' + encodeURIComponent(target); });
      $$('[data-url]').forEach((s) => { s.textContent = (s.dataset.url === 'join' ? cfg.joinUrl : cfg.publicUrl + s.dataset.url).replace(/^https?:\/\//, ''); });
    } catch (e) { console.warn(e); }
  })();
  $('#admin-reset').onclick = async () => { await postJson('/api/admin/reset'); alert('אופס: זיכרון, שיחות ועמודים נמחקו. ההגשות של הקהל נשארו.'); };
  $('#admin-reset-all').onclick = async () => { if (confirm('למחוק גם את כל ההגשות של הקהל?')) { await postJson('/api/admin/reset?submissions=true'); alert('הכל נמחק'); } };
  $('#admin-samples').onclick = async () => { const r = await postJson('/api/admin/sample-submissions'); alert('נוספו הגשות לדוגמה. סה"כ: ' + r.count); };
  async function tgButton(r) {
    r = r || await getJson('/api/telegram');
    $('#admin-tg').textContent = !r.configured ? '✈️ טלגרם: לא מוגדר' : r.live ? '✈️ טלגרם: 🔴 LIVE (לחץ לחזרה)' : '✈️ טלגרם: מצב חזרה (לחץ ל-LIVE)';
    $('#admin-tg').dataset.live = r.live ? '1' : '';
  }
  tgButton().catch(() => {});
  $('#admin-tg').onclick = async () => {
    const goLive = !$('#admin-tg').dataset.live;
    if (goLive && !confirm('ממצב זה, הודעות שתאשר יישלחו באמת לערוץ הטלגרם. להמשיך?')) return;
    tgButton(await postJson('/api/telegram/mode?live=' + goLive));
  };
  $('#admin-connect').onclick = async () => { const r = await postJson('/api/mcp/connect'); alert(r.connected ? 'מחובר: ' + r.tools.join(', ') : 'נכשל'); };

  // ---------- audience counter ----------
  async function pollAudience() {
    try { const a = await getJson('/api/audience'); $$('[data-audience-count]').forEach((s) => s.textContent = a.count); window.lastAudience = a; } catch {}
  }
  pollAudience(); setInterval(pollAudience, 4000);

  // ---------- submissions: see them all, delete the off-topic ones ----------
  async function renderSubs() {
    const a = await getJson('/api/audience');
    $$('[data-audience-count]').forEach((s) => s.textContent = a.count);
    $('#subs-n').textContent = '(' + a.count + ')';
    $('#subs-list').innerHTML = a.submissions.length ? a.submissions.slice().reverse().map((s) => `<div class="sub">
        <div class="txt">${s.topic ? `<b>${esc(s.topic)}</b>` : ''}${s.question ? `<div class="q">❓ ${esc(s.question)}</div>` : ''}
        <div class="who">${esc(s.name || 'אנונימי')} · ${new Date(s.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div></div>
        <button class="del" data-id="${s.id}" title="מחק">🗑️</button></div>`).join('') : '<div class="dim">עוד אין הגשות</div>';
  }
  $$('.subs-open').forEach((b) => b.addEventListener('click', () => { $('#admin').classList.remove('show'); $('#subs').classList.add('show'); renderSubs(); }));
  $('#subs').addEventListener('click', async (e) => {
    if (e.target === e.currentTarget || e.target.closest('.close')) { $('#subs').classList.remove('show'); return; }
    const del = e.target.closest('.del');
    if (!del) return;
    del.disabled = true;
    await api('/api/audience/' + del.dataset.id, { method: 'DELETE' });
    renderSubs();
  });

  addEventListener('hashchange', () => { const n = (parseInt(location.hash.slice(1), 10) || 1) - 1; if (n !== cur) show(n); });
  show(Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1));
})();
