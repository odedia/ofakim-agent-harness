/* Slide-specific widgets. Each one only talks to the harness API. */
(() => {
  const { getJson, postJson, api } = window.deckApi;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const on = (slideId, type, fn) => $('#' + slideId).addEventListener('harness', (e) => e.detail.type === type && fn(e.detail.data, e.detail));
  const onEnter = (slideId, fn) => $('#' + slideId).addEventListener('enter', fn);

  // ===== 3. Token game =====
  let tgBase = '', tgAdded = '', tgTop = [];
  const tgRender = () => { $('#tg-text').innerHTML = esc(tgBase) + '<span class="added">' + esc(tgAdded) + '</span><span class="dim">▍</span>'; };
  function tgBars(top, picked) {
    tgTop = top;
    $('#tg-bars').innerHTML = top.map((t, i) => `<div class="bar ${i === picked ? 'picked' : ''}" data-i="${i}"><div class="tk">${esc(t.token.replace(/ /g, '␣').replace(/\n/g, '⏎'))}</div><div class="track"><div class="fill" style="width:${Math.max(1, t.p * 100)}%"></div></div><div class="pct">${(t.p * 100).toFixed(1)}%</div></div>`).join('');
    $$('#tg-bars .bar').forEach((b) => b.onclick = () => { if (!tgBusy) tgPick(+b.dataset.i); });
  }
  async function tgPredict() {
    $('#tg-bars').style.opacity = .5;
    const r = await postJson('/api/llm/next', { text: tgBase + tgAdded });
    $('#tg-bars').style.opacity = 1;
    tgBars(r.top || []);
  }
  async function tgPick(i) { const b = $(`#tg-bars .bar[data-i="${i}"]`); if (b) b.classList.add('picked'); tgAdded += tgTop[i].token; tgRender(); await tgPredict(); }
  let tgBusy = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  $('#tg-reset').onclick = () => { if (tgBusy) return; tgBase = $('#tg-input').value; tgAdded = ''; tgRender(); tgPredict(); };
  // One model call writes all 12 tokens (sampled at the slider's temperature) and returns the
  // candidates for each one; we play them back at 300ms per token.
  $('#tg-auto').onclick = async () => {
    if (tgBusy) return;
    tgBusy = true;
    const btn = $('#tg-auto'); btn.disabled = true;
    if (!tgBase) { tgBase = $('#tg-input').value; tgRender(); }
    try {
      $('#tg-bars').style.opacity = .5;
      const r = await postJson('/api/llm/run', { text: tgBase + tgAdded, temperature: parseFloat($('#tg-temp').value), steps: 12 });
      $('#tg-bars').style.opacity = 1;
      for (const step of r.steps || []) {
        let top = step.top, picked = top.findIndex((t) => t.token === step.token);
        if (picked < 0) { top = [...top, { token: step.token, p: 0 }]; picked = top.length - 1; } // a long-shot pick
        tgBars(top, picked);
        tgAdded += step.token; tgRender();
        await sleep(300);
      }
      await tgPredict(); // ready for manual clicks from here
    } finally { tgBusy = false; btn.disabled = false; $('#tg-bars').style.opacity = 1; }
  };
  $('#tg-temp').oninput = () => $('#tg-tv').textContent = $('#tg-temp').value;
  $('#tg-input').onkeydown = (e) => { if (e.key === 'Enter') $('#tg-reset').click(); };
  tgBase = $('#tg-input').value; tgRender();

  // ===== 4. Raw HTTP call =====
  async function rawSend(text) {
    $('#raw-input').value = text;
    $('#raw-req').innerHTML = window.jsonHtml({ model: '…', messages: [{ role: 'user', content: text }] });
    $('#raw-res').innerHTML = '<span class="dim">…</span>';
    const r = await postJson('/api/llm/ask', { text });
    $('#raw-req').innerHTML = 'POST https://api.openai.com/v1/chat/completions\nAuthorization: Bearer sk-•••••\n\n' + window.jsonHtml(r.request);
    const slim = { ...r.response }; delete slim.system_fingerprint;
    $('#raw-res').innerHTML = window.jsonHtml(slim);
    $('#raw-ms').textContent = r.ms + 'ms';
  }
  $('#raw-send').onclick = () => rawSend($('#raw-input').value);
  $('#raw-input').onkeydown = (e) => { if (e.key === 'Enter') rawSend($('#raw-input').value); };
  $$('[data-raw]').forEach((b) => b.onclick = () => rawSend(b.dataset.raw));

  // ===== 6. MEMORY.md live view =====
  const memRefresh = async () => { const m = await getJson('/api/memory'); $('#mem-view').textContent = m.text; };
  onEnter('s-memory', memRefresh);
  on('s-memory', 'final', memRefresh);
  on('s-memory', 'tool_result', (d) => d.name === 'remember' && memRefresh());
  $('#mem-clear').onclick = async () => { await api('/api/memory', { method: 'DELETE' }); memRefresh(); };

  // ===== 8. Loop code highlighting =====
  let loopSteps = 0;
  const hot = (l) => { $$('#loopcode .ln').forEach((x) => x.classList.toggle('hot', x.dataset.l === l)); };
  on('s-loop', 'context', () => { loopSteps = 0; $('#loop-step').textContent = 0; hot('ctx'); });
  on('s-loop', 'llm_request', (d) => { loopSteps = d.step; $('#loop-step').textContent = d.step; hot(d.step === 1 ? 'call' : 'call2'); });
  on('s-loop', 'llm_response', () => hot('while')); // the loop checks: does it ask for a Tool?
  on('s-loop', 'tool_call', () => hot('run'));
  on('s-loop', 'tool_result', () => setTimeout(() => hot('add'), 150));
  on('s-loop', 'final', () => hot('ret'));

  // ===== 10. MCP connect / disconnect (one toggle button, next to the MCP chip) =====
  const NOT_CONNECTED = '<span class="dim" style="font-size:19px">עדיין לא מחובר: ה-Harness לא מכיר אף Tool של השרת.</span>';
  const toolsChips = (i) => `<span class="chip on k-mcp">✅ ${esc(i.server)}</span>` + i.tools.map((t) => `<span class="chip k-mcp" style="color:var(--ink)">🔧 ${esc(t)}</span>`).join('')
    + (i.skillsExtension ? (i.skills || []).map((k) => `<span class="chip k-skills" style="color:var(--ink)">🎓 ${esc(k)}</span>`).join('') : '');
  function showMcp(connected, info) {
    const btn = $('#mcp-connect');
    btn.dataset.connected = connected ? '1' : '';
    btn.textContent = connected ? '🔌 MCP · מחובר ✅' : '🔌 MCP · התחבר';
    btn.title = connected ? 'לחצו כדי לנתק' : 'לחצו כדי להתחבר לשרת';
    btn.classList.toggle('on', connected);
    btn.classList.toggle('pulse', !connected);
    $('#mcp-tools').innerHTML = connected ? toolsChips(info) : NOT_CONNECTED;
  }
  async function mcpConnect(targetConsole) {
    const btn = $('#mcp-connect'); btn.disabled = true; btn.textContent = '…מתחבר';
    try {
      const r = await postJson('/api/mcp/connect');
      (r.wire || []).forEach((w) => targetConsole?.addWire(w));
      targetConsole?.selectTab('wire');
      showMcp(true, r);
      window.lastConnectWire = r.wire;
      return r;
    } catch (e) { btn.textContent = '⚠️ נכשל, נסה שוב'; }
    finally { btn.disabled = false; }
  }
  async function mcpDisconnect() {
    await postJson('/api/mcp/disconnect');
    showMcp(false);
  }
  $('#mcp-connect').onclick = () => ($('#mcp-connect').dataset.connected ? mcpDisconnect() : mcpConnect(window.consoles.mcp));
  // one control: the MCP chip itself is the connect / disconnect switch on this slide
  (() => {
    const chip = $('.chip[data-k="mcp"]', window.consoles.mcp.root), btn = $('#mcp-connect');
    if (chip) { chip.replaceWith(btn); btn.className = 'chip k-mcp toggle-mcp pulse'; }
  })();
  // the connection is shared by every open deck: show the real state whenever the slide opens
  onEnter('s-mcp2', async () => {
    const i = await getJson('/api/mcp');
    showMcp(!!i.connected, i);
  });

  // ===== 11. RAG map =====
  const DOC_COLORS = ['#38bdf8', '#fbbf24', '#f472b6', '#4ade80', '#a78bfa', '#fb923c', '#2dd4bf'];
  let rag = null;
  const W = 1000, H = 620, PAD = 50;
  function ragScale(chunks, extra = []) {
    const xs = chunks.map((c) => c.xy[0]).concat(extra.map((p) => p[0])), ys = chunks.map((c) => c.xy[1]).concat(extra.map((p) => p[1]));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return (p) => [PAD + (p[0] - x0) / (x1 - x0 || 1) * (W - 2 * PAD), PAD + (p[1] - y0) / (y1 - y0 || 1) * (H - 2 * PAD)];
  }
  function ragDraw(query) {
    if (!rag) return;
    const docs = [...new Set(rag.chunks.map((c) => c.source))];
    const color = (s) => DOC_COLORS[docs.indexOf(s) % DOC_COLORS.length];
    const sc = ragScale(rag.chunks, query ? [query.xy] : []);
    let svg = '';
    if (query) {
      const top = [...query.scores].sort((a, b) => b.score - a.score).slice(0, 4);
      const [qx, qy] = sc(query.xy);
      for (const t of top) { const c = rag.chunks.find((c) => c.id === t.id); const [x, y] = sc(c.xy); svg += `<line x1="${qx}" y1="${qy}" x2="${x}" y2="${y}" stroke="#ffb547" stroke-width="2.5" stroke-dasharray="6 5" class="flowdash"/>`; }
    }
    for (const c of rag.chunks) {
      const [x, y] = sc(c.xy);
      const s = query ? query.scores.find((q) => q.id === c.id).score : 0.5;
      svg += `<circle cx="${x}" cy="${y}" r="${query ? 6 + Math.max(0, s - 0.15) * 28 : 9}" fill="${color(c.source)}" fill-opacity="${query ? Math.min(1, 0.25 + s) : 0.85}"><title>${esc(c.heading)}</title></circle>`;
    }
    if (query) { const [qx, qy] = sc(query.xy); svg += `<text x="${qx}" y="${qy + 12}" text-anchor="middle" font-size="40">⭐</text>`; }
    $('#rag-svg').innerHTML = svg;
    $('#rag-legend').innerHTML = docs.map((d) => `<span style="--c:${color(d)}">${esc(d)}</span>`).join('');
  }
  async function ragSearch() {
    const q = $('#rag-q').value.trim(); if (!q) return;
    if (!rag) rag = await getJson('/api/rag/index');
    const r = await postJson('/api/rag/explain', { text: q });
    $('#rag-vec').textContent = '[' + r.vectorPreview.map((v) => v.toFixed(3)).join(', ') + ', … ] (' + r.dims + ' מספרים)';
    ragDraw(r);
    const top = [...r.scores].sort((a, b) => b.score - a.score).slice(0, 4);
    $('#rag-hits').innerHTML = top.map((t) => { const c = rag.chunks.find((c) => c.id === t.id); return `<div class="hit"><span class="sc">${t.score.toFixed(3)}</span><b>${esc(c.source)}</b> › ${esc(c.heading.split(' › ').pop())}<br>${esc(c.text.slice(0, 120))}…</div>`; }).join('');
  }
  onEnter('s-rag1', async () => { if (!rag) { rag = await getJson('/api/rag/index'); ragDraw(); } });
  $('#rag-go').onclick = ragSearch;
  $('#rag-q').onkeydown = (e) => { if (e.key === 'Enter') ragSearch(); };

  // ===== 13. AGENTS.md editor =====
  onEnter('s-agents', async () => { $('#agents-text').value = (await getJson('/api/agents-md')).text; });
  $('#agents-restore').onclick = async () => { $('#agents-text').value = (await postJson('/api/agents-md/restore')).text; };
  $('#agents-save').onclick = async () => {
    await api('/api/agents-md', { method: 'PUT', body: JSON.stringify({ text: $('#agents-text').value }) });
    $('#agents-save').textContent = '✅ נשמר'; setTimeout(() => $('#agents-save').textContent = '💾 שמור', 1500);
  };

  // ===== 15. Skills registry =====
  async function registry() {
    const list = await getJson('/api/skills');
    $('#skills-registry').innerHTML = list.map((s) => `<div class="hit" style="border-inline-start-color:${s.origin === 'local' ? 'var(--c-skills)' : 'var(--c-mcp)'}">
      <span class="sc" style="color:${s.origin === 'local' ? 'var(--c-skills)' : 'var(--c-mcp)'}">${s.origin === 'local' ? '📁 local' : '🔌 ' + esc(s.origin)}</span><b>${esc(s.name)}</b> · ${esc(s.files.length)} קבצים
      <div style="font-size:14px;direction:ltr;text-align:left" class="dim mono">${esc(s.location)}</div></div>`).join('')
      + (list.some((s) => s.origin !== 'local') ? '' : '<div class="dim">(התחברו ל-MCP כדי לראות את הסקילים מהשרת)</div>');
  }
  onEnter('s-mcpskills', async () => {
    const i = await getJson('/api/mcp');
    if (!i.connected) { const r = await postJson('/api/mcp/connect'); (r.wire || []).forEach((w) => window.consoles.mcpskills.addWire(w)); }
    else if (window.lastConnectWire && !window.mcpSkillsWireShown) { window.lastConnectWire.forEach((w) => window.consoles.mcpskills.addWire(w)); }
    window.mcpSkillsWireShown = true;
    registry();
  });

  // ===== 17. Finale =====
  $('#finale-connect').onclick = async () => {
    const b = $('#finale-connect'); b.disabled = true;
    const r = await postJson('/api/mcp/connect'); (r.wire || []).forEach((w) => window.consoles.finale.addWire(w));
    b.textContent = r.connected ? `✅ MCP: ${r.tools.length} Tools, ${r.skills.length} סקילים` : '⚠️ נכשל'; b.disabled = false;
  };
  onEnter('s-finale', async () => { const i = await getJson('/api/mcp'); if (i.connected) $('#finale-connect').textContent = `✅ MCP מחובר`; else $('#finale-connect').click(); });
  // ✈️ Telegram: a QR to join the channel before the finale, and a "sent" overlay after the post
  let tg = {};
  const finaleOverlay = (url, stat, head, label) => {
    $('#finale-qr-img').src = '/api/public/qr?text=' + encodeURIComponent(url);
    $('#finale-url').textContent = label || url.replace(/^https?:\/\//, '');
    $('#finale-stat').textContent = stat; $('#finale-h').textContent = head;
    $('#finale-qr').style.display = 'flex';
  };
  onEnter('s-finale', async () => {
    try { tg = await getJson('/api/telegram'); } catch { tg = {}; }
    $('#finale-tg').style.display = tg.channelUrl ? '' : 'none';
  });
  $('#finale-tg').onclick = () => finaleOverlay(tg.channelUrl, '✈️ הצטרפו לערוץ', 'הסוכן יכתוב לשם בעוד כמה דקות');
  on('s-finale', 'approval', () => { $('#finale-qr').style.display = 'none'; }); // the approval card must be visible
  on('s-finale', 'tool_result', (d) => {
    if (!d.name.includes('post_to_telegram') || d.denied) return;
    let r = {}; try { r = JSON.parse(d.result); } catch {}
    if (r.posted && tg.channelUrl) setTimeout(() => finaleOverlay(tg.channelUrl, 'נשלח לטלגרם! ✈️', 'תבדקו את הטלפון'), 600);
  });
  on('s-finale', 'tool_result', (d) => {
    if (!d.name.includes('publish_page') || d.denied) return;
    const m = String(d.result).match(/https?:\/\/[^"\\\s]+\/p\/[a-z0-9-]+/);
    if (!m) return;
    setTimeout(() => finaleOverlay(m[0], 'פורסם! 🎉', 'תפתחו בטלפון עכשיו'), 600);
  });
  $('#finale-close').onclick = () => { $('#finale-qr').style.display = 'none'; };

  // ===== 19. Q&A =====
  $('#qa-show').onclick = async () => {
    const a = await getJson('/api/audience');
    const qs = a.submissions.filter((s) => s.question);
    $('#qa-list').innerHTML = qs.length ? qs.map((s) => `<div class="card" style="padding:12px 18px"><p style="color:var(--ink);font-size:22px">${esc(s.question)}</p>${s.name ? `<p class="dim" style="font-size:16px">${esc(s.name)}</p>` : ''}</div>`).join('') : '<div class="dim">עוד אין שאלות</div>';
  };
  // ===== Harness screenshots: click to zoom (with caption), arrows to move, Esc to close =====
  const lb = $('#lightbox');
  let lbItems = [], lbIdx = 0;
  function lbShow(i) {
    lbIdx = (i + lbItems.length) % lbItems.length;
    const f = lbItems[lbIdx];
    $('img', lb).src = $('img', f).src;
    $('.cap', lb).innerHTML = $('figcaption', f).innerHTML;
    lb.classList.add('show');
  }
  const lbClose = () => lb.classList.remove('show');
  const harnessFigures = () => [...document.querySelectorAll('#s-harnesses .hx')];
  harnessFigures().forEach((f) => {
    $('.shot', f).addEventListener('click', () => {
      lbItems = harnessFigures().filter((x) => !$('.shot', x).classList.contains('missing'));
      const i = lbItems.indexOf(f);
      if (i >= 0) lbShow(i);
    });
  });
  lb.addEventListener('click', (e) => {
    if (e.target === lb || e.target.tagName === 'IMG' || e.target.classList.contains('close')) lbClose();
  });
  $('.nav.prev', lb).addEventListener('click', (e) => { e.stopPropagation(); lbShow(lbIdx - 1); });
  $('.nav.next', lb).addEventListener('click', (e) => { e.stopPropagation(); lbShow(lbIdx + 1); });
  addEventListener('keydown', (e) => {
    if (!lb.classList.contains('show')) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.key === 'Escape') lbClose();
    else if (['ArrowLeft', 'PageDown', ' '].includes(e.key)) lbShow(lbIdx + 1); // RTL: left = next
    else if (['ArrowRight', 'PageUp'].includes(e.key)) lbShow(lbIdx - 1);
  }, true);

  // the deck already showed the first slide before this script ran: replay its "enter"
  $('.slide.active')?.dispatchEvent(new CustomEvent('enter'));
})();
