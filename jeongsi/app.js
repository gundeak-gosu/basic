(function () {
  'use strict';
  const E = window.JSEngine, $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = x => x === null || x === undefined || !isFinite(x) ? '–' : (+x).toFixed(1), pc = p => Math.round(p * 100) + '%';
  const today = () => { const d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const KEY = 'jeongsi27', DEF = { f: { gun: [], sido: '', kind: '자연', min: 3, q: '', noWomen: false, noCaution: false }, jin: {}, opens: {}, seats: {}, hide: {}, fav: {}, ok: {}, pref: {}, log: {}, wJ: .5, tab: 'rec', view: 'dare', ver: 0 };
  let st = Object.assign({}, DEF), rows = null, score = null, book = null, labels = null, ev = null, R = null, mode = 'bal', lim = 20;
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); st = Object.assign({}, DEF, s); st.f = Object.assign({}, DEF.f, s.f); } catch (e) { /* 저장소를 못 쓰면 기억만 안 됨 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('이 브라우저에는 저장할 수 없습니다. 백업을 내려받아 두세요.'); } };
  let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); };

  /* 분석기에서 뽑은 결과는 이 기기 안(IndexedDB)에만 보관 */
  const idb = (m, fn) => new Promise((res, rej) => { const q = indexedDB.open(KEY, 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => rej(q.error); q.onsuccess = () => { const t = q.result.transaction('kv', m), r = fn(t.objectStore('kv')); t.oncomplete = () => res(r.result); t.onerror = () => rej(t.error); }; });

  /* 비밀번호로 잠근 내 자료(my.enc). 서버에는 암호문만 있고 이 브라우저 안에서만 풀린다. 형식: JSR1 + salt16 + iv12 + AES-256-GCM(gzip(JSON)) */
  let vault = null, opened = false;
  const lock = () => vault && !opened ? `<form class="card" id="vf"><h2 style="margin-top:0">내 자료 열기</h2><p class="sub">비밀번호를 넣으면 저장해 둔 성적, 분석 결과, 진학사 자료가 바로 나옵니다.</p><label>비밀번호<input id="vp" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false"></label><label class="chk"><input type="checkbox" id="vr" checked>이 기기에서는 다음부터 바로 열기</label><div class="acts"><button class="btn" type="submit">열기</button></div></form>` : '';
  async function vaultKey(pw) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.toLowerCase().replace(/[\s-]/g, '')), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: vault.slice(4, 20), iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); }
  async function vaultOpen(key) { const z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vault.slice(20, 32) }, key, vault.slice(32)); return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); }
  async function vaultFetch() { if (!/^https?:$/.test(location.protocol) || !window.crypto || !crypto.subtle) return; try { const r = await fetch('my.enc', { cache: 'no-cache' }); if (!r.ok) return; const b = new Uint8Array(await r.arrayBuffer()); if (String.fromCharCode(...b.slice(0, 4)) === 'JSR1') vault = b; } catch (e) { /* 오프라인이거나 파일이 없음 */ } }
  /* 새로 올린 자료의 진학사 숫자가 먼저, 거기 없는 항목은 내가 적은 값을 유지 */
  function adopt(q) { st.ver = q.ver; for (const id in q.jin || {}) st.jin[id] = Object.assign({}, st.jin[id], q.jin[id]); save(); return q; }
  const keep = q => idb('readwrite', x => x.put({ pk: q.pk, score: q.score }, 'd')).catch(() => { /* 보관 실패해도 볼 수는 있음 */ });

  const TABS = [['rec', '추천 순위'], ['combo', '3장 조합'], ['watch', '관심·진학사'], ['carry', '수시이월'], ['score', '성적·파일'], ['why', '근거·한계']];
  function nav() { $('#nav').innerHTML = TABS.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${st.tab === k}">${n}</button>`).join(''); }
  function flt() { const f = st.f; return { gun: f.gun, sido: f.sido ? [f.sido] : [], kind: f.kind ? [f.kind, '공통'] : [], min: +f.min || 1, q: f.q, noWomen: f.noWomen, noCaution: f.noCaution, noSpecial: true }; }
  function calc() { if (!rows) return; ev = E.evaluate(rows, st); R = E.rank(ev, flt()); for (const k of ['dare', 'fit', 'safe', 'all']) R[k] = R[k].filter(e => !st.hide[e.id]); R.schools.forEach(u => u.list = u.list.filter(e => !st.hide[e.id])); R.schools = R.schools.filter(u => u.list.length); }
  const find = id => ev.list.find(e => e.id === id);

  function head() { const m = $('#me'); if (!rows) return; const s = score || {}; m.textContent = (s.text ? s.text + ' · ' : '') + `같은 성적의 대학별 중간 위치 상위 ${f1(ev.base)}%`; }
  /* 5개년 합격선과 내 위치 */
  function strip(e) {
    const o = e.o, a = o.h.map((v, i) => [2025 - i, v]).filter(x => x[1] !== null), xs = a.map(x => x[1]).concat(o.nMid, o.mine), lo = Math.max(.1, Math.min(...xs) * .86), hi = Math.min(99, Math.max(...xs) * 1.1), L = E.logit, x = v => 14 + 392 * (L(v) - L(lo)) / (L(hi) - L(lo) || 1);
    const t = `내 위치 상위 ${f1(o.mine)}%, 올해 예상 합격선 ${f1(o.nMid)}%` + (a.length ? ', 과거 ' + a.map(q => q[0] + '년 ' + f1(q[1]) + '%').join(', ') : '');
    return `<svg class="strip" viewBox="0 0 420 34" role="img" aria-label="${esc(t)}"><line x1="10" x2="410" y1="17" y2="17" stroke="var(--line)" stroke-width="2"/>${a.map(q => `<circle cx="${x(q[1]).toFixed(1)}" cy="17" r="${q[0] === 2025 ? 5 : 3.6}" fill="var(--sub)" opacity="${q[0] === 2025 ? 1 : .5}"/>`).join('')}<rect x="${(x(o.nMid) - 1.5).toFixed(1)}" y="6" width="3" height="22" fill="var(--go)"/><path d="M${x(o.mine).toFixed(1)} 15l-6-10h12z" fill="var(--acc)"/></svg>`;
  }
  function tags(e) { const t = []; if (e.J && e.J.p) t.push(`<span class="tag acc">진학사 반영</span>`); if (e.opened) t.push('<span class="tag acc">이월 모집</span>'); if (e.seats < 5) t.push(`<span class="tag warn">소수모집</span>`); if (e.chk === 1 || e.lean) t.push(`<span class="tag warn">환산식 확인 필요</span>`); if (e.chk >= 2) t.push('<span class="tag b안정">환산식 대조됨</span>'); if (e.cau.length) t.push(`<span class="tag">${esc(e.cau[0].split(':')[0])}</span>`); return t.join(''); }
  function row(e, i) { const o = e.o; return `<button class="row" data-id="${esc(e.id)}"><span class="rk">${i}</span><span><span class="nm">${st.fav[e.id] ? '★ ' : ''}${esc(o.uni)} ${esc(o.dep)}</span><span class="meta" style="display:block">${e.gun}군 · ${e.seats}명 · ${esc(o.sido)} · 나 ${f1(o.mine)}% / 예상컷 ${f1(o.nMid)}%</span>${strip(e)}${tags(e)}</span><span class="pr c${e.cls}"><b>${pc(e.p)}</b><span>${e.cls}</span></span></button>`; }
  const INFO = {
    dare: ['도전해볼 만한 곳', '붙을 확률 × 안정권보다 높아지는 폭이 큰 순서입니다. 확률 20~45%만 담았으니 한 장만 쓰세요.'],
    fit: ['추합으로 합격할 만한 곳', '예상 합격선 근처입니다. 최초합보다 추가합격을 기대하는 자리이며, 확률 × 합격선 높이 순서입니다.'],
    safe: ['안정이면서 가장 높은 곳', '분석기 확률과 5개년 실측 확률이 둘 다 높은 학과만 골라 예상 합격선이 높은 순서로 놓았습니다.'],
    school: ['이 성적에 유리한 대학 순서', '같은 성적이 대학별 환산식에서 얼마나 위로 올라가는지로 대학을, 그 안에서 합격선이 높은 순으로 안정 학과를 놓았습니다.']
  };
  function filters() {
    const f = st.f, sd = [...new Set(rows.map(o => o.sido))].filter(Boolean).sort();
    return `<details class="card" ${st.fo ? 'open' : ''} id="fd"><summary><b>필터</b> <span class="sub">${[f.gun.join('·') && f.gun.join('·') + '군', f.sido, f.kind && f.kind + '계열', f.min + '명 이상', f.q].filter(Boolean).map(esc).join(' · ')}</span></summary><div class="filters" style="margin-top:10px">
    <label>모집군<select data-f="gun"><option value="">전체</option>${['가', '나', '다'].map(g => `<option ${f.gun[0] === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label>지역<select data-f="sido"><option value="">전국</option>${sd.map(g => `<option ${f.sido === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
    <label>계열<select data-f="kind"><option value="">전체</option>${['자연', '인문'].map(g => `<option ${f.kind === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label>최소 모집인원<input type="number" min="1" data-f="min" value="${esc(f.min)}"></label>
    <label>대학·학과 검색 (빼려면 -단어)<input type="search" data-f="q" value="${esc(f.q)}" placeholder="전자 기계 -간호"></label></div>
    <label class="chk"><input type="checkbox" data-f="noWomen" ${f.noWomen ? 'checked' : ''}>여대 제외</label><label class="chk"><input type="checkbox" data-f="noCaution" ${f.noCaution ? 'checked' : ''}>승선·보건·사범·예체능 제외</label>
    ${Object.keys(st.hide).length ? `<button class="chip" data-act="unhide">제외한 학과 ${Object.keys(st.hide).length}개 되돌리기</button>` : ''}</details>`;
  }
  function rec() {
    const v = st.view, n = { dare: R.dare.length, fit: R.fit.length, safe: R.safe.length, school: R.schools.length };
    let h = `<div class="seg">${[['dare', '도전'], ['fit', '추합권'], ['safe', '안정'], ['school', '유리한 대학']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${v === k}">${t}<b>${n[k]}</b></button>`).join('')}</div>${filters()}<h2>${INFO[v][0]}</h2><p class="sub">${INFO[v][1]}</p>`;
    if (v === 'school') h += R.schools.slice(0, lim).map((u, i) => `<div class="card"><b>${i + 1}. ${esc(u.uni)}</b> <span class="sub">이 대학 식에서 상위 ${f1(u.list[0].o.mine)}% (보통 ${f1(ev.base)}%)</span><div class="list">${u.list.slice(0, 4).map((e, k) => row(e, k + 1)).join('')}</div></div>`).join('');
    else h += R[v].length ? `<p class="sub">가로선: ▼ 내 위치, 세로 막대 올해 예상 합격선, 점 과거 합격선(진한 점이 2025). <b>▼가 막대보다 왼쪽이면 유리</b>합니다.</p><div class="list">${R[v].slice(0, lim).map((e, i) => row(e, i + 1)).join('')}</div>` : '<div class="card empty">조건에 맞는 학과가 없습니다. 필터를 넓혀 보세요.</div>';
    if (n[v] > lim) h += `<button class="btn g" data-act="more">더 보기 (${n[v] - lim}개 남음)</button>`;
    return h;
  }
  const MODES = { safe: ['재수 회피', { fail: 3.5, minSafe: .93 }, '95% 안팎의 카드 한 장을 반드시 넣고 전부 떨어질 위험을 가장 크게 봅니다.'], bal: ['균형', { fail: 2, minSafe: .88, dare: true }, '안정 한 장을 깔고, 도전 한 장과 추합권 한 장을 얹습니다.'], dare: ['공격', { fail: .8, minSafe: .8, dare: true }, '안정 기준을 80%로 낮추고 더 높은 합격선을 노립니다.'] };
  function combo() {
    const m = MODES[mode], C = E.combos(R.all, m[1]);
    return `<h2>가·나·다 3장 조합</h2><p class="sub">상위 학과를 모두 조합해 기대값이 큰 순서로 보여 줍니다. 추천 순위의 필터가 그대로 적용됩니다.</p><div class="seg">${Object.entries(MODES).map(([k, x]) => `<button data-mode="${k}" aria-pressed="${k === mode}">${x[0]}</button>`).join('')}</div>${filters()}<p class="sub">${m[2]}</p>
    ${C.length ? C.map((c, i) => `<div class="card"><b>${i + 1}안</b> <span class="sub">한 곳 이상 합격 ${(c.all * 100).toFixed(1)}% · 모두 불합격 ${(c.fail * 100).toFixed(1)}%</span><div class="combo" style="margin-top:8px">${c.t.map((e, k) => e ? `<button data-id="${esc(e.id)}"><span class="tag b${e.cls}">${'가나다'[k]}군 ${e.cls} ${pc(e.p)}</span><br><b>${esc(e.o.uni)}</b><br>${esc(e.o.dep)}<br><span class="sub">${e.seats}명 · 나 ${f1(e.o.mine)} / 컷 ${f1(e.o.nMid)}</span>${e.chk < 2 && e.adv > .35 ? '<br><span class="tag warn">환산식 확인 필요</span>' : ''}</button>` : `<div class="sub">${'가나다'[k]}군 후보 없음</div>`).join('')}</div></div>`).join('') : '<div class="card empty">안정 카드 조건을 만족하는 조합이 없습니다. 필터를 넓혀 보세요.</div>'}
    <div class="note">합격 확률은 세 학과가 서로 독립이라고 보고 곱한 값입니다. 실제로는 한 해 분위기가 함께 움직이므로 ‘모두 불합격’ 위험은 표시보다 큽니다. 환산식을 확인하지 못한 대학은 한 조합에 한 장까지만 넣습니다.</div>`;
  }
  function watch() {
    const ids = [...new Set([...Object.keys(st.fav).filter(k => st.fav[k]), ...Object.keys(st.jin), ...Object.keys(st.log)])], L = ids.map(find).filter(Boolean).sort((a, b) => b.p - a.p);
    return `<h2>관심 학과와 진학사 기록</h2><p class="sub">학과를 누르면 진학사 화면의 숫자를 넣을 수 있습니다. 넣는 즉시 확률과 순위가 바뀝니다.</p>
    ${L.length ? `<div class="list">${L.map((e, i) => row(e, i + 1)).join('')}</div>` : '<div class="card empty">아직 없습니다. 추천 순위에서 학과를 열고 ★ 관심을 누르세요.</div>'}
    <div class="card"><h3 style="margin-top:0">진학사 비중</h3><label class="sub">지금 ${Math.round(st.wJ * 100)}% — 모의지원자가 적은 초반에는 낮게, 접수 직전에는 높게 두세요.<input type="range" min="0" max="0.8" step="0.1" value="${st.wJ}" data-w style="width:100%"></label></div>
    <div class="card"><h3 style="margin-top:0">백업</h3><p class="sub">기록은 이 기기의 브라우저에만 있습니다. 다른 기기로 옮기거나 지워질 때를 대비해 내려받아 두세요.</p><div class="acts"><button class="btn g" data-act="export">기록 내려받기</button><button class="btn g" data-act="import">기록 불러오기</button><button class="btn g" data-act="copy">관심 학과 글로 복사</button><button class="btn g" data-act="wipe">이 기기에서 모두 지우기</button></div></div>`;
  }
  function carry() {
    const q = (st.cq || '').trim(), all = rows.filter(o => o.gun === '수시이월'), t = o => (o.uni + ' ' + o.dep).toLowerCase(), L = q ? all.filter(o => q.toLowerCase().split(/\s+/).every(x => t(o).includes(x))) : all.filter(o => st.opens[o.id]);
    return `<h2>수시이월로만 열리는 학과</h2><p class="sub">원래 정시 모집이 없다가 수시 미등록이 생기면 열리는 ${all.length}개 학과입니다. 모의지원에 늦게 나타나 보는 사람이 적습니다. 입학처의 <b>최종 모집인원 공지</b>에서 열린 학과를 찾아 군과 인원을 넣으면 추천 순위에 들어갑니다.</p>
    <label class="sub">대학·학과 검색<input type="search" id="cq" value="${esc(q)}" placeholder="충남대 전기"></label>
    <div class="list">${L.slice(0, 40).map(o => { const p = st.opens[o.id] || {}; return `<div class="row" style="grid-template-columns:1fr 84px 76px"><span><span class="nm">${esc(o.uni)} ${esc(o.dep)}</span><span class="meta" style="display:block">나 ${f1(o.mine)}% / 예상컷 ${f1(o.nMid)}%</span></span><select aria-label="모집군" data-open="${esc(o.id)}" data-k="gun"><option value="">닫힘</option>${['가', '나', '다'].map(g => `<option ${p.gun === g ? 'selected' : ''}>${g}</option>`).join('')}</select><input type="number" min="1" aria-label="모집인원" placeholder="인원" data-open="${esc(o.id)}" data-k="seats" value="${esc(p.seats || '')}"></div>`; }).join('') || '<div class="empty">대학 이름을 검색하세요.</div>'}</div>
    <h3>기존 학과의 인원이 늘었다면</h3><p class="sub">학과를 눌러 ‘최종 모집인원’을 넣으세요. 진학사 등수 계산에는 그대로 반영되고, 분석기 확률에는 소폭만 반영됩니다. 인원이 늘면 지원자도 늘기 때문입니다.</p>
    <h3>보도로 확인된 올해 이월 (2026.12.31 전후, 잠정)</h3><div class="tw"><table><tr><th>대학</th><th class="n">인원</th><th>출처</th></tr>${CARRY.map(c => `<tr><td>${c[0]}</td><td class="n">${c[1]}</td><td><a href="https://www.veritas-a.com/news/articleView.html?idxno=${c[2]}" rel="noopener noreferrer" target="_blank">베리타스알파</a></td></tr>`).join('')}</table></div><p class="sub">충남·전북·부경·해양·한경 등 지방 국립대의 학과별 이월은 아직 찾지 못했습니다. 전북대는 지난해 정원내 109명이 이월됐습니다(<a href="https://www.veritas-a.com/news/articleView.html?idxno=636505" rel="noopener noreferrer" target="_blank">기사</a>).</p>`;
  }
  const CARRY = [['서울대', 45, 645655], ['연세대', 129, 645699], ['고려대', 114, 645698], ['중앙대', 53, 645694]];

  function scoreTab() {
    return `${lock()}<h2>성적과 분석기 파일</h2>${score && score.text ? `<div class="card"><b>현재 반영된 성적</b><p>${esc(score.text)}</p></div>` : ''}
    <div class="card"><h3 style="margin-top:0">1. 고속성장분석기 파일 (.xlsb)</h3><p class="sub">본인이 인증해 쓰는 파일을 고르세요. 파일은 이 브라우저 안에서만 읽고 어디로도 보내지 않습니다. 15MB라 몇 초 걸리며 PC를 권합니다.${rows ? ' 성적을 바꿔 다시 계산할 때만 필요합니다.' : ''}</p><input type="file" id="xf" accept=".xlsb,.xlsx" aria-label="고속성장분석기 파일"></div>
    <div id="sf">${labels ? form() : ''}</div>`;
  }
  const ROWS = { kor: [9, 10], math: [12, 13, 14] };
  function form() {
    const s = (score && score.cells) || {}, pick = a => a.find(r => s[r]) || a[0], opt = (a, v) => a.map(r => `<option value="${r}" ${r === v ? 'selected' : ''}>${esc(labels[r])}</option>`).join(''), tam = []; for (let r = 18; r <= 34; r++) tam.push(r); const t = tam.filter(r => s[r]), k = pick(ROWS.kor), m = pick(ROWS.math);
    return `<div class="card"><h3 style="margin-top:0">2. 수능 성적표의 표준점수와 등급</h3><div class="f">
    <label>국어 선택<select id="s_ks">${opt(ROWS.kor, k)}</select></label><label>국어 표준점수<input type="number" id="s_k" value="${s[k] || ''}"></label>
    <label>수학 선택<select id="s_ms">${opt(ROWS.math, m)}</select></label><label>수학 표준점수<input type="number" id="s_m" value="${s[m] || ''}"></label>
    <label>영어 등급<input type="number" min="1" max="9" id="s_e" value="${s[16] || ''}"></label><label>한국사 등급<input type="number" min="1" max="9" id="s_h" value="${s[17] || ''}"></label>
    ${[0, 1].map(i => `<label>탐구${i + 1} 과목<select id="s_t${i}s"><option value="">없음</option>${opt(tam, t[i])}</select></label><label>탐구${i + 1} 표준점수<input type="number" id="s_t${i}" value="${s[t[i]] || ''}"></label>`).join('')}</div>
    <button class="btn" data-act="run">이 성적으로 계산</button></div>`;
  }
  async function readFile(file) {
    const box = $('#sf'); box.innerHTML = '<div class="card empty">파일을 읽는 중입니다…</div>'; await new Promise(r => setTimeout(r, 60));
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { dense: true, cellFormula: true, cellHTML: false, cellText: false }), sh = {}; for (const n of wb.SheetNames) { const w = wb.Sheets[n]; if (w['!ref']) sh[n] = w['!data'] || w; }
      if (!sh['수능입력'] || !sh['전체기준분석결과']) throw Error('고속성장분석기 형식이 아닙니다.'); book = new XLCalc.Book(sh); labels = {}; for (let r = 9; r <= 34; r++) labels[r] = String(book.get('수능입력', r - 1, 1) || '').trim(); box.innerHTML = form();
    } catch (e) { box.innerHTML = `<div class="note bad">파일을 읽지 못했습니다: ${esc(e.message)}<br>PC 크롬에서 다시 시도해 보세요.</div>`; }
  }
  async function run() {
    const v = id => +$('#' + id).value || 0, c = {}; if (!v('s_e') || !v('s_h')) return toast('영어와 한국사 등급은 꼭 넣어야 합니다.'); const ks = +$('#s_ks').value, ms = +$('#s_ms').value; if (v('s_k')) c[ks] = v('s_k'); if (v('s_m')) c[ms] = v('s_m'); c[16] = v('s_e'); c[17] = v('s_h'); const t0 = $('#s_t0s').value, t1 = $('#s_t1s').value; if (t0 && t0 === t1) return toast('탐구 두 과목이 같습니다.'); if (t0 && v('s_t0')) c[t0] = v('s_t0'); if (t1 && v('s_t1')) c[t1] = v('s_t1');
    toast('계산하는 중입니다…'); await new Promise(r => setTimeout(r, 60));
    try {
      book.reset(); for (let r = 9; r <= 43; r++) if (r !== 11 && r !== 15) book.setInput('수능입력', r - 1, 2, undefined); for (const r in c) book.setInput('수능입력', r - 1, 2, c[r]);
      const x = E.extract(book, XLCalc.isErr); if (x.every(o => /인증/.test(o.verdict))) throw Error('분석기 파일의 이메일 인증이 안 되어 있습니다. 엑셀에서 인증하고 저장한 파일을 쓰세요.');
      const bp = r => { const q = book.get('수능입력', r - 1, 3); return typeof q === 'number' ? Math.round(q) : '–'; }; const ts = [t0, t1].filter(r => r && c[r]);
      score = { cells: c, text: `${labels[ks]} ${c[ks] || '–'}(백분위 ${bp(11)}) · ${labels[ms]} ${c[ms] || '–'}(${bp(15)}) · 영어 ${c[16]} · 한국사 ${c[17]}${ts.map(r => ` · ${labels[r]} ${c[r]}(${bp(r)})`).join('')}` };
      const pk = E.pack(x); rows = E.unpack(pk); try { await idb('readwrite', s => s.put({ pk, score }, 'd')); } catch (e) { /* 보관 실패해도 계산은 가능 */ } calc(); st.tab = 'rec'; save(); draw(); toast('계산이 끝났습니다.');
    } catch (e) { toast('계산 실패: ' + e.message); }
  }

  function why() {
    const b = ev && ev.bt;
    return `<h2>확률은 이렇게 만들었습니다</h2><div class="card"><p><b>① 분석기 확률 35%.</b> 고속성장분석기의 적정·예상·소신 점수 사이에서 내 점수가 어디인지로 계산합니다.</p><p><b>② 5개년 실측 65%.</b> 최근 5년 합격선이 예측에서 얼마나 빗나갔는지를 모집인원별로 재서, 그 오차를 감안해도 내가 안쪽일 비율을 구합니다.</p><p><b>③ 진학사.</b> 입력한 학과만 칸수·등수·충원율로 따로 확률을 내어 설정한 비중만큼 섞습니다.</p><p><b>④ 진학사 컷 보정.</b> 최종컷을 3곳 이상 넣으면 분석기 예상컷과의 평균 차이를 재서 <b>모든 학과</b>의 합격선을 올려 잡습니다. 표본이 적어 일부만 반영하고, 확률을 올려 주지는 않습니다. ${ev && ev.cs.n ? `지금 ${ev.cs.n}곳 입력, ${ev.cs.g ? '보정 적용 중' : ev.cs.n < 3 ? '3곳부터 적용' : '올릴 차이 없음'}.` : '아직 입력한 곳이 없습니다.'}</p></div>
    ${b ? `<h3>검증: 2025학년도 결과를 가리고 맞혀 보기</h3><div class="tw"><table><tr><th>예측 확률</th>${b.bins.map(x => `<td class="n">${pc(x.p)}</td>`).join('')}</tr><tr><th>실제 비율</th>${b.bins.map(x => `<td class="n">${pc(x.a)}</td>`).join('')}</tr></table></div><p class="sub">50% 아래에서는 예측이 실제보다 후했습니다. 그래서 추천에 쓰는 확률은 그 구간을 실제 비율만큼 낮췄습니다. 이 검증은 ②에 대한 것이고, ①과 ③, 섞는 비중은 과거 자료가 없어 검증하지 못했습니다.</p>` : ''}
    <h2>영상에서 나온 전략, 반영한 것과 뺀 것</h2><div class="tw"><table><tr><th>주장</th><th>판단</th><th>이유</th></tr>${YT.map(y => `<tr><td>${y[0]}</td><td><b>${y[1]}</b></td><td>${y[2]}</td></tr>`).join('')}</table></div>
    <h2>꼭 알아둘 한계</h2><div class="card"><p>· 진학사 아이디와 비밀번호는 받지 않습니다. 진학사가 자동 접속을 막고 있고(403), 계정이 잠기면 접수 기간에 더 큰 손해입니다. 대신 화면 글자를 복사해 붙여넣으면 됩니다.</p><p>· 진학사 실제 화면을 열어 볼 수 없어 붙여넣기 인식은 추정으로 만들었습니다. 채워진 숫자를 꼭 눈으로 확인하세요.</p><p>· 환산식 대조는 한경국립대·한림대·안양대·순천향대·공주대·한국공대·전북대·충남대 자연계열 식만 2027 요강과 맞춰 봤습니다. 나머지는 분석기 값을 그대로 씁니다.</p><p>· 한국해양대 자연계의 미적분 20%·과탐 10% 가산은 2026학년도 제3자 자료(커트라인, 해양공학과)와는 같지만 2027 요강 원문으로 확인하지 못했습니다. 이 가산이 유리함의 핵심이므로 대학 입학처의 성적계산기로 먼저 확인하세요.</p><p>· 면접·실기·내신 반영, 지원 자격은 최종적으로 각 대학 요강을 따르세요. 접수 마감 시각은 대학마다 다릅니다.</p></div>`;
  }
  const YT = [['작년에 급등한 학과는 올해 내려간다', '이미 반영', '5개년 자료에서 사실입니다(크게 오른 학과의 54~68%가 이듬해 하락). 다만 분석기 예측값에 이미 들어 있어 또 더하면 이중 계산입니다.'], ['소수모집은 변동이 크다', '반영', '1~2명 모집의 흔들림이 20명 이상의 두 배가 넘어, 인원별로 다른 오차를 씁니다.'], ['같은 칸이라도 칸 안 순위가 다르다', '반영', '칸 안에서의 내 순위로 칸수를 소수점까지 나눕니다.'], ['칸수보다 필요 충원율을 보라', '반영', '내 등수를 실제 지원자 기준으로 늘린 뒤, 필요한 충원율을 3개년 충원율과 비교합니다.'], ['한계경쟁률로 마감 직전 판단', '반영', '마감 직전 경쟁률을 넣으면 한계보다 2 이상 낮은지 판정합니다.'], ['가·나·다를 안정·적정·상향으로', '반영', '3장 조합이 안정 한 장을 강제합니다.'], ['3칸·4칸도 몇 %는 붙는다', '낮춰서 반영', '영상마다 수치가 다르고(3칸 19~30%, 4칸 35~60%) 출처를 확인할 수 없어 낮은 쪽을 썼습니다.'], ['수시이월이 많으면 컷이 내려간다', '약하게 반영', '인원이 늘면 지원자도 몰립니다. 등수 계산에만 그대로 반영합니다.'], ['군별로 변동성이 다르다', '미반영', '5개년 자료에서 가·나·다군 차이가 거의 없었습니다.'], ['핵펑크 학과를 미리 찍을 수 있다', '미반영', '사전에 가려낼 근거를 자료에서 찾지 못했습니다.']];

  const num = (k, l, v, x) => `<label>${l}<input type="number" step="any" inputmode="decimal" data-j="${k}" value="${esc(v === undefined || v === null ? '' : v)}" ${x || ''}></label>`;
  const parts = s => { const N = { 표: '표준점수', 백: '백분위', 변: '변환표준점수' }, a = String(s).split('+').map(x => N[x.trim()] || x.trim()); return a.length === 2 ? `국수 ${a[0]}, 탐구 ${a[1]}` : a.join(' '); };
  let cur = null;
  function open(id, keep) {
    const e = find(id); if (!e) return toast('이 성적으로는 지원 계산이 안 되는 학과입니다.'); cur = id; const o = e.o, j = st.jin[id] || {}, J = e.J, lg = st.log[id] || [], sc = dlg.scrollTop, wasOpen = keep && $('#jd') && $('#jd').open;
    const tri = (k, l) => `<label>${l}<span class="trio">${[0, 1, 2].map(i => `<input type="number" step="any" inputmode="decimal" aria-label="${l} ${i + 1}" data-j="${k}" data-i="${i}" value="${esc(j[k] && j[k][i] !== undefined && j[k][i] !== null ? j[k][i] : '')}">`).join('')}</span></label>`;
    const el = o.eng.slice(0, 3).map(x => f1(x)).join(' / ');
    dlg.innerHTML = `<div class="top"><div><b>${esc(o.uni)} ${esc(o.dep)}</b><br><span style="font-size:13px;opacity:.85">${e.gun}군 · ${e.seats}명 · ${esc(o.sido)} ${esc(o.city)}</span></div><button data-act="fav" aria-pressed="${!!st.fav[id]}" aria-label="관심 학과">${st.fav[id] ? '★' : '☆'}</button><button data-act="close">닫기</button></div><div class="in">
    <div class="card"><span class="pr c${e.cls}" style="text-align:left"><b style="font-size:30px">${pc(e.p)}</b> <span style="display:inline;font-size:15px">${e.cls}</span></span>${strip(e)}<p class="sub">분석기 ${pc(e.pa)} · 5개년 실측 ${pc(e.pe)}${J && J.p ? ` · 진학사 ${pc(J.p)}` : ' · 진학사 미입력'}</p>${e.hn ? `<p>최근 ${e.hn}개년 중 <b>${e.wins}개년</b>은 지금 위치로 합격선 안쪽이었습니다.</p>` : '<p>과거 합격선이 없는 신설·개편 학과라 오차를 더 크게 잡았습니다.</p>'}</div>
    ${e.chk === 1 || e.lean ? `<div class="note bad"><b>환산식 확인 필요.</b> 이 대학은 계산식이 이 성적에 특히 유리하게 나옵니다. 대학 입학처의 성적계산기에 넣어 <b>${o.score}점</b>과 맞는지 확인하세요.<br><label class="chk"><input type="checkbox" data-ok="${esc(o.uni)}" ${st.ok[o.uni] ? 'checked' : ''}>공식 계산기와 점수가 맞았음</label></div>` : e.chk === 3 ? `<div class="note ok">공식 계산기와 맞다고 표시했습니다. <label class="chk"><input type="checkbox" data-ok="${esc(o.uni)}" checked>유지</label></div>` : ''}
    ${e.cau.map(c => `<div class="note">${esc(c)}</div>`).join('')}
    <div class="card"><div class="tw"><table><tr><th>내 환산점수</th><td><b>${o.score}</b></td></tr><tr><th>적정 / 예상 / 소신 점수</th><td>${f1(o.sHi)} / ${f1(o.sMid)} / ${f1(o.sLo)}</td></tr><tr><th>내 위치 / 예상 합격선</th><td>상위 ${f1(o.mine)}% / ${f1(o.nMid)}%</td></tr><tr><th>과거 합격선</th><td>${o.h.map((x, i) => x === null ? '' : `${2025 - i} ${f1(x)}%`).filter(Boolean).join(' · ') || '없음'}</td></tr><tr><th>반영</th><td>${esc(parts(o.parts))} · 국 ${pc(o.ratio[0] || 0)} 수 ${pc(o.ratio[1] || 0)} 탐 ${pc(o.ratio[2] || 0)} (영어 제외 기준)</td></tr><tr><th>영어 1/2/3등급</th><td>${el}</td></tr></table></div></div>
    <details class="card" id="jd" ${wasOpen || Object.keys(j).length ? 'open' : ''}><summary><b>진학사 숫자 넣기</b></summary><p class="sub">진학사 모의지원 화면의 글자를 통째로 복사해 붙여넣으면 아는 항목을 채웁니다. 반드시 숫자를 확인하세요.</p><textarea id="paste" aria-label="진학사 화면 글자 붙여넣기" placeholder="여기에 붙여넣기"></textarea><div class="acts"><button class="btn g" data-act="parse">글자에서 채우기</button></div>
    <div class="f">${num('kan', '칸수', j.kan, 'min="1" max="9"')}${num('kanIdx', '같은 칸 안 내 순위', j.kanIdx)}${num('kanN', '같은 칸 인원', j.kanN)}${num('seats', '최종 모집인원(이월 포함)', j.seats)}${num('total', '모의지원자 수', j.total)}${num('rank', '내 등수', j.rank)}${num('first', '최초합격 예상 등수', j.first)}${num('last', '최종합격 예상 등수', j.last)}${num('cut', '최종컷(점수)', j.cut)}${num('live', '실시간 경쟁률', j.live)}${tri('fill', '3개년 충원율(%)')}${tri('comp', '3개년 경쟁률')}</div>
    <div class="acts"><button class="btn" data-act="log">오늘 기록으로 저장</button><button class="btn g" data-act="jclear">입력 지우기</button></div>
    ${J && J.p ? `<div class="tw"><table>${J.kan ? `<tr><th>세분 칸수</th><td>${J.kan.toFixed(2)}칸 → ${pc(J.pKan)}</td></tr>` : ''}${J.real ? `<tr><th>실제 지원자 기준 내 등수</th><td>약 ${Math.round(J.real)}등 (표본 보정 ×${J.k.toFixed(2)})</td></tr><tr><th>필요 충원율</th><td>${Math.round(J.needFill)}%${J.fillAvg !== undefined ? ` · 3개년 평균 ${Math.round(J.fillAvg)}% → ${pc(J.pFill)}` : ''}</td></tr>` : ''}${J.mult ? `<tr><th>최종합격 등수 ÷ 내 등수</th><td>${J.mult.toFixed(2)} (1 이상이면 안쪽)</td></tr>` : ''}${J.limit ? `<tr><th>한계경쟁률</th><td>${J.limit.toFixed(1)} : 1${J.compAvg ? ` · 3개년 평균 ${J.compAvg.toFixed(1)}` : ''}${J.liveOk !== undefined ? ` · <b>${['넘음: 위험', '한계에 가까움: 주의', '2 이상 여유: 유리'][J.liveOk]}</b>` : ''}</td></tr>` : ''}</table></div>` : ''}</details>
    ${lg.length ? `<div class="card"><b>날짜별 기록</b><div class="tw"><table><tr><th>일시</th><th class="n">칸</th><th class="n">내 등수</th><th class="n">지원자</th><th class="n">상위</th><th class="n">최종합 등수</th><th class="n">확률</th></tr>${lg.map(x => `<tr><td>${esc(x.d)}</td><td class="n">${x.kan || '–'}</td><td class="n">${x.rank || '–'}</td><td class="n">${x.total || '–'}</td><td class="n">${x.rank && x.total ? (x.rank / x.total * 100).toFixed(0) + '%' : '–'}</td><td class="n">${x.last || '–'}</td><td class="n">${pc(x.p)}</td></tr>`).join('')}</table></div>${trend(lg)}</div>` : ''}
    <div class="acts"><button class="btn g" data-act="hide">이 학과 추천에서 빼기</button></div></div>`;
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = keep ? sc : 0;
  }
  function trend(l) { const a = l.filter(x => x.rank && x.total); if (a.length < 2) return '<p class="sub">두 번 이상 기록하면 흐름을 알려 줍니다.</p>'; const d = a[a.length - 1].rank / a[a.length - 1].total - a[0].rank / a[0].total; return `<p>${Math.abs(d) < .02 ? '내 위치가 거의 그대로입니다.' : d > 0 ? '<b class="c도전">위에서 사람이 들어와 밀리고 있습니다.</b>' : '<b class="c안정">위 사람이 빠져 올라가고 있습니다.</b>'}</p>`; }
  function draw() { nav(); if (!rows) { st.tab = 'score'; nav(); app.innerHTML = scoreTab(); return; } head(); app.innerHTML = ({ rec, combo, watch, carry, score: scoreTab, why })[st.tab](); }
  const refresh = () => { calc(); save(); if (dlg.open && cur) open(cur, true); draw(); };
  const dl = (n, t) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

  document.addEventListener('click', ev0 => {
    const b = ev0.target.closest('button'); if (!b) { if (ev0.target === dlg) dlg.close(); return; } const d = b.dataset;
    if (d.tab) { st.tab = d.tab; lim = 20; save(); draw(); scrollTo(0, 0); } else if (d.view) { st.view = d.view; lim = 20; save(); draw(); } else if (d.mode) { mode = d.mode; draw(); } else if (d.id) open(d.id);
    else if (d.act === 'more') { lim += 30; draw(); } else if (d.act === 'close') dlg.close(); else if (d.act === 'unhide') { st.hide = {}; refresh(); } else if (d.act === 'run') run();
    else if (d.act === 'fav') { if (st.fav[cur]) delete st.fav[cur]; else st.fav[cur] = 1; refresh(); } else if (d.act === 'hide') { st.hide[cur] = 1; dlg.close(); refresh(); toast('뺐습니다. 필터에서 되돌릴 수 있습니다.'); }
    else if (d.act === 'parse') { const p = E.parsePaste($('#paste').value), n = Object.keys(p).length; if (!n) return toast('아는 항목을 찾지 못했습니다. 숫자를 직접 넣어 주세요.'); st.jin[cur] = Object.assign({}, st.jin[cur], p); refresh(); toast(n + '개 항목을 채웠습니다. 화면과 맞는지 확인하세요.'); }
    else if (d.act === 'jclear') { delete st.jin[cur]; refresh(); } else if (d.act === 'log') { const j = st.jin[cur]; if (!j) return toast('먼저 진학사 숫자를 넣어 주세요.'); (st.log[cur] = st.log[cur] || []).push({ d: today(), kan: j.kan, rank: j.rank, total: j.total, last: j.last, p: find(cur).p }); refresh(); toast('기록했습니다.'); }
    else if (d.act === 'export') dl('정시등록기_기록.json', JSON.stringify(st)); else if (d.act === 'import') { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const x = JSON.parse(await i.files[0].text()); if (!x || !x.f || !x.jin) throw 0; st = Object.assign({}, DEF, x); refresh(); toast('불러왔습니다.'); } catch (e) { toast('기록 파일이 아닙니다.'); } }; i.click(); }
    else if (d.act === 'wipe') { if (confirm('이 기기에 저장된 성적, 분석 결과, 진학사 기록을 모두 지울까요?')) { localStorage.removeItem(KEY); idb('readwrite', x => x.clear()).catch(() => {}).then(() => location.reload()); } }
    else if (d.act === 'copy') { const t = Object.keys(st.fav).map(find).filter(Boolean).map(e => `${e.gun}군 ${e.o.uni} ${e.o.dep} ${e.seats}명 | ${e.cls} ${pc(e.p)} | 나 ${f1(e.o.mine)} 컷 ${f1(e.o.nMid)}`).join('\n'); if (!t) return toast('관심 학과가 없습니다.'); navigator.clipboard.writeText(t).then(() => toast('복사했습니다.'), () => toast('복사하지 못했습니다.')); }
  });
  document.addEventListener('change', e0 => {
    const t = e0.target, d = t.dataset; if (t.id === 'xf' && t.files[0]) return void readFile(t.files[0]);
    if (d.f) { st.f[d.f] = t.type === 'checkbox' ? t.checked : d.f === 'gun' ? (t.value ? [t.value] : []) : d.f === 'min' ? Math.max(1, +t.value || 1) : t.value; st.fo = true; lim = 20; refresh(); }
    else if (d.j) { const j = st.jin[cur] = st.jin[cur] || {}, v = t.value === '' ? null : +t.value; if (d.i !== undefined) { j[d.j] = j[d.j] || [null, null, null]; j[d.j][d.i] = v; } else if (v === null) delete j[d.j]; else j[d.j] = v; const nx = ev0next(t); refresh(); if (nx) { const q = dlg.querySelector(nx); if (q) q.focus(); } }
    else if (d.ok) { if (t.checked) st.ok[d.ok] = 1; else delete st.ok[d.ok]; refresh(); } else if (d.w !== undefined) { st.wJ = +t.value; refresh(); }
    else if (d.open) { const p = st.opens[d.open] = st.opens[d.open] || {}; p[d.k] = t.value; if (!p.gun && !p.seats) delete st.opens[d.open]; calc(); save(); if (p.gun && p.seats) toast('추천 순위에 넣었습니다.'); }
    else if (t.id === 'cq') { st.cq = t.value; draw(); }
  });
  /* 입력 뒤 화면을 다시 그려도 다음 칸으로 이동 중인 초점을 유지 */
  let nextSel = null; document.addEventListener('pointerdown', e => { const q = e.target.closest && e.target.closest('[data-j]'); nextSel = q ? sel(q) : null; }); document.addEventListener('keydown', e => { if (e.key === 'Tab' && e.target.dataset && e.target.dataset.j) { const a = [...dlg.querySelectorAll('[data-j]')], n = a[a.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; nextSel = n ? sel(n) : null; } });
  const sel = q => `[data-j="${q.dataset.j}"]` + (q.dataset.i !== undefined ? `[data-i="${q.dataset.i}"]` : ''), ev0next = () => { const x = nextSel; nextSel = null; return x; };

  async function boot() {
    const s = document.getElementById('seed'); let d = null, k = null; try { const q = await idb('readonly', x => x.get('d')); if (q && q.pk) d = q; k = await idb('readonly', x => x.get('k')); } catch (e) { /* 첫 실행 */ }
    if (s) { const q = JSON.parse(s.textContent); if (!d || !d.score || st.ver !== q.ver) d = adopt(q); }
    else { await vaultFetch(); if (vault && k) try { const q = await vaultOpen(k); opened = true; if (!d || !d.score || st.ver !== q.ver) { d = adopt(q); await keep(q); } } catch (e) { /* 비밀번호가 바뀜: 다시 묻는다 */ } }
    if (d) { rows = E.unpack(d.pk); score = d.score; calc(); } draw();
  }
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'vf') return; e.preventDefault(); const pw = $('#vp').value, rem = $('#vr').checked, btn = e.target.querySelector('button'); if (!pw) return toast('비밀번호를 넣어 주세요.');
    if (!window.DecompressionStream) return toast('이 브라우저는 오래되어 열 수 없습니다. 크롬을 업데이트해 주세요.');
    btn.disabled = true; btn.textContent = '여는 중…';
    try { const key = await vaultKey(pw), q = adopt(await vaultOpen(key)); opened = true; rows = E.unpack(q.pk); score = q.score; if (rem) { await keep(q); await idb('readwrite', x => x.put(key, 'k')).catch(() => {}); } calc(); st.tab = 'rec'; save(); draw(); scrollTo(0, 0); }
    catch (x) { btn.disabled = false; btn.textContent = '열기'; toast('비밀번호가 맞지 않습니다.'); }
  });
  boot();
  window.__jeongsi = { get ev() { return ev; }, get R() { return R; }, st };
})();
