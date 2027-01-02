(function () {
  'use strict';
  const E = window.JSEngine, $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = x => x === null || x === undefined || !isFinite(x) ? '–' : (+x).toFixed(1), pc = p => Math.round(p * 100) + '%';
  const today = () => { const d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const KEY = 'jeongsi27', DEF = { f: { gun: [], sido: [], kind: ['자연'], min: 3, q: '', noWomen: false, noCaution: false }, jin: {}, opens: {}, seats: {}, hide: {}, hideU: {}, fav: {}, pin: {}, cs: '', lv: {}, dl: {}, ok: {}, pref: {}, log: {}, ups: [], kr: {}, chk: {}, wJ: .5, tab: 'rec', view: 'dare', ver: 0 };
  /* 예전 기록(지역·계열을 하나만 고르던 때)도 그대로 읽는다 */
  const arr = v => Array.isArray(v) ? v : v ? [v] : [];
  function fix(s) { st.f = Object.assign({}, DEF.f, s.f); for (const k of ['gun', 'sido', 'kind']) st.f[k] = arr(st.f[k]); delete st.ok; if (!Array.isArray(st.ups)) st.ups = []; st.fav = Object.assign({}, st.fav); st.pin = Object.assign({}, st.pin); st.lv = Object.assign({}, st.lv); st.dl = Object.assign({}, st.dl); }
  let st = Object.assign({}, DEF), rows = null, score = null, book = null, labels = null, ev = null, R = null, mode = 'bal', lim = 20, wl = 20, cl = 5, ouo = {};
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); st = Object.assign({}, DEF, s); fix(s); } catch (e) { /* 저장소를 못 쓰면 기억만 안 됨 */ }
  const save = () => { JSSync.stamp(st, Date.now(), !st.sok); if (sy.key) later(1200); try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('이 브라우저에는 저장할 수 없습니다. 백업을 내려받아 두세요.'); } };
  let tt; const toast = (m, uni) => { const t = $('#toast'); t.textContent = m; if (uni) { const b = document.createElement('button'); b.dataset.hideu = uni; b.textContent = uni + ' 전체 빼기'; t.append(' ', b); } t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), uni ? 6000 : 2600); };

  /* 분석기에서 뽑은 결과는 이 기기 안(IndexedDB)에만 보관 */
  const idb = (m, fn) => new Promise((res, rej) => { const q = indexedDB.open(KEY, 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => rej(q.error); q.onsuccess = () => { const t = q.result.transaction('kv', m), r = fn(t.objectStore('kv')); t.oncomplete = () => res(r.result); t.onerror = () => rej(t.error); }; });

  /* 비밀번호로 잠근 내 자료(my.enc). 서버에는 암호문만 있고 이 브라우저 안에서만 풀린다. 형식: JSR1 + salt16 + iv12 + AES-256-GCM(gzip(JSON)) */
  let vault = null, opened = false;
  const lock = () => vault && !opened ? `<form class="card" id="vf"><h2 style="margin-top:0">내 자료 열기</h2><p class="sub">비밀번호를 넣으면 저장해 둔 성적, 분석 결과, 진학사 자료가 바로 나옵니다.</p><label>비밀번호<input id="vp" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false"></label><label class="chk"><input type="checkbox" id="vr" checked>이 기기에서는 다음부터 바로 열기</label><div class="acts"><button class="btn" type="submit">열기</button></div></form>` : '';
  async function vaultKey(pw) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.toLowerCase().replace(/[\s-]/g, '')), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: vault.slice(4, 20), iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); }
  async function vaultOpen(key) { const z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vault.slice(20, 32) }, key, vault.slice(32)); return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); }
  async function vaultFetch() { if (!/^https?:$/.test(location.protocol) || !window.crypto || !crypto.subtle) return; try { const r = await fetch('my.enc', { cache: 'no-cache' }); if (!r.ok) return; const b = new Uint8Array(await r.arrayBuffer()); if (String.fromCharCode(...b.slice(0, 4)) === 'JSR1') vault = b; } catch (e) { /* 오프라인이거나 파일이 없음 */ } }
  /* ── 기기 연동 ── 열쇠(q.sy)는 my.enc 안에 있어 비밀번호로 연 기기만 갖는다. 서버(sync.php)에는 암호문만 간다 */
  const sy = { key: null, tok: '', v: -1, t: 0, err: '', busy: false, again: false, typed: 0 }; let syT;
  const later = ms => { clearTimeout(syT); syT = setTimeout(syncNow, ms); };
  async function syncOn(q) { if (!q.sy || sy.key || !window.CompressionStream || !/^https?:$/.test(location.protocol)) return; sy.key = await crypto.subtle.importKey('raw', JSSync.un64(q.sy.k), 'AES-GCM', false, ['encrypt', 'decrypt']); sy.tok = q.sy.t; await syncNow(); }
  async function syncNow() {
    if (!sy.key) return; clearTimeout(syT); if (sy.busy) { sy.again = true; return; }
    if (Date.now() - sy.typed < 4000) return later(4000); /* 글자를 치는 중에는 화면을 바꾸지 않는다 */
    sy.busy = true; sy.again = false; const was = sy.err, H = { 'X-Sync': sy.tok };
    try {
      let r = await fetch('sync.php?v=' + sy.v, { headers: H, cache: 'no-store' }), x = r.ok && await r.json(), got = 0, owe = true; if (!r.ok) throw r.status;
      for (let i = 0; i < 5; i++) {
        if (x.same) owe = sy.owe !== JSON.stringify(st.sy); else { const m = JSSync.merge(st, x.d ? await JSSync.unseal(sy.key, x.d) : {}); got += m.got; owe = m.owe; }
        if (!owe) { sy.v = x.v; break; }
        const own = JSON.stringify(st.sy); r = await fetch('sync.php', { method: 'POST', headers: H, body: JSON.stringify({ base: x.same ? sy.v : x.v, d: await JSSync.seal(sy.key, JSSync.pack(st)) }) });
        if (r.status === 409) { x = await r.json(); continue; } if (!r.ok) throw r.status; sy.v = (await r.json()).v; sy.owe = own; break;
      }
      if (!owe) sy.owe = JSON.stringify(st.sy); st.sok = 1; sy.t = Date.now(); sy.err = '';
      if (!sy.key) return; /* 그 사이 '모두 지우기'를 누름 */ try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 저장 못 해도 화면에는 나온다 */ }
      if (got && rows) { const y = scrollY; calc(); if (dlg.open && cur) open(cur, true); draw(); scrollTo(0, y); }
    } catch (e) { sy.err = e === 403 ? '이 기기의 열쇠가 맞지 않습니다. 화면을 새로고침해 주세요.' : '지금 서버에 닿지 않습니다. 연결되면 자동으로 맞춥니다.'; }
    sy.busy = false; const b = $('#sys'); if (b) b.innerHTML = syText(); else if (was !== sy.err && sy.err) toast('다른 기기와 맞추지 못했습니다. ' + sy.err);
    later(sy.again ? 300 : sy.err ? 20000 : 45000);
  }
  const syText = () => !sy.key ? '이 화면은 다른 기기와 연동되지 않습니다. 기록은 이 기기에만 있습니다.' : sy.err ? `<b class="c도전">연동 대기</b> ${esc(sy.err)}` : sy.t ? `<b class="c안정">켜짐</b> 마지막으로 맞춘 때 ${stamp(sy.t)}` : '맞추는 중입니다…';
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(100); }); window.addEventListener('online', () => later(100)); document.addEventListener('input', () => { sy.typed = Date.now(); });
  /* 진학사 숫자는 항목마다 '며칠 자료인지'를 함께 적고, 같은 항목은 더 새 것만 남긴다(옛 값은 지워짐) */
  /* 분석기의 과거 합격선 칸 제목 2511 = 2025년 11월 수능 = 2026학년도. h[0]이 그 해다 */
  const YR = 2026;
  const JK = { kan: '칸수', kanIdx: '칸 안 순위', kanN: '같은 칸 인원', rank: '내 등수', first: '최초합 등수', last: '최종합 등수', cut: '최종컷', total: '지원자 수', seats: '모집인원', sc: '내 환산점수', fill: '충원율', comp: '경쟁률', live: '실시간 경쟁률' };
  const dk = d => { const m = /(\d+)\/(\d+)/.exec(d || ''); return m ? (+m[1] > 8 ? +m[1] - 12 : +m[1]) * 100 + +m[2] : -9999; }, md = t => { const d = new Date(t); return String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'); };
  const ago = d => { const m = /(\d+)\/(\d+)/.exec(d || ''); return m ? Math.floor((Date.now() - new Date(+m[1] > 8 ? 2026 : 2027, m[1] - 1, +m[2])) / 864e5) : 99; };
  function put(id, v, date) {
    const j = st.jin[id] = st.jin[id] || {}, d = j.d = j.d || {}, set = [], old = [];
    if (v.kan && v.kanIdx === undefined && dk(date) >= dk(d.kan) && !(date === d.kanIdx && +v.kan === +j.kan) || v.rank && +v.rank !== +j.rank && v.kanIdx === undefined && dk(date) >= dk(d.rank)) for (const k of ['kanIdx', 'kanN']) { delete j[k]; delete d[k]; }
    for (const k in v) { if (!JK[k] || v[k] === null || v[k] === undefined || v[k] === '') continue; if (dk(date) < dk(d[k])) { old.push(k); continue; } j[k] = v[k]; d[k] = date; set.push(k); } return { set, old };
  }
  /* 실시간 경쟁률만 넣은 날은 진학사 자료를 새로 올린 것이 아니다 */
  const newest = id => { const d = (st.jin[id] || {}).d || {}; return Object.keys(d).filter(k => k !== 'live').map(k => d[k]).sort((a, b) => dk(b) - dk(a))[0] || ''; };
  function adopt(q) { st.ver = q.ver; for (const id in q.jin || {}) { const { d, tr, ...v } = q.jin[id], g = {}; for (const k in v) (g[d && d[k] || '12/29'] = g[d && d[k] || '12/29'] || {})[k] = v[k]; for (const t in g) put(id, g[t], t); if (tr) trendPut(id, tr); } for (const u in q.kr || {}) if (!st.kr[u]) st.kr[u] = q.kr[u]; st.chk = q.chk || st.chk || {}; save(); return q; }
  const trendPut = (id, t) => { const j = st.jin[id] = st.jin[id] || {}, l = t[t.length - 1], o = j.tr && j.tr[j.tr.length - 1]; if (!o || dk(l[0]) >= dk(o[0])) j.tr = t.slice(-12); };
  const keep = q => idb('readwrite', x => x.put({ pk: q.pk, score: q.score }, 'd')).catch(() => { /* 보관 실패해도 볼 수는 있음 */ });

  const TABS = [['rec', '추천 순위'], ['combo', '3장 조합'], ['up', '진학사 올리기'], ['watch', '즐겨찾기'], ['carry', '수시이월'], ['score', '성적·파일'], ['why', '근거·한계']];
  function nav() { $('#nav').innerHTML = TABS.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${st.tab === k}">${n}</button>`).join(''); }
  function flt() { const f = st.f; return { gun: f.gun, sido: f.sido, kind: f.kind.length ? f.kind.concat('공통') : [], min: +f.min || 1, q: f.q, noWomen: f.noWomen, noCaution: f.noCaution, noSpecial: true, rows }; }
  /* 뺀 학과이거나 통째로 뺀 학교의 학과. 추천·유리한 대학·3장 조합 어디에도 넣지 않는다 */
  const off = e => !!(st.hide[e.id] || st.hideU[e.o.uni]);
  function calc() { if (!rows) return; ev = E.evaluate(rows, st); const A0 = E.rank(ev, { noSpecial: true }).schools; /* 필터 없이 본 것. rank가 학과에 값을 적으므로 반드시 먼저 */ R = E.rank(ev, flt()); R.every = A0; for (const k of ['dare', 'snipe', 'weak', 'fit', 'safe', 'all']) R[k] = R[k].filter(e => !off(e)); R.schools.forEach(u => u.list = u.list.filter(e => !off(e))); R.schools = R.schools.filter(u => u.list.length); }
  const find = id => ev.list.find(e => e.id === id);

  function head() { const m = $('#me'); if (!rows) return; const s = score || {}; m.textContent = (s.text ? s.text + ' · ' : '') + `같은 성적의 대학별 중간 위치 상위 ${f1(ev.base)}%`; }
  /* 합격선 그림: 왼쪽일수록 상위(높은 등수). 초록 = 예상 합격선 안쪽 */
  function strip(e) {
    const o = e.o, a = o.h.map((v, i) => [YR - i, v]).filter(x => x[1] !== null), xs = a.map(x => x[1]).concat(o.nMid, o.mine), lo = Math.max(.1, Math.min(...xs) * .86), hi = Math.min(99, Math.max(...xs) * 1.1), L = E.logit, x = v => (4 + 92 * (L(v) - L(lo)) / (L(hi) - L(lo) || 1)).toFixed(1);
    const t = `내 위치 상위 ${f1(o.mine)}%, 올해 예상 합격선 상위 ${f1(o.nMid)}%` + (a.length ? ', 과거 합격선 ' + a.map(q => q[0] + '학년도 ' + f1(q[1]) + '%').join(', ') : ''), c = x(o.nMid), m = x(o.mine), ed = v => v < 9 ? ' l' : v > 91 ? ' r' : '';
    return `<span class="sp" role="img" aria-label="${esc(t)}"><i class="z" style="width:${c}%"></i><i class="z2" style="left:${c}%"></i>${a.map(q => `<i class="o${q[0] === YR ? ' n' : ''}" style="left:${x(q[1])}%"></i>`).join('')}<i class="cut" style="left:${c}%"></i><b class="cl${ed(c)}" style="left:${c}%">합격선</b><i class="me" style="left:${m}%"></i><b class="ml${ed(m)}" style="left:${m}%">나</b></span>`;
  }
  const ten = p => { const n = Math.round(p * 10); return p >= .95 ? '거의 모두' : p < .05 ? '거의 없음' : `10명 중 ${Math.max(1, Math.min(9, n))}명`; };
  const gap = o => { const d = o.nMid - o.mine; return Math.abs(d) < .05 ? '합격선과 같음' : d > 0 ? `<span class="c안정">${f1(d)}%p 앞섬</span>` : `<span class="c도전">${f1(-d)}%p 뒤처짐</span>`; };
  function tags(e) { const t = []; if (st.hideU[e.o.uni]) t.push('<span class="tag warn">뺀 학교</span>'); if (e.J && e.J.p) t.push(`<span class="tag acc">진학사 ${esc(newest(e.id))} 반영</span>`); if (e.opened) t.push('<span class="tag acc">이월 모집</span>'); if (e.high) t.push('<span class="tag b안정">환산식 유리</span>'); if (!e.hn) t.push('<span class="tag warn">과거 자료 없음</span>'); if (e.bad) t.push('<span class="tag warn">분석기 점수 불확실</span>'); if (e.hak) t.push('<span class="tag warn">내신 포함</span>'); if (e.seats < 5) t.push(`<span class="tag warn">소수모집</span>`); if (e.cau.length) t.push(`<span class="tag">${esc(e.cau[0].split(':')[0])}</span>`); return t.join(''); }
  /* 도전 학과에만 붙는 이유 한 줄 */
  const reason = e => { if (!(e.p < .45 && e.up > 0 && e.no)) return ''; const k = e.J && +(st.jin[e.id] || {}).kan; return `<span class="why">${e.no.length ? esc(e.no.join(' · ')) : `<b>${e.hn === 5 ? '지난' : '자료 있는'} ${e.hn}년 중 ${e.wins}번</b> 합격선 안`}</span><span class="tag ${k ? 'acc' : ''}">${k ? `진학사 ${k}칸` : e.J && e.J.p ? '진학사 칸수 없음' : '진학사 미확인'}</span>`; };
  const pm = (e, back) => { const o = e.o, all = back && st.hideU[o.uni], t = all ? `${o.uni} 전체 다시 넣기` : back ? '다시 넣기' : '제외하기'; return `<button class="pm" ${all ? `data-showu="${esc(o.uni)}"` : `data-${back ? 'show' : 'hide'}="${esc(e.id)}"`} aria-label="${esc(all ? t : `${o.uni} ${o.dep} ${t}`)}" title="${esc(t)}">${back ? '+' : '−'}</button>`; };
  const star = e => { const f = !!st.fav[e.id], t = `${e.o.uni} ${e.o.dep} 즐겨찾기${f ? '에서 빼기' : ''}`; return `<button class="st" data-star="${esc(e.id)}" aria-pressed="${f}" aria-label="${esc(t)}" title="즐겨찾기">${f ? '★' : '☆'}</button>`; };
  function row(e, i, back) { const o = e.o; return `<div class="row"><button class="rb" data-id="${esc(e.id)}"><span class="rk">${i}</span><span class="bd"><span class="nm">${esc(o.uni)} ${esc(o.dep)}</span><span class="meta">${e.gun}군 · ${e.seats}명 · ${esc(o.sido)}${(d => d && (st.fav[e.id] || d.day[2] === '6') ? ` · ${d.day[2] === '6' ? `<b class="c도전">${esc(d.txt)}</b>` : esc(d.txt)}` : '')(JSDay.get(o.uni, o.dep))}</span><span class="meta">나 상위 ${f1(o.mine)}% · 합격선 ${f1(o.nMid)}% · ${gap(o)}</span>${strip(e)}${reason(e)}${tags(e)}</span><span class="pr c${e.cls}"><b>${pc(e.p)}</b><span>${e.cls}</span><small>${ten(e.p)}</small></span></button><span class="sd">${star(e)}${pm(e, back)}</span></div>`; }
  const LEG = `<details class="card lg" id="lg"><summary><b>퍼센트와 그림 보는 법</b></summary><p><b>20%</b>는 이 학과에 나와 같은 조건으로 지원한 사람 <b>10명 중 2명쯤</b> 붙는다는 뜻입니다. 추정값이라 보장은 아닙니다.</p><span class="sp demo" role="img" aria-label="보기 그림"><i class="z" style="width:60%"></i><i class="z2" style="left:60%"></i><i class="o" style="left:48%"></i><i class="o" style="left:55%"></i><i class="o" style="left:70%"></i><i class="o n" style="left:64%"></i><i class="cut" style="left:60%"></i><b class="cl" style="left:60%">합격선</b><i class="me" style="left:34%"></i><b class="ml" style="left:34%">나</b></span><ul><li><b>파란 ▼ ‘나’</b>: 이 대학 계산식으로 본 내 등수(상위 몇 %)</li><li><b>빨간 막대</b>: 올해 예상 합격선. 여기까지 붙는다는 자리</li><li><b>회색 점</b>: 지난 5년 실제 합격선. 큰 점이 가장 최근인 2026학년도(2025년 11월 수능)</li><li><b>왼쪽이 왜 유리한가</b>: 왼쪽 끝이 전국 1등, 오른쪽으로 갈수록 등수가 내려갑니다. 내가 막대보다 왼쪽이면 마지막 합격자보다 등수가 앞선 것이고, 초록 칸 안에 있는 것입니다.</li><li><b>막대보다 조금 앞서는데 왜 40%인가</b>: 막대는 예상일 뿐이고 해마다 오르내립니다. 그 흔들림까지 셈한 확률이라, 확실히 앞서야 높게 나옵니다.</li><li><b>과거 자료 없음</b>: 분석기에 지난 합격선이 하나도 없는 학과(새로 생기거나 바뀐 학과 등)입니다. 확률이 올해 예상치에만 기대므로 진학사로 꼭 확인하세요.</li><li>회색 점이 넓게 흩어진 학과는 해마다 합격선이 크게 흔들려 예측이 덜 확실합니다.</li></ul></details>`;
  const hid = () => {
    const L = Object.keys(st.hide).map(find).filter(e => e && !st.hideU[e.o.uni]).sort((a, b) => b.p - a.p), U = Object.keys(st.hideU).sort(); if (!L.length && !U.length) return '';
    return `<details class="card" id="hd" ${st.ho ? 'open' : ''}><summary><b>제외한 ${[U.length ? `학교 ${U.length}개` : '', L.length ? `학과 ${L.length}개` : ''].filter(Boolean).join(' · ')}</b> <span class="sub">눌러서 열기</span></summary><p class="sub">＋를 누르면 위 목록의 원래 순위 자리로 돌아갑니다.</p>${U.length ? `<div class="list">${U.map(u => `<div class="row"><span class="ru"><b>${esc(u)}</b><span class="sub">이 학교 학과 전체</span></span><button class="pm" data-showu="${esc(u)}" aria-label="${esc(u)} 전체 다시 넣기" title="다시 넣기">+</button></div>`).join('')}</div>` : ''}${L.length ? `<div class="list">${L.map((e, i) => row(e, i + 1, true)).join('')}</div>` : ''}</details>`;
  };
  const weak = () => R.weak.length ? `<details class="card" id="wk" ${st.wo ? 'open' : ''}><summary><b>근거 약함 ${R.weak.length}개</b> <span class="sub">눌러서 열기</span></summary><p class="sub">확률은 20% 안팎이지만 과거 합격선이나 환산식이 받쳐 주지 않는 학과입니다. 진학사 칸수를 확인하기 전에는 원서를 쓰지 마세요.</p>${st.wo ? `<div class="list">${R.weak.slice(0, wl).map((e, i) => row(e, i + 1)).join('')}</div>${R.weak.length > wl ? `<button class="btn g" data-act="morew">더 보기 (${R.weak.length - wl}개 남음)</button>` : ''}` : ''}</details>` : '';
  const INFO = {
    dare: ['스나이핑 추천', '칸수가 낮아도 걸어볼 이유가 있는 학과입니다. 지난 합격선 안에 2번 이상 들었고, 과거 기준 확률이 25% 이상이며, 환산식도 확인한 곳만 담았습니다. 한 장만 쓰세요.'],
    fit: ['추합으로 합격할 만한 곳', '예상 합격선 근처입니다. 최초합보다 추가합격을 기대하는 자리입니다.'],
    safe: ['안정적으로 붙을 만한 곳', '분석기 확률과 5개년 실측 확률이 둘 다 높은 학과만 골랐습니다.'],
    school: ['이 성적에 유리한 대학', '같은 성적이라도 대학마다 계산식이 달라 등수가 달라집니다. 내 등수가 가장 많이 올라가는 대학부터 놓았습니다. 한 대학도 계열마다 식이 다르면 따로 나옵니다.']
  };
  const chips = (k, L) => `<div class="cg" role="group" aria-label="${{ gun: '모집군', sido: '지역', kind: '계열' }[k]}"><button class="chip" data-fc="${k}" data-v="" aria-pressed="${!st.f[k].length}">전체</button>${L.map(g => `<button class="chip" data-fc="${k}" data-v="${esc(g)}" aria-pressed="${st.f[k].includes(g)}">${esc(g)}${k === 'gun' ? '군' : ''}</button>`).join('')}</div>`;
  function filters() {
    const f = st.f, sd = [...new Set(rows.map(o => o.sido))].filter(Boolean).sort();
    return `<details class="card" ${st.fo ? 'open' : ''} id="fd"><summary><b>필터</b> <span class="sub">${[f.gun.length && f.gun.join('·') + '군', f.sido.join('·'), f.kind.length && f.kind.join('·') + '계열', f.min + '명 이상', f.q].filter(Boolean).map(esc).join(' / ')}</span></summary><p class="sub">여러 개를 함께 고를 수 있습니다.</p>
    <div class="fl"><b>모집군</b>${chips('gun', ['가', '나', '다'])}</div><div class="fl"><b>지역</b>${chips('sido', sd)}</div><div class="fl"><b>계열</b>${chips('kind', ['자연', '인문'])}</div>
    <div class="filters"><label>최소 모집인원<input type="number" min="1" data-f="min" value="${esc(f.min)}"></label><label>이 말이 든 학과만 추천 (검색과 같은 방식)<input type="search" data-f="q" value="${esc(f.q)}" placeholder="전자 기계 -간호"></label></div>
    <label class="chk"><input type="checkbox" data-f="noWomen" ${f.noWomen ? 'checked' : ''}>여대 제외</label><label class="chk"><input type="checkbox" data-f="noCaution" ${f.noCaution ? 'checked' : ''}>승선·보건·사범·예체능 제외</label></details>`;
  }
  const upBar = () => { const ids = Object.keys(st.jin).filter(i => newest(i)), d = ids.map(newest).sort((a, b) => dk(b) - dk(a))[0]; return `<button class="ub" data-tab="up"><b>진학사 화면 올리기</b><span>${d ? `지금 ${ids.length}개 학과, 최신 ${d} 자료` : '사진이나 녹화를 올리면 숫자를 읽습니다'}</span></button>`; };
  const lvl = a => a > .15 ? ['유리', '안정'] : a < -.15 ? ['불리', '도전'] : ['보통', ''];
  /* 유리한데 지금 목록에 없는 대학과 그 이유. 말없이 사라지지 않게 한다 */
  function gone() {
    const shown = new Set(R.schools.filter(u => u.adv > .15).map(u => u.uni)), G = {}, f = flt(), one = { gun: '모집군 필터', sido: '지역 필터', kind: '계열 필터', min: '최소 모집인원', q: '‘이 말이 든 학과만’ 필터', noWomen: '여대 제외', noCaution: '승선·보건·사범·예체능 제외' };
    for (const u of R.every) if (u.adv > .15 && !shown.has(u.uni)) { const g = G[u.uni] = G[u.uni] || { uni: u.uni, adv: u.adv, list: [] }; g.list.push(...u.list); }
    return Object.values(G).sort((a, b) => b.adv - a.adv).map(g => {
      if (st.hideU[g.uni]) return Object.assign(g, { why: '학교 전체를 뺐음', back: 1 }); const L = g.list.filter(e => !st.hide[e.id]); if (!L.length) return Object.assign(g, { why: '학과를 모두 뺐음' });
      const miss = (e, k) => !E.passFilter(e, { [k]: f[k], rows }), w = Object.keys(one).filter(k => L.every(e => miss(e, k))), any = w.length ? w : Object.keys(one).filter(k => L.some(e => miss(e, k)));
      return Object.assign(g, { flt: 1, why: any.map(k => one[k] + (k === 'gun' ? ` (이 대학은 ${[...new Set(L.map(e => e.gun))].sort().join('·')}군)` : k === 'sido' ? ` (이 대학은 ${L[0].o.sido})` : '')).join(', ') });
    });
  }
  function goneBox() {
    const L = gone(); if (!L.length) return '';
    const li = A => `<ul class="gn">${A.map(g => `<li><span><b>${esc(g.uni)}</b> <span class="sub">${esc(g.why)}</span></span>${g.back ? `<button class="btn g" data-showu="${esc(g.uni)}">다시 넣기</button>` : ''}</li>`).join('')}</ul>`;
    return `<div class="note" id="gn"><b>유리한데 아래 목록에 안 보이는 대학 ${L.length}곳</b>${li(L.slice(0, 5))}${L.length > 5 ? `<details><summary>나머지 ${L.length - 5}곳</summary>${li(L.slice(5))}</details>` : ''}${L.some(g => g.flt) ? '<button class="btn g" data-act="fclr">필터 모두 풀기</button>' : ''}</div>`;
  }
  /* 무엇을 계산했고 무엇이 빠졌는지 */
  function cover() {
    const col = new Set(rows.filter(E.isCollege).map(o => o.uni)), X = rows.filter(o => !col.has(o.uni) && !E.isSpecial(o)), all = new Set(X.map(o => o.uni)), L = ev.list.filter(e => !E.isSpecial(e.o)), done = new Set(L.map(e => e.o.uni)), no = [...all].filter(u => !done.has(u)).sort(), ok = new Set(R.every.map(u => u.uni)), far = [...new Set(L.filter(e => e.adv > .15 && !e.bad && !ok.has(e.o.uni)).map(e => e.o.uni))].sort();
    return `<details class="card" id="cv"><summary><b>4년제 ${done.size}개 대학, ${L.length.toLocaleString()}개 학과를 모두 계산했습니다</b> <span class="sub">빠진 곳 보기</span></summary>${far.length ? `<p><b>계산식은 유리하지만 붙을 확률 20% 이상인 학과가 없는 대학 ${far.length}곳</b><br><span class="sub">${esc(far.join(', '))}</span></p>` : ''}${no.length ? `<p><b>가·나·다군에서 지금 지원할 수 있는 학과가 없는 대학 ${no.length}곳</b> <span class="sub">(수시이월이 생겨야 열리거나 군외 모집)</span><br><span class="sub">${esc(no.join(', '))}</span></p>` : ''}<p class="sub">전문대는 계산하지 않습니다.</p></details>`;
  }
  function school() {
    const U = R.schools, n = k => U.filter(u => lvl(u.adv)[0] === k).length, v = st.sv || '유리', L = U.filter(u => v === '전체' || lvl(u.adv)[0] === v), b = ev.base;
    return `<div class="seg">${['유리', '보통', '불리', '전체'].map(k => `<button data-sv="${k}" aria-pressed="${v === k}">${k}<b>${k === '전체' ? U.length : n(k)}</b></button>`).join('')}</div><p class="sub">이 성적의 보통 위치는 상위 ${f1(b)}%입니다. 붙을 확률 20% 이상인 학과가 있는 대학만 세었습니다. 누르면 학과가 열립니다. 같은 대학이 여러 번 나오면 군이 아니라 학과 계열마다 점수 계산식이 달라서 나뉜 것입니다.</p>${goneBox()}
    ${L.slice(0, lim).map((u, i) => { const d = b - u.mine, w = lvl(u.adv), x = [...new Set(u.list.map(e => e.o.dep))], gs = ['가', '나', '다'].map(g => [g, u.list.filter(e => e.gun === g).length]).filter(g => g[1]), many = U.filter(q => q.uni === u.uni).length > 1; return `<details class="card sc" data-sc="${esc(u.key)}" ${st.so === u.key ? 'open' : ''}><summary><span class="rk">${i + 1}</span><span><b>${esc(u.uni)}</b> <span class="tag ${w[1] ? 'b' + w[1] : ''}">${w[0]}</span> ${gs.map(g => `<span class="tag acc">${g[0]}군${gs.length > 1 ? ' ' + g[1] : ''}</span>`).join(' ')}${many ? `<span class="meta">계산식: ${esc(u.key.split('|')[1])}</span>` : ''}<span class="meta">이 대학 식에서 상위 ${f1(u.mine)}% · 보통보다 ${Math.abs(d) < .05 ? '차이 없음' : f1(Math.abs(d)) + '%p ' + (d > 0 ? '위' : '아래')}</span><span class="meta">${esc(x.slice(0, 2).join(', '))}${x.length > 2 ? ` 등 ${x.length}개 학과` : ''}</span></span><span class="cnt">${[['안정', '안정'], ['적정', '추합'], ['도전', '도전']].filter(k => u.n[k[0]]).map(k => `<span class="tag b${k[0]}">${k[1]} ${u.n[k[0]]}</span>`).join('')}</span></summary>${st.so === u.key ? `<div class="acts"><button class="btn g" data-hideu="${esc(u.uni)}">이 학교 전체 빼기</button></div><div class="list">${u.list.slice(0, 30).map((e, k) => row(e, k + 1)).join('')}</div>` : ''}</details>`; }).join('') || '<div class="card empty">조건에 맞는 대학이 없습니다. 필터를 넓혀 보세요.</div>'}${L.length > lim ? `<button class="btn g" data-act="more">더 보기 (${L.length - lim}개 남음)</button>` : ''}${cover()}`;
  }
  /* ── 대학·학과 검색: 필터와 상관없이 전부에서 찾는다 ── */
  let sq = '', sl = 20;
  const QH = '띄어쓰면 하나라도 들어간 곳, 쉼표(,)나 &는 모두 들어간 곳만. -단어는 빼기';
  function found() {
    const f = E.query(sq, rows); if (f.empty) return ''; const A = ev.list.filter(e => !E.isSpecial(e.o) && f(e.o)).sort((a, b) => b.p - a.p), S = new Set(ev.list.map(e => e.id)), X = rows.filter(o => !S.has(o.id) && !E.isSpecial(o) && f(o)), c = X.filter(o => o.gun === '수시이월').length, col = X.filter(o => E.isCollege(o) || o.gun === '군외').length, no = X.filter(o => o.gun.length === 1);
    const n = k => A.filter(e => e.cls === k).length, U = new Set(A.map(e => e.o.uni)).size;
    return `<h2>검색 결과 ${A.length}개 학과${A.length ? `, ${U}개 대학` : ''}</h2><p class="sub">${A.length ? `안정 ${n('안정')} · 적정 ${n('적정')} · 도전 ${n('도전')} · 위험 ${n('위험')}. 필터와 상관없이 모두 찾아 확률이 높은 순서로 놓았습니다. 누르면 진학사와 고속성장분석기에서 내 위치가 나옵니다.` : f.and > 1 ? '모두 들어간 학과가 없습니다. 쉼표나 & 대신 띄어쓰면 하나라도 들어간 곳을 찾습니다.' : '찾는 말이 들어간 학과가 없습니다.'}</p>
    ${A.length ? `<div class="list">${A.slice(0, sl).map((e, i) => row(e, i + 1, off(e))).join('')}</div>` : ''}${A.length > sl ? `<button class="btn g" data-act="mores">더 보기 (${A.length - sl}개 남음)</button>` : ''}
    ${c ? `<div class="note">수시이월이 생겨야 열리는 학과가 ${c}개 더 있습니다. <button class="lk" data-tab="carry" data-cq="${esc(sq)}">수시이월에서 보기</button></div>` : ''}${no.length ? `<div class="note">이 성적으로 지원할 수 없거나 계산이 안 되는 학과: ${no.slice(0, 8).map(o => esc(`${o.uni} ${o.dep}`)).join(', ')}${no.length > 8 ? ` 외 ${no.length - 8}개` : ''}</div>` : ''}${col ? `<p class="sub">전문대와 가·나·다군 밖 모집 ${col}개는 계산하지 않습니다.</p>` : ''}`;
  }
  const sbox = () => `<div class="sb"><label for="sq"><b>대학·학과 검색</b></label><input type="search" id="sq" value="${esc(sq)}" placeholder="부경대 해양대" autocomplete="off" enterkeyhint="search"><p class="sub">${esc(QH)}</p></div>`;
  function rec() { const q = !E.query(sq, rows).empty; return `${sbox()}<div id="sr">${q ? found() : ''}</div><div id="rl"${q ? ' hidden' : ''}>${recList()}</div>`; }
  function recList() {
    const v = st.view, n = { dare: R.snipe.length, fit: R.fit.length, safe: R.safe.length, school: R.schools.filter(u => u.adv > .15).length };
    let h = `${upBar()}<div class="seg">${[['dare', '도전'], ['fit', '추합권'], ['safe', '안정'], ['school', '유리한 대학']].map(([k, t]) => `<button data-view="${k}" aria-pressed="${v === k}">${t}<b>${n[k]}</b></button>`).join('')}</div>${filters()}<h2>${INFO[v][0]}</h2><p class="sub">${INFO[v][1]}</p>`;
    if (v === 'school') return h + school() + LEG + hid();
    const B = v === 'dare' ? R.snipe : R[v], od = v === 'safe' ? st.ord === 'p' ? 'p' : 'cut' : st.ord || '', A = od === 'p' ? B.slice().sort((a, b) => b.p - a.p || b.vRaw - a.vRaw) : od === 'cut' ? B.slice().sort((a, b) => b.vRaw - a.vRaw || b.p - a.p) : B, F = A.filter(e => e.adv > .15), L = st.of ? F : A; n[v] = L.length;
    h += `<div class="cg of" role="group" aria-label="유리한 대학만 보기"><button class="chip" data-of="" aria-pressed="${!st.of}">전체 ${A.length}</button><button class="chip" data-of="1" aria-pressed="${!!st.of}">유리한 대학만 ${F.length}</button></div>
      <div class="cg of" role="group" aria-label="순서">${[...(v === 'safe' ? [] : [['', '추천 순']]), ['cut', '합격선 높은 순'], ['p', '확률 높은 순']].map(([k, t]) => `<button class="chip" data-ord="${k}" aria-pressed="${od === k}">${t}</button>`).join('')}</div><p class="sub">${{ '': v === 'dare' ? '붙을 확률 × 높아지는 폭이 큰 순서입니다.' : '확률과 합격선 높이를 함께 본 순서입니다.', cut: '올해 예상 합격선이 높은(들어가기 어려운) 학과부터 놓았습니다.', p: '붙을 확률이 높은 학과부터 놓았습니다. 뒤로 갈수록 합격선이 높은 편입니다.' }[od]}</p>`;
    if (st.of) { /* 한두 대학이 첫 화면을 다 채우지 않게 대학별로 묶는다. 대학 순서는 그 대학의 가장 앞선 학과 순서 */
      const G = []; for (const e of L) { let g = G.find(x => x.uni === e.o.uni); if (!g) G.push(g = { uni: e.o.uni, list: [] }); g.list.push(e); } n[v] = G.length; let k = 0;
      h += LEG + `<p class="sub">유리한 대학 ${G.length}곳을 대학별로 묶고 앞선 학과 2개씩 보여 줍니다.</p>` + (G.slice(0, lim).map(g => { const all = ouo[g.uni] || g.list.length < 4, m = g.list.length - 2; return `<div class="ou"><h3>${++k}. ${esc(g.uni)} <span class="sub">${g.list.length}개 학과</span></h3><div class="list">${(all ? g.list : g.list.slice(0, 2)).map((e, q) => row(e, q + 1)).join('')}</div>${g.list.length > 3 ? `<button class="btn g" data-ou="${esc(g.uni)}">${all ? '접기' : `나머지 ${m}개 학과 보기`}</button>` : ''}</div>`; }).join('') || `<div class="card empty">지금 조건에는 유리한 대학이면서 ${{ dare: '도전', fit: '추합권', safe: '안정' }[v]}인 학과가 없습니다.</div>`);
    } else h += LEG + (L.length ? `<div class="list">${L.slice(0, lim).map((e, i) => row(e, i + 1)).join('')}</div>` : '<div class="card empty">조건에 맞는 학과가 없습니다. 필터를 넓혀 보세요.</div>');
    if (n[v] > lim) h += `<button class="btn g" data-act="more">더 보기 (${n[v] - lim}${st.of ? '곳' : '개'} 남음)</button>`;
    return h + (v === 'dare' ? weak() : '') + hid();
  }
  const MODES = { safe: ['재수 회피', { fail: 3.5, minSafe: .93 }, '95% 안팎의 카드 한 장을 반드시 넣고 전부 떨어질 위험을 가장 크게 봅니다.'], bal: ['균형', { fail: 2, minSafe: .88, dare: true }, '안정 한 장을 깔고, 도전 한 장과 추합권 한 장을 얹습니다.'], dare: ['공격', { fail: .8, minSafe: .8, dare: true }, '안정 기준을 80%로 낮추고 더 높은 합격선을 노립니다.'] };
  /* 올린 진학사 자료에서 최종컷이 실제로 올랐는지: 첫 날과 마지막 날 비교 */
  const rise = () => { const T = Object.values(st.jin).map(j => j.tr).filter(t => t && t.length > 3); return { n: T.length, up: T.filter(t => t[t.length - 1][1] > t[0][1]).length }; };
  function last() {
    const old = Object.keys(st.jin).map(i => ({ e: find(i), d: newest(i) })).filter(x => x.e && x.d && !off(x.e) && (dk(x.d) < 31 || ago(x.d) >= 2)).sort((a, b) => dk(a.d) - dk(b.d)), r = rise();
    return `<details class="card" id="lc"><summary><b>지원 전 마지막 점검</b> <span class="sub">${old.length ? `진학사 새로 올릴 학과 ${old.length}곳` : '진학사 자료 최신'}</span></summary><ol class="ck">
    <li><b>진학사는 12월 31일 이후 자료로 판단하세요.</b> 접수 전날과 마감 전날에 한 번씩 새로 올리는 것이 좋습니다. 접수가 다가올수록 안정 지원이 늘어 합격선이 오르는 학과가 많습니다.${r.n ? ` 올려 주신 자료에서도 추세가 있는 ${r.n}곳 중 ${r.up}곳이 올랐습니다.` : ''}${old.length ? `<br>다시 올릴 곳: ${old.map(x => `<button class="lk" data-id="${esc(x.e.id)}">${esc(x.e.o.uni)} ${esc(x.e.o.dep)}</button> (${esc(x.d)})`).join(', ')}` : ''}</li>
    <li><b>수시이월은 확인하되 크게 기대하지 마세요.</b> 대부분 학과마다 한두 명이라 합격선은 거의 그대로입니다. 다만 요강에 0명이던 학과가 새로 열리기도 합니다. <button class="lk" data-tab="carry">수시이월에서 보기</button></li>
    <li><b>마감 날 마지막으로 발표된 경쟁률을 넣으세요.</b> 학과를 누르고 ‘진학사 숫자’의 실시간 경쟁률에 넣습니다. 발표될 때마다 넣으면 흐름이 그려집니다. 그 뒤로 지원자가 두 배까지 늘 수 있다고 보고 판정합니다.</li>
    <li><b>도전 카드는 비슷한 학과 중 경쟁률이 낮은 쪽</b>이 낫습니다. 단, 혼자 유별나게 낮은 학과는 막판에 몰리니 피하세요.</li>
    <li><b>세 장 중 한두 장은 반드시 붙을 곳</b>에 쓰세요. 재도전을 생각하더라도 세 장 모두 크게 올려 쓰지 않는 편이 좋습니다.</li>
    <li><b>마지막 경쟁률은 마감 3시간 전까지만 나옵니다.</b> 올해부터 모든 대학이 같습니다. 6일에 마감하는 대학도 있으니 먼저 확인하세요. 즐겨찾기한 대학의 마감 순서는 <button class="lk" data-tab="watch">즐겨찾기</button>에 있습니다.</li></ol></details>`;
  }
  /* 마감 시각: 표에 있는 값 + 직접 적은 메모. 남은 시간은 그릴 때 계산 */
  const tleft = d => { if (!d || !d.end) return ''; const n = Date.now(), h = (d.end - n) / 36e5; return h <= 0 ? '접수 끝남' : n > d.last ? `마지막 발표 지남 · ${h < 1 ? Math.ceil(h * 60) + '분' : Math.floor(h) + '시간'} 남음` : h < 48 ? `${Math.floor(h)}시간 남음` : `${Math.floor(h / 24)}일 남음`; };
  function due() {
    const U = [...new Map(favs().filter(e => !off(e)).map(e => [e.o.uni, e])).values()].map(e => ({ u: e.o.uni, d: JSDay.get(e.o.uni) })).sort((a, b) => (a.d && a.d.end || 9e15) - (b.d && b.d.end || 9e15)); if (!U.length) return '';
    return `<div class="card due"><h3 class="t0">즐겨찾기 대학 마감 순서</h3><table class="t"><tr><th>대학</th><th>접수 마감</th><th>마지막 경쟁률</th></tr>${U.map(({ u, d }) => `<tr><td>${esc(u.replace('대학교', '대'))}</td><td>${d ? `<b${d.day[2] === '6' ? ' class="c도전"' : ''}>${esc(d.txt.replace(' 마감', ''))}</b><br><span class="sub">${tleft(d)}</span>` : '확인 못 함'}${st.dl[u] ? `<br><span class="sub">내 메모: ${esc(st.dl[u])}</span>` : ''}</td><td>${d && d.rate ? esc(d.rate) : '–'}</td></tr>`).join('')}</table><p class="sub">올해는 모든 대학이 <b>마감 3시간 전까지만</b> 중간 경쟁률을 보여 줍니다. 최종 경쟁률은 마감 다음 날 오전 9시부터 나옵니다. 마감 시각까지 결제를 마쳐야 접수됩니다. 바뀔 수 있으니 접수 전날 입학처에서 한 번 더 확인하세요.</p></div>`;
  }
  const favs = () => Object.keys(st.fav).filter(k => st.fav[k]).map(find).filter(Boolean);
  const cards = (c, i) => `<div class="card"><b>${i + 1}안</b> <span class="sub">한 곳 이상 합격 ${(c.all * 100).toFixed(1)}% · 모두 불합격 ${(c.fail * 100).toFixed(1)}%</span>${c.safe === false ? ' <span class="tag warn">안정 카드 없음</span>' : ''}<div class="combo" style="margin-top:8px">${c.t.map((e, k) => e ? `<button data-id="${esc(e.id)}"><span class="tag b${e.cls}">${'가나다'[k]}군 ${e.cls} ${pc(e.p)}</span>${c.safe !== undefined && st.pin['가나다'[k]] === e.id ? ' <span class="tag">고정</span>' : ''}<br><b>${esc(e.o.uni)}</b><br>${esc(e.o.dep)}<br><span class="sub">${e.seats}명 · 나 ${f1(e.o.mine)} / 컷 ${f1(e.o.nMid)}${(d => d ? `<br>${esc(d.txt)}` : '')(JSDay.get(e.o.uni, e.o.dep))}</span>${e.high ? '<br><span class="tag b안정">환산식 유리</span>' : ''}</button>` : `<div class="sub">${'가나다'[k]}군 ${c.safe === undefined ? '후보' : '즐겨찾기'} 없음</div>`).join('')}</div></div>`;
  /* 즐겨찾기로 만드는 3장 */
  function favCombo(m) {
    const A = favs(), L = A.filter(e => !off(e)), g = k => L.filter(e => e.gun === k).sort((a, b) => b.p - a.p), C = E.favCombos(L, m[1], st.pin), J = Object.keys(st.jin).filter(i => !st.fav[i] && find(i)), add = J.length ? `<div class="acts"><button class="btn g" data-act="favjin">진학사를 올린 ${J.length}곳도 즐겨찾기에 넣기</button></div>` : '';
    if (!L.length) return `<div class="card empty">${A.length ? '즐겨찾기한 학과가 모두 제외되어 있습니다.' : '아직 즐겨찾기가 없습니다. 추천 순위나 검색 결과에서 학과 오른쪽의 ☆를 누르면 여기에 모입니다.'}${add}</div>`;
    const pins = ['가', '나', '다'].filter(k => g(k).some(e => e.id === st.pin[k])), none = ['가', '나', '다'].filter(k => !g(k).length);
    return `<h2>군별 즐겨찾기 ${L.length}곳</h2><p class="sub">확률이 높은 순서입니다. 꼭 쓸 학과는 <b>고정</b>을 누르세요. 나머지 군만 바꿔 가며 다시 짭니다. 후보는 가·나군마다 6~9곳이면 넉넉하고, 다군은 적어도 됩니다.</p>
    <div class="fv">${['가', '나', '다'].map(k => `<div class="card"><b>${k}군</b> <span class="sub">${g(k).length}곳</span>${g(k).map(e => `<div class="fi"><button class="lk" data-id="${esc(e.id)}">${esc(e.o.uni)} ${esc(e.o.dep)}</button><span class="sub"><b class="c${e.cls}">${e.cls} ${pc(e.p)}</b> · 나 ${f1(e.o.mine)} / 컷 ${f1(e.o.nMid)}</span><button class="chip" data-pin="${esc(e.id)}" aria-pressed="${st.pin[k] === e.id}" aria-label="${esc(`${e.o.uni} ${e.o.dep} 고정`)}">${st.pin[k] === e.id ? '고정됨' : '고정'}</button><button class="st" data-star="${esc(e.id)}" aria-pressed="true" aria-label="${esc(`${e.o.uni} ${e.o.dep} 즐겨찾기에서 빼기`)}">★</button></div>`).join('') || '<p class="sub">없음</p>'}</div>`).join('')}</div>${add}
    ${A.length > L.length ? `<p class="sub">즐겨찾기했지만 제외한 ${A.length - L.length}곳은 뺐습니다.</p>` : ''}${none.length ? `<div class="note">${none.join('·')}군에 즐겨찾기가 없어 ${3 - none.length}장만으로 계산했습니다. 추천 순위에서 ${none.join('·')}군 학과를 더 담아 보세요.</div>` : ''}
    <h2>추천 조합</h2><p class="sub">${pins.length ? `${pins.join('·')}군을 고정하고 ` : ''}가능한 조합 ${C.length}가지를 모두 견줘 좋은 순서로 놓았습니다.</p>${C[0].safe ? '' : `<div class="note bad"><b>안정 카드가 들어간 조합이 없습니다.</b> ${pins.length === 3 ? '고정한 세 곳에 ‘안정’이 하나도 없습니다.' : '추천 순위의 ‘안정’에서 적어도 한 곳은 즐겨찾기에 담으세요.'}</div>`}${m[1].dare && !C[0].dare && C[0].safe ? `<div class="note">도전 카드가 없습니다. 추합이 돌면 붙을 만한 곳을 한 장 넣고 싶으면 ${pins.length === 3 ? '고정을 하나 풀고 ' : ''}‘도전’에서 즐겨찾기에 담으세요.</div>` : ''}
    ${C.slice(0, cl).map(cards).join('')}${C.length > cl ? `<button class="btn g" data-act="morec">더 보기 (${C.length - cl}개 남음)</button>` : ''}
    ${L.some(e => e.hak || e.bad) ? '<div class="note">내신이 섞이거나 분석기 점수가 불확실한 학과도 즐겨찾기라서 넣었습니다. 그 학과의 확률은 덜 정확하고, 안정 카드로는 세지 않습니다.</div>' : ''}`;
  }
  function combo() {
    const m = MODES[mode], fv = st.cs === 'fav', C = fv ? [] : E.combos(R.all, m[1]);
    return `<h2>가·나·다 3장 조합</h2><div class="cg of" role="group" aria-label="어디서 고를지">${[['', '전체 학과에서'], ['fav', `★ 즐겨찾기에서 ${favs().length}`]].map(([k, t]) => `<button class="chip" data-cs="${k}" aria-pressed="${(st.cs || '') === k}">${t}</button>`).join('')}</div><p class="sub">${fv ? '★ 표시한 학과만으로 3장을 짭니다. 필터는 적용하지 않습니다.' : '상위 학과를 모두 조합해 기대값이 큰 순서로 보여 줍니다. 추천 순위의 필터가 그대로 적용됩니다.'}</p><div class="seg">${Object.entries(MODES).map(([k, x]) => `<button data-mode="${k}" aria-pressed="${k === mode}">${x[0]}</button>`).join('')}</div>${last()}${fv ? '' : filters()}<p class="sub">${fv ? { safe: '전부 떨어질 위험을 가장 크게 봅니다.', bal: '안정 한 장과 도전 한 장을 먼저 챙기고, 붙을 확률과 합격선 높이를 고르게 봅니다.', dare: '도전을 넣되 합격선이 높은 쪽에 무게를 둡니다.' }[mode] : m[2]}</p>
    ${fv ? favCombo(m) : (C.length ? C.map(cards).join('') : '<div class="card empty">안정 카드 조건을 만족하는 조합이 없습니다. 필터를 넓혀 보세요.</div>') + hid()}
    <div class="note">합격 확률은 세 학과가 서로 독립이라고 보고 곱한 값입니다. ${fv ? '' : '내신이 섞이는 학과는 실제 내신을 모르므로 조합에서 뺐습니다. '}실제로는 한 해 분위기가 함께 움직이므로 ‘모두 불합격’ 위험은 표시보다 큽니다. </div>`;
  }
  function watch() {
    const ids = [...new Set([...Object.keys(st.fav).filter(k => st.fav[k]), ...Object.keys(st.jin), ...Object.keys(st.log)])], L = ids.map(find).filter(Boolean).sort((a, b) => b.p - a.p);
    return `${upBar()}<h2>즐겨찾기와 진학사 기록</h2><p class="sub">진학사 숫자를 올린 학과와 ★ 표시한 학과입니다. 학과를 누르면 숫자를 직접 고칠 수도 있습니다.</p>${favs().length ? '<div class="acts"><button class="btn" data-tab="combo" data-cs2="fav">즐겨찾기로 3장 짜기</button></div>' : ''}${due()}
    ${L.length ? `<div class="list">${L.map((e, i) => row(e, i + 1, off(e))).join('')}</div>` : '<div class="card empty">아직 없습니다. 추천 순위나 검색 결과에서 학과 오른쪽의 ☆를 누르세요.</div>'}
    <div class="card"><h3 style="margin-top:0">진학사 비중</h3><label class="sub">지금 ${Math.round(st.wJ * 100)}% — 모의지원자가 적은 초반에는 낮게, 접수 직전에는 높게 두세요.<input type="range" min="0" max="0.8" step="0.1" value="${st.wJ}" data-w style="width:100%"></label></div>
    <div class="card"><h3 style="margin-top:0">기기 연동</h3><p id="sys">${syText()}</p><p class="sub">같은 비밀번호로 연 기기끼리 즐겨찾기, 고정, 제외한 학과, 진학사 숫자, 경쟁률 기록, 메모가 똑같이 맞춰집니다. 서버에는 암호로 잠근 내용만 보관합니다. 사진과 녹화는 보내지 않습니다.</p><div class="acts"><button class="btn g" data-act="sync">지금 맞추기</button></div></div>
    <div class="card"><h3 style="margin-top:0">백업</h3><p class="sub">만일을 대비해 기록을 파일로 내려받을 수 있습니다.</p><div class="acts"><button class="btn g" data-act="export">기록 내려받기</button><button class="btn g" data-act="import">기록 불러오기</button><button class="btn g" data-act="copy">즐겨찾기 글로 복사</button><button class="btn g" data-act="wipe">이 기기에서 모두 지우기</button></div></div>`;
  }
  /* ── 진학사 화면 올리기 ── */
  let busy = null, res = null, liveS = null, cres = null;
  const UPBTN = (act, t, g) => `<button class="btn${g ? ' g' : ''}" data-act="${act}">${t}</button>`;
  function up() {
    const J = Object.keys(st.jin).filter(i => newest(i)).map(i => ({ i, o: rows.find(o => o.id === i), j: st.jin[i], d: newest(i) })).filter(x => x.o).sort((a, b) => dk(b.d) - dk(a.d) || (b.j.up || 0) - (a.j.up || 0));
    return `<h2>진학사 화면 올리기</h2><p class="sub">도전할 학과의 진학사 화면을 사진이나 녹화로 올리면 숫자를 읽어 확률과 순위를 다시 계산합니다. 그림은 이 기기 안에서만 읽고 저장하거나 보내지 않습니다.</p>
    <div class="drop" id="dz">${busy ? `<b id="bm">${esc(busy.m)}</b><div class="pg"><i id="bp" style="width:${busy.p || 3}%"></i></div>${liveS ? UPBTN('livestop', '다 봤습니다, 정리하기') : ''}${ctl ? `<p class="sub" id="bt">${esc(busy.s || '')}</p><p class="sub">다 읽을 때까지 이 화면을 켜 두세요. 다른 앱으로 가면 멈췄다가 돌아오면 이어서 읽습니다.</p><div class="acts">${UPBTN('rdstop', '여기까지만 읽고 반영', 1)}</div>` : ''}` : `<b>사진·녹화 파일을 여기로 끌어다 놓거나, 복사한 뒤 Ctrl+V</b><div class="acts">${UPBTN('pick', '사진·녹화 고르기')}${navigator.clipboard && navigator.clipboard.read ? UPBTN('clip', '복사한 그림 붙여넣기', 1) : ''}${window.JSOcr && JSOcr.canLive ? UPBTN('live', '진학사 창 보면서 바로 읽기', 1) : ''}</div>`}</div>
    <details class="card"><summary><b>어느 화면을 찍으면 되나요?</b></summary><ul><li>학과를 연 뒤 <b>합격예측</b> 탭을 아래까지 천천히 내리고, <b>예측변동</b> 탭도 끝까지 내려 주세요. 학과 이름이 있는 파란 띠가 보여야 합니다.</li><li>한 녹화에 여러 학과를 이어서 찍어도 학과별로 나눠 읽습니다.</li><li>합격예측 탭에서는 내 등수, 칸수, 최초합·최종합 등수, 칸수별 합격률을 읽습니다. 예측변동 탭에서는 날짜별 최종컷과 지원자 수를 읽습니다.</li><li>태블릿은 화면 캡처나 화면 녹화를 한 뒤 ‘사진·녹화 고르기’를 누르세요. PC는 ‘진학사 창 보면서 바로 읽기’를 누르고 진학사 창을 고른 뒤 평소처럼 넘겨 보면 됩니다.</li></ul></details>
    ${res ? result() : ''}
    <h2>학과별 최신 자료</h2>${J.length ? `<div class="tw"><table class="up"><tr><th>학과</th><th>자료 날짜</th><th>올린 때</th><th>읽은 항목</th></tr>${J.map(x => { const e = find(x.i), old = Object.keys(x.j.d || {}).filter(k => JK[k] && x.j.d[k] !== x.d); return `<tr><td class="h"><button class="lk" data-id="${esc(x.i)}">${esc(x.o.uni)} ${esc(x.o.dep)}</button>${e ? ` <b class="c${e.cls}">${pc(e.p)}</b>` : ''}</td><td data-l="자료 날짜"><b>${esc(x.d)}</b>${ago(x.d) >= 2 ? ' <span class="tag warn">새로 올리기</span>' : ''}</td><td data-l="올린 때">${x.j.up ? esc(stamp(x.j.up)) : '처음 자료'}</td><td data-l="읽은 항목">${Object.keys(JK).filter(k => x.j[k] !== undefined && k !== 'sc' && !old.includes(k)).map(k => JK[k] + ' ' + [].concat(x.j[k]).join('/')).map(esc).join(', ')}${old.length ? `<br><span class="sub">이전 자료: ${old.map(k => `${JK[k]} ${[].concat(x.j[k]).join('/')}(${x.j.d[k]})`).map(esc).join(', ')}</span>` : ''}</td></tr>`; }).join('')}</table></div>` : '<div class="card empty">아직 올린 자료가 없습니다.</div>'}
    <h2>올린 기록</h2>${st.ups.length ? `<div class="tw"><table class="up"><tr><th>올린 때</th><th>학과</th><th>자료 날짜</th><th>결과</th></tr>${st.ups.slice(0, 60).map(u => `<tr><td data-l="올린 때">${esc(stamp(u.t))}</td><td class="h">${esc(u.n)}<br><span class="sub">${esc(u.f)}</span></td><td data-l="자료 날짜">${esc(u.at || '–')}</td><td data-l="결과">${esc(u.m)}</td></tr>`).join('')}</table></div>` : '<p class="sub">올리면 언제, 어느 학과, 며칠 자료를 넣었는지 여기에 남습니다.</p>'}<p class="sub">같은 항목은 새 숫자로 바뀌고 옛 숫자는 지워집니다. 사진과 녹화는 읽은 뒤 바로 버려서 저장 공간을 쓰지 않습니다. 지금 쓰는 기록은 ${Math.max(1, Math.round(JSON.stringify(st).length / 1024))}KB입니다.</p>`;
  }
  const stamp = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const vals = g => Object.keys(JK).filter(k => g.j[k] !== undefined && k !== 'sc').map(k => `${JK[k]} <b>${esc([].concat(g.j[k]).join('/'))}</b>`).join(' · ');
  function result() {
    return `<h2>방금 읽은 결과</h2>${res.err.map(e => `<div class="note bad">${esc(e.name)}: ${esc(e.m)}</div>`).join('')}${!res.groups.length ? `<div class="note bad">${res.frames}장을 봤지만 진학사 학과 화면을 찾지 못했습니다. 학과 이름이 있는 파란 띠와 표가 함께 보이게 찍어 주세요.</div>` : ''}
    ${res.groups.map((g, i) => `<div class="card"><b>${esc(g.id ? g.name : g.title || '학과 이름을 못 읽은 화면')}</b> <span class="sub">${g.n}장 · ${esc(g.date)} 자료</span><p>${vals(g) || '바뀐 숫자 없음'}${g.kr ? ` · 이 대학 칸수별 합격률 ${Object.keys(g.kr).length}줄` : ''}</p>${g.id ? `<p class="c안정"><b>${esc(g.msg)}</b></p>` : `<label class="sub">어느 학과인지 골라 주세요<select data-gi="${i}"><option value="">선택</option>${g.cand.map(o => `<option value="${esc(o.id)}">${esc(o.gun)}${o.gun.length === 1 ? '군' : ''} ${esc(o.uni)} ${esc(o.dep)}</option>`).join('')}</select></label>`}${g.id ? `<button class="lk" data-gx="${i}">다른 학과입니다</button>` : ''}</div>`).join('')}`;
  }
  /* 읽은 한 학과를 반영. 반영 전 값은 되돌릴 수 있게 잠시만 기억 */
  function apply(g, id) {
    const o = rows.find(x => x.id === id), e0 = find(id), p0 = e0 && e0.p; g.back = { id, j: JSON.stringify(st.jin[id] || null), o: JSON.stringify(st.opens[id] || null), kr: JSON.stringify(st.kr[o.uni] || null) };
    /* 만점 단위가 맞지 않는 점수는 잘못 읽은 것이므로 버린다 */
    for (const k of ['cut', 'sc']) if (g.j[k] && o.score && Math.abs(g.j[k] / o.score - 1) > .25) delete g.j[k];
    const { res: zone, ...v } = g.j, r = put(id, v, g.date); st.jin[id].up = Date.now(); if (g.tr) trendPut(id, g.tr); if (g.kr) { const q = st.kr[o.uni] = st.kr[o.uni] || {}; for (const k in g.kr) q[k] = g.kr[k].map((x, i) => x === null && q[k] ? q[k][i] : x); }
    /* 수시이월로만 열리는 학과면 군과 인원을 함께 넣어 추천 순위에 올린다 */
    if (o.gun === '수시이월' && g.gun) { const q = st.opens[id] = st.opens[id] || {}; q.gun = g.gun; if (g.j.seats) q.seats = g.j.seats; else if (!q.seats) q.seats = 1; }
    calc(); const e = find(id), p = e && e.p; g.id = id; g.name = o.uni + ' ' + o.dep; const n = r.set.filter(k => k !== 'sc').length;
    g.msg = (n || g.kr ? `반영했습니다. 확률 ${p0 !== undefined ? pc(p0) + ' → ' : ''}${p !== undefined ? pc(p) : '계산 안 됨'}` : '이미 더 새로운 자료가 있어 그대로 두었습니다.') + (n && r.old.length ? ` (${r.old.map(k => JK[k]).join(', ')}은 이미 더 새 자료라 유지)` : ''); 
    if (e) { const L = st.log[id] = (st.log[id] || []).filter(x => x.at !== g.date); const j = st.jin[id]; L.push({ d: g.date, at: g.date, kan: j.kan, rank: j.rank, total: j.total, last: j.last, p }); if (L.length > 12) L.shift(); }
    st.ups.unshift({ t: Date.now(), n: g.name, f: g.src, at: g.date, m: g.msg }); st.ups.length = Math.min(st.ups.length, 60);
  }
  function undo(g) { const b = g.back; if (!b) return; const S = (m, k, v) => { if (v) m[k] = v; else delete m[k]; }; S(st.jin, b.id, JSON.parse(b.j)); S(st.opens, b.id, JSON.parse(b.o)); const o = rows.find(x => x.id === b.id); S(st.kr, o.uni, JSON.parse(b.kr)); st.ups.shift(); delete g.id; delete g.back; }
  function take(r, src) {
    res = r; for (const g of r.groups) { g.src = src; g.date = g.at || md(g.t || Date.now()); const m = JSOcr.match(rows, g); const a = m.list.map(x => x.o), un = g.title ? a[0] && a[0].uni : ''; g.cand = a.concat(rows.filter(o => un && o.uni === un && !a.includes(o)), Object.keys(st.fav).concat(Object.keys(st.jin)).map(i => rows.find(o => o.id === i)).filter(o => o && !a.includes(o))).slice(0, 120); if (m.sure) apply(g, a[0].id); } busy = null; save(); draw(); const n = r.groups.filter(g => g.id).length; toast(n ? `${n}개 학과를 반영했습니다.` : r.groups.length ? '학과를 골라 주세요.' : '읽은 학과가 없습니다.');
  }
  let ctl = null;
  const prog = (m, p, s) => { busy = { m, p, s }; const a = $('#bm'), b = $('#bp'), c = $('#bt'); if (a && b) { a.textContent = m; b.style.width = Math.max(3, p) + '%'; } if (c) c.textContent = s || ''; };
  const left = (t0, q) => { const el = (Date.now() - t0) / 1000; if (q < .03 || el < 8) return '남은 시간을 재는 중입니다.'; const r = el * (1 - q) / q; return r < 50 ? '1분 안에 끝납니다.' : `약 ${Math.round(r / 60 + .3)}분 남았습니다.`; };
  /* 읽는 동안 화면이 저절로 꺼지지 않게 */
  const awake = async () => { try { return await navigator.wakeLock.request('screen'); } catch (e) { return null; } };
  async function feed(files) {
    files = [...files].filter(f => /^(image|video)\//.test(f.type) || /\.(jpe?g|png|webp|heic|mp4|mov|webm|mkv)$/i.test(f.name)); if (!files.length) return toast('사진이나 동영상 파일이 아닙니다.'); if (!rows) return toast('먼저 내 자료를 열어 주세요.'); if (busy) return toast('앞의 파일을 읽는 중입니다.');
    st.tab = 'up'; res = null; busy = { m: '글자 인식 준비 중…', p: 2 }; draw(); scrollTo(0, 0);
    const me = ctl = { stop: false }, t0 = Date.now(); let wl = await awake(); const again = async () => { if (!document.hidden && ctl === me) wl = await awake(); }; document.addEventListener('visibilitychange', again); draw();
    try { const r = await JSOcr.readAll(files, (i, n, p, k) => { const q = ((i - 1) + (p || 0)) / n; prog(me.stop ? '읽던 장면만 마치고 정리합니다…' : `${n > 1 ? `${n}개 중 ${i}번째 파일 ` : ''}읽는 중 ${Math.round(q * 100)}% · 장면 ${k}장`, q * 100, me.stop ? '' : left(t0, q)); }, me); ctl = null; take(r, files.length > 1 ? `${files[0].name} 외 ${files.length - 1}개` : files[0].name || '붙여넣은 그림'); } catch (e) { ctl = null; busy = null; draw(); toast(e.message); }
    document.removeEventListener('visibilitychange', again); if (wl) wl.release().catch(() => {});
  }
  async function goLive() {
    try { liveS = await JSOcr.live((n, q, f) => prog(`화면 ${n}장 읽음${q ? `, ${q}장 대기` : ''}${f && f.title ? ' · ' + f.title : ''}`, 50)); } catch (e) { liveS = null; return toast('화면 공유를 시작하지 않았습니다.'); }
    res = null; busy = { m: '진학사 창에서 학과를 열고 천천히 내려 주세요.', p: 50 }; draw(); const r = await liveS.done; liveS = null; take(r, '화면 공유');
  }
  /* 입학처 이월 인원표 */
  const carryUp = () => { const us = [...new Set(rows.map(o => o.uni))].sort(); return `<div class="card"><h3 style="margin-top:0">이월 인원표 사진으로 넣기</h3><p class="sub">입학처의 ‘정시 최종 모집인원’ 표를 캡처해 올리면 그 대학 학과별 인원을 읽습니다. 진학사 학과 화면은 ‘진학사 올리기’에서 올리세요.</p><div class="f"><label>대학<select id="cu"><option value="">선택</option>${us.map(u => `<option ${st.cu === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label><label>표에서 읽을 군<select id="cg"><option value="">표에 적힌 대로</option>${['가', '나', '다'].map(g => `<option ${st.cg === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>${busy ? `<b id="bm">${esc(busy.m)}</b><div class="pg"><i id="bp" style="width:${busy.p}%"></i></div>` : UPBTN('cpick', '인원표 사진 고르기')}${cres ? (cres.length ? `<div class="tw"><table><tr><th>넣기</th><th>학과</th><th>군</th><th class="n">지금</th><th class="n">읽은 인원</th></tr>${cres.map((c, i) => { const o = rows.find(x => x.id === c.id); return `<tr><td><input type="checkbox" data-cc="${i}" ${c.on ? 'checked' : ''} aria-label="넣기"></td><td>${esc(o.dep)}</td><td>${esc(c.gun || o.gun)}</td><td class="n">${o.seats || '–'}</td><td class="n"><input type="number" min="0" data-cn="${i}" value="${c.n}" aria-label="인원" style="width:76px"></td></tr>`; }).join('')}</table></div><div class="acts">${UPBTN('cput', '표시한 학과 인원 넣기')}${UPBTN('cno', '취소', 1)}</div>` : '<div class="note bad">표에서 이 대학 학과 이름을 찾지 못했습니다. 학과 이름과 인원이 한 줄에 보이게 찍어 주세요.</div>') : ''}</div>`; };
  async function feedSeats(files) {
    if (!st.cu) return toast('대학을 먼저 골라 주세요.'); if (busy) return; busy = { m: '표를 읽는 중…', p: 20 }; cres = null; draw();
    try { const L = JSOcr.seatTable(await JSOcr.readTable([...files], (i, n) => prog('표를 읽는 중…', 20 + i / n * 70)), rows.filter(o => o.uni === st.cu)); cres = L.map(x => { const o = rows.find(y => y.id === x.id), carry = o.gun === '수시이월'; return { ...x, gun: carry ? st.cg || x.gun || '' : '', on: x.n > 0 && (!carry || !!(st.cg || x.gun)) && x.n !== o.seats && (!o.seats || x.n >= o.seats) }; }); } catch (e) { toast(e.message); } busy = null; draw();
  }
  function carry() {
    const q = (st.cq || '').trim(), all = rows.filter(o => o.gun === '수시이월'), L = q ? all.filter(E.query(q, rows)) : all.filter(o => st.opens[o.id]);
    return `<h2>수시이월로만 열리는 학과</h2><p class="sub">원래 정시 모집이 없다가 수시 미등록이 생기면 열리는 ${all.length}개 학과입니다. 모의지원에 늦게 나타나 보는 사람이 적습니다. 입학처의 <b>최종 모집인원 공지</b>에서 열린 학과를 찾아 군과 인원을 넣으면 추천 순위에 들어갑니다.</p>
    ${carryUp()}<label class="sub">대학·학과 검색<input type="search" id="cq" value="${esc(q)}" placeholder="충남대 & 전기"></label><p class="sub">${esc(QH)}</p>
    <div class="list">${L.slice(0, 40).map(o => { const p = st.opens[o.id] || {}; return `<div class="row ed"><span><span class="nm">${esc(o.uni)} ${esc(o.dep)}</span><span class="meta" style="display:block">나 ${f1(o.mine)}% / 예상컷 ${f1(o.nMid)}%</span></span><select aria-label="모집군" data-open="${esc(o.id)}" data-k="gun"><option value="">닫힘</option>${['가', '나', '다'].map(g => `<option ${p.gun === g ? 'selected' : ''}>${g}</option>`).join('')}</select><input type="number" min="1" aria-label="모집인원" placeholder="인원" data-open="${esc(o.id)}" data-k="seats" value="${esc(p.seats || '')}"></div>`; }).join('') || '<div class="empty">대학 이름을 검색하세요.</div>'}</div>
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

  const chkSum = () => { const a = Object.values(st.chk || {}), n = k => a.filter(x => x[0] === k).length; return a.length ? `이 성적으로 갈 만한 대학의 식 ${a.length}개를 하나씩 대조했습니다. 2027 모집요강과 일치 ${n(2)}개, 기사나 작년 요강으로만 확인 ${n(1)}개, 확인 못 함 ${n(0)}개입니다. 학과를 누르면 어느 쪽인지 나옵니다. 확인하지 못했는데 유리하게 나오는 식은 확률을 조금 깎았고, 계산이 크게 어긋나는 식은 유리한 대학과 3장 조합에서 뺐습니다.` : '이 성적의 대조 자료가 없어 분석기 값을 그대로 씁니다.'; };
  function why() {
    const b = ev && ev.bt;
    return `<h2>확률은 이렇게 만들었습니다</h2><div class="card"><p><b>① 분석기 확률 35%.</b> 고속성장분석기의 적정·예상·소신 점수 사이에서 내 점수가 어디인지로 계산합니다.</p><p><b>② 5개년 실측 65%.</b> 최근 5년 합격선이 예측에서 얼마나 빗나갔는지를 모집인원별로 재서, 그 오차를 감안해도 내가 안쪽일 비율을 구합니다.</p><p><b>③ 진학사.</b> 올린 학과만 칸수, 등수, 최종컷까지의 거리, 그 대학의 실제 칸수별 합격률, 충원율로 따로 확률을 내어 섞습니다. 진학사 쪽이 더 낮으면 진학사를 더 믿습니다.</p><p><b>④ 진학사 컷 보정.</b> 최종컷을 3곳 이상 넣으면 분석기 예상컷과의 평균 차이를 재서 <b>모든 학과</b>의 합격선을 올려 잡습니다. 표본이 적어 일부만 반영하고, 확률을 올려 주지는 않습니다. ${ev && ev.cs.n ? `지금 ${ev.cs.n}곳 입력, ${ev.cs.g ? '보정 적용 중' : ev.cs.n < 3 ? '3곳부터 적용' : '올릴 차이 없음'}.` : '아직 입력한 곳이 없습니다.'}</p></div>
    ${b ? `<div class="card"><p><b>⑤ 스나이핑 추천과 근거 약함.</b> 도전 학과 중 과거 합격선 안에 2번 이상(자료 3년 이상) 들었고, ②의 확률이 25% 이상이며, 환산식을 확인한 곳만 추천합니다. 나머지는 ‘근거 약함’으로 접어 두고 3장 조합에도 쓰지 않습니다.</p></div><h3>검증: 2026학년도 결과를 가리고 맞혀 보기</h3><div class="tw"><table><tr><th>예측 확률</th>${b.bins.map(x => `<td class="n">${pc(x.p)}</td>`).join('')}</tr><tr><th>실제 비율</th>${b.bins.map(x => `<td class="n">${pc(x.a)}</td>`).join('')}</tr></table></div><p class="sub">50% 아래에서는 예측이 실제보다 후했습니다. 그래서 추천에 쓰는 확률은 그 구간을 실제 비율만큼 낮췄습니다. 이 검증은 ②에 대한 것이고, ①과 ③, 섞는 비중은 과거 자료가 없어 검증하지 못했습니다.</p>` : ''}
    <h2>영상에서 나온 전략, 반영한 것과 뺀 것</h2><div class="tw"><table><tr><th>주장</th><th>판단</th><th>이유</th></tr>${YT().map(y => `<tr><td>${y[0]}</td><td><b>${y[1]}</b></td><td>${y[2]}</td></tr>`).join('')}</table></div>
    <h2>꼭 알아둘 한계</h2><div class="card"><p>· 진학사 아이디와 비밀번호는 받지 않습니다. 진학사가 자동 접속을 막고 있고(403), 계정이 잠기면 접수 기간에 더 큰 손해입니다. 대신 화면 글자를 복사해 붙여넣으면 됩니다.</p><p>· 사진·녹화에서 숫자를 읽는 기능은 실제 진학사 태블릿 캡처 22장으로 맞춰 보았습니다. 다른 기기나 PC 화면에서는 일부를 못 읽을 수 있고, 못 읽은 항목은 비워 둡니다.</p><p>· 환산식 대조: ${chkSum()}</p><p>· 면접·실기·내신 반영, 지원 자격은 최종적으로 각 대학 요강을 따르세요. 접수 마감 시각은 대학마다 다릅니다.</p></div>`;
  }
  const YT = () => [['작년에 급등한 학과는 올해 내려간다', '이미 반영', '5개년 자료에서 사실입니다(크게 오른 학과의 54~68%가 이듬해 하락). 다만 분석기 예측값에 이미 들어 있어 또 더하면 이중 계산입니다.'], ['소수모집은 변동이 크다', '반영', '1~2명 모집의 흔들림이 20명 이상의 두 배가 넘어, 인원별로 다른 오차를 씁니다.'], ['같은 칸이라도 칸 안 순위가 다르다', '반영', '칸 안에서의 내 순위로 칸수를 소수점까지 나눕니다.'], ['칸수보다 필요 충원율을 보라', '반영', '내 등수를 실제 지원자 기준으로 늘린 뒤, 필요한 충원율을 3개년 충원율과 비교합니다.'], ['한계경쟁률로 마감 직전 판단', '반영', '마지막 발표 뒤 지원자가 두 배로 늘어도 한계 안인지 판정합니다.'], ['가·나·다를 안정·적정·상향으로', '반영', '3장 조합이 안정 한 장을 강제합니다.'], ['3칸·4칸도 몇 %는 붙는다', '낮춰서 반영', '영상마다 수치가 다르고(3칸 19~30%, 4칸 35~60%) 출처를 확인할 수 없어 낮은 쪽을 썼습니다.'], ['수시이월이 많으면 컷이 내려간다', '약하게 반영', '인원이 늘면 지원자도 몰립니다. 등수 계산에만 그대로 반영합니다.'], ['군별로 변동성이 다르다', '미반영', '5개년 자료에서 가·나·다군 차이가 거의 없었습니다.'], ['진학사는 12/31 이후 것만 의미가 있다', '반영', '그 전 자료가 유리하다고 하면 비중을 30~60% 줄입니다. 불리하다는 자료는 그대로 믿습니다. 줄이는 정도는 과거 자료로 검증하지 못한 어림값입니다.'], ['모의지원자가 적은 학과는 믿지 마라', '반영', '모집인원의 2배나 15명보다 적으면 진학사 비중을 줄입니다.'], ['합격선은 접수가 다가올수록 오른다', '반영', `${(r => r.n ? `올려 주신 자료 중 추세가 있는 ${r.n}곳에서 ${r.up}곳이 올랐습니다. ` : '')(rise())}최근 사흘 사이 오르는 학과는 내 자리를 조금 낮춰 봅니다.`], ['수시이월은 대부분 한두 명이라 영향이 작다', '이미 반영', '인원이 한두 명 늘어도 합격선은 거의 움직이지 않게 계산합니다.'], ['전년도 입결을 무시하지 마라, 표본 분석은 권하지 않는다', '이미 반영', '과거 5개년 실측이 65%이고, 다른 지원자의 표본은 쓰지 않습니다.'], ['마지막 발표 뒤 절반이 지원한다, 유별나게 낮은 경쟁률은 폭발한다', '반영', '실시간 경쟁률을 두 배로 늘려 판정하고, 예년의 35% 아래면 좋게 보지 않습니다.'], ['가군과 나군은 충원율이 다르다', '이미 반영', '합격선과 충원율을 학과와 군별로 따로 씁니다.'], ['위 대학이 펑크 나면 아래 대학도 연쇄로 펑크 난다', '미반영', '일어난 뒤에야 알 수 있어 미리 계산할 수 없습니다.'], ['심리·사회복지·물리·보건 계열은 추합이 안 돌아 상향하면 안 된다', '미반영', '5개년 합격선이 예상보다 낮게 내려간 비율이 다른 학과와 비슷하거나 물리는 오히려 조금 많았습니다. 충원율 자체는 분석기에 없어 진학사의 학과별 3개년 충원율로 봅니다.'], ['철도·항공·해양은 기대하기 어렵다', '대학별로 반영', '합격선이 예상보다 크게 높게 나온 비율이 29% 안팎으로 전체(9%)의 세 배였습니다. 다만 부경대·부산대는 그렇지 않고 목포해양대·군산대처럼 대학에 따라 갈렸습니다. 그래서 계열이 아니라 3년 내내 예상보다 높았던 대학만 합격선을 올려 잡습니다. 한국해양대는 올해 예상치에 이미 들어 있어 더 깎지 않습니다.'], ['초등·사범은 추합이 늘고 있다', '미반영', '2024학년도까지는 합격선이 크게 내려갔지만 2026학년도에는 거의 멈췄습니다.'], ['윗대학이나 다른 군에 같은 학과가 있으면 추합이 많이 돈다', '미반영', '방향은 맞지만 합격선이 낮게 내려간 비율이 1~2%p 많은 정도라 학과를 고를 근거로는 약합니다.'], ['차상위 학과와 신설학과는 추합이 많이 돈다', '미반영', '합격선에서는 차이가 없었습니다. 새로 생긴 학과 796곳 중 이듬해 합격선이 내려간 곳은 48%로 반반입니다.'], ['모집인원이 큰 곳이 유리하다', '이미 반영', '큰 학과가 더 잘 뚫리지는 않습니다. 대신 1~3명 모집은 크게 튀는 일이 훨씬 많아 그만큼 확률을 조심스럽게 잡습니다.'], ['3개년 충원율로는 올해를 맞힐 수 없다', '일부 반영', '작년에 낮게 뚫린 학과가 올해 또 뚫린 비율은 8.7%로 평균과 같습니다. 그래서 충원율은 참고로만 쓰고 오차를 넓게 둡니다.'], ['추합을 노리는 카드를 한 장은 넣어라', '반영', '균형과 공격은 안정 한 장과 도전 한 장을 함께 챙깁니다.'], ['세 군은 세트로 움직인다, 군마다 6~9곳을 후보로', '반영', '즐겨찾기로 세 군의 모든 조합을 한꺼번에 견줍니다.'], ['경쟁률은 순간 수치가 아니라 흐름으로 보라', '반영', '넣을 때마다 시각과 함께 쌓아 그래프로 보여 줍니다. 지원자의 수준까지는 알 수 없습니다.'], ['내 등수 둘레가 얼마나 촘촘한지 보라', '표시만', '진학사 자료가 있으면 1점에 몇 등이 바뀌는지 보여 줍니다. 확률에는 등수로 이미 들어 있습니다.'], ['정시에서는 관심 분야를 버려라', '미반영', '점수만으로 뽑는 것은 맞습니다. 하지만 비슷한 합격선이면 다니고 싶은 전공을 고르는 편이 낫습니다. 선택의 문제라 계산에 넣지 않습니다.'], ['핵펑크 학과를 미리 찍을 수 있다', '미반영', '사전에 가려낼 근거를 자료에서 찾지 못했습니다.']];

  const num = (k, l, v, x) => `<label>${l}<input type="number" step="any" inputmode="decimal" data-j="${k}" value="${esc(v === undefined || v === null ? '' : v)}" ${x || ''}></label>`;
  const parts = s => { const N = { 표: '표준점수', 백: '백분위', 변: '변환표준점수' }, a = String(s).split('+').map(x => N[x.trim()] || x.trim()); return a.length === 2 ? `국수 ${a[0]}, 탐구 ${a[1]}` : a.join(' '); };
  const CHK = ['공식 자료를 못 찾아 분석기 값을 그대로 썼습니다', '기사나 작년 요강과 일치', '2027 모집요강과 일치', '진학사 환산점수와 일치'];
  /* ── 두 자료에서 내 위치 ── */
  const n2 = x => String(Math.round(x * 100) / 100), dif = (d, u) => Math.abs(d) < .005 ? '같음' : d > 0 ? `<span class="c안정">${n2(d)}${u} 넘음</span>` : `<span class="c도전">${n2(-d)}${u} 모자람</span>`;
  const anaLv = o => o.score >= o.sHi ? ['적정점수 이상', 2] : o.score >= o.sMid ? ['예상점수 이상', 1] : o.score >= o.sLo ? ['소신점수 이상', 0] : ['소신점수 미만', -1];
  function jinLv(e, j) { const sc = +j.sc || e.o.score; if (j.rank && j.first && +j.rank <= +j.first) return ['최초합격권', 2]; if (j.rank && j.last) return +j.rank <= +j.last ? [j.first ? '추가합격권' : '합격권', 1] : ['합격권 밖', -1]; if (j.cut) return sc >= +j.cut ? ['최종컷 안', 1] : ['최종컷 밖', -1]; if (j.kan) return +j.kan >= 5 ? [`${j.kan}칸`, 1] : [`${j.kan}칸`, -1]; return null; }
  function agree(e, j) { const a = anaLv(e.o), b = jinLv(e, j), t = `고속성장분석기: 상위 ${f1(e.o.mine)}%, <b>${a[0]}</b><br>진학사: ${b ? `${+j.rank > 0 ? `${j.rank}등, ` : ''}<b>${b[0]}</b>` : '<b>자료 없음</b>'}`; return `<p>${t}</p>` + (!b ? '<p class="sub">진학사 숫자가 없어 분석기와 과거 합격선만으로 낸 확률입니다.</p>' : a[1] > 0 === b[1] > 0 ? '<p class="sub">두 자료가 같은 쪽을 가리킵니다.</p>' : '<p class="sub">두 자료가 엇갈립니다. 확률은 더 낮게 본 쪽에 무게를 두어 계산합니다.</p>'); }
  function anaPos(e) {
    const o = e.o, r = (n, s, p) => `<tr><th>${n}</th><td class="n">${n2(s)}</td><td class="n">${dif(o.score - s, '점')}</td><td class="n">${f1(p)}%</td></tr>`;
    return `<h3 class="t0">고속성장분석기에서 내 위치</h3><p class="big">전국 상위 <b>${f1(o.mine)}%</b></p><p class="sub">예상 합격선은 상위 ${f1(o.nMid)}%로, ${gap(o)}. 내 환산점수 ${o.score}점, ${anaLv(o)[0]}입니다.</p>${strip(e)}
    <div class="tw"><table><tr><th>기준</th><th class="n">점수</th><th class="n">내 점수는</th><th class="n">상위</th></tr>${r('적정', o.sHi, o.nHi)}${r('예상', o.sMid, o.nMid)}${r('소신', o.sLo, o.nLo)}</table></div><p>${e.hn ? `자료 있는 ${e.hn}년 중 <b>${e.wins}번</b>은 지금 위치로 합격선 안쪽이었습니다.` : '과거 합격선이 없는 신설·개편 학과라 오차를 더 크게 잡았습니다.'}</p><p class="sub">분석기에는 지원자 등수가 없어 전국 위치로 보여 드립니다. 분석기 ${pc(e.pa)} · 과거 합격선 기준 ${pc(e.pe)}</p>`;
  }
  /* 진학사 등수 그림: 왼쪽이 1등 */
  function rankBar(j) {
    const me = +j.rank, f = +j.first || 0, l = +j.last || 0; if (!(me > 0) || !(f || l)) return ''; const hi = Math.max(me * 1.12, (l || f) * 1.3, Math.min(+j.total || 0, (l || f) * 2.2)), x = v => Math.min(97, 3 + 94 * (v - 1) / (hi - 1 || 1)), ed = v => v < 9 ? ' l' : v > 91 ? ' r' : '', m = x(me), a = f ? x(f) : 0, b = l ? x(l) : a;
    return `<span class="sp" role="img" aria-label="${esc(`내 등수 ${me}등${f ? `, 최초합격 ${f}등까지` : ''}${l ? `, 최종합격 ${l}등까지` : ''}`)}"><i class="z2" style="left:0;border-radius:5px"></i>${l ? `<i class="z y" style="width:${b}%"></i>` : ''}${f ? `<i class="z" style="width:${a}%"></i>` : ''}${f && (!l || b - a > 20) ? `<b class="cl${ed(a)}" style="left:${a}%">최초합 ${f}등</b>` : ''}${l ? `<i class="cut" style="left:${b}%"></i><b class="cl${ed(b)}" style="left:${b}%">최종합 ${l}등</b>` : ''}<i class="me" style="left:${m}%"></i><b class="ml${ed(m)}" style="left:${m}%">나 ${me}등</b></span>`;
  }
  function jinPos(e, j) {
    const J = e.J, h = '<h3 class="t0">진학사에서 내 위치</h3>', has = ['rank', 'kan', 'cut', 'first', 'last'].some(k => +j[k] > 0);
    if (!has) return `${h}<p>아직 이 학과의 진학사 자료가 없습니다.</p><p class="sub">진학사에서 이 학과의 합격예측 화면을 찍어 올리면 내 등수, 칸수, 최종컷이 여기에 나옵니다.</p><div class="acts"><button class="btn" data-tab="up">진학사 화면 올리기</button></div>`;
    const sc = +j.sc || e.o.score, t = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`, d = (a, b) => b - a >= 0 ? `<span class="c안정">${b - a}등 여유</span>` : `<span class="c도전">${a - b}등 밀림</span>`, R = [];
    if (+j.rank > 0) { if (+j.first > 0) R.push(t('최초합격', `${j.first}등까지 · ${d(+j.rank, +j.first)}`)); if (+j.last > 0) R.push(t('최종합격(추합 포함)', `${j.last}등까지 · ${d(+j.rank, +j.last)}`)); }
    if (+j.kan > 0) R.push(t('칸수', `<span class="kn" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<i class="${k <= +j.kan ? 'on' : ''}"></i>`).join('')}</span> <b>${j.kan}칸</b>${+j.kanIdx > 0 && +j.kanN > 0 ? ` · 같은 칸 ${j.kanN}명 중 ${j.kanIdx}등` : ''}`));
    if (+j.cut > 0) R.push(t('최종컷', `${j.cut}점 · 내 점수 ${n2(sc)}점, ${dif(sc - j.cut, '점')}`));
    const v = jinLv(e, j), miss = [!(+j.rank > 0) && '내 등수', !(+j.last > 0) && '최종합격 등수'].filter(Boolean);
    return `${h}<p class="big">${+j.rank > 0 ? `<b>${j.rank}등</b>${+j.total > 0 ? ` / 지원자 ${j.total}명` : ''}` : `<b>${+j.kan > 0 ? j.kan + '칸' : v[0]}</b>`}</p><p class="sub">${newest(e.id) ? esc(newest(e.id)) + ' 자료 · ' : ''}${v ? v[0] : ''}${J && J.p ? ` · 진학사만 보면 ${pc(J.p)}` : ''}</p>${rankBar(j)}<div class="tw"><table>${R.join('')}</table></div>${miss.length ? `<p class="sub">${miss.join(', ')}는 올린 화면에 없었습니다.</p>` : ''}<p class="sub">등수는 진학사 모의지원자 안에서의 순서입니다.</p>`;
  }
  let cur = null;
  function open(id, keep) {
    const e = find(id); if (!e) return toast('이 성적으로는 지원 계산이 안 되는 학과입니다.'); cur = id; const o = e.o, j = st.jin[id] || {}, J = e.J, lg = st.log[id] || [], sc = dlg.scrollTop, wasOpen = keep && $('#jd') && $('#jd').open;
    const tri = (k, l) => `<label>${l}<span class="trio">${[0, 1, 2].map(i => `<input type="number" step="any" inputmode="decimal" aria-label="${l} ${i + 1}" data-j="${k}" data-i="${i}" value="${esc(j[k] && j[k][i] !== undefined && j[k][i] !== null ? j[k][i] : '')}">`).join('')}</span></label>`;
    const el = o.eng.slice(0, 3).map(x => f1(x)).join(' / ');
    dlg.innerHTML = `<div class="top"><div><b>${esc(o.uni)} ${esc(o.dep)}</b><br><span style="font-size:13px;opacity:.85">${e.gun}군 · ${e.seats}명 · ${esc(o.sido)} ${esc(o.city)}</span></div><button data-act="fav" aria-pressed="${!!st.fav[id]}" aria-label="즐겨찾기">${st.fav[id] ? '★' : '☆'}</button><button data-act="close">닫기</button></div><div class="in">
    <div class="card"><span class="pr c${e.cls}" style="text-align:left"><b style="font-size:30px">${pc(e.p)}</b> <span style="display:inline;font-size:15px">${e.cls}</span></span><p>나와 같은 조건이면 <b>${ten(e.p)}</b> 붙는 정도입니다.</p>${agree(e, j)}</div>
    <div class="duo"><div class="card">${anaPos(e)}</div><div class="card">${jinPos(e, j)}</div></div>
    ${e.diff ? `<div class="note bad">진학사가 보여 준 환산점수 ${esc(j.sc)}점과 분석기 점수 ${o.score}점이 다릅니다. 이 학과는 진학사 쪽 숫자를 더 믿으세요.</div>` : ''}
    ${e.cau.map(c => `<div class="note">${esc(c)}</div>`).join('')}
    <div class="card"><div class="tw"><table><tr><th>내 환산점수</th><td><b>${o.score}</b></td></tr><tr><th>환산식</th><td>${e.high ? '<span class="tag b안정">유리(높음)</span> ' : ''}${CHK[e.chk]}${e.note ? `<br><span class="sub">${esc(e.note)}</span>` : ''}</td></tr><tr><th>과거 합격선<br><span class="sub">학년도 기준</span></th><td>${o.h.map((x, i) => x === null ? '' : `${YR - i} ${f1(x)}%`).filter(Boolean).join(' · ') || '없음'}</td></tr><tr><th>반영</th><td>${esc(parts(o.parts))}${o.ratio.some(Boolean) ? ` · 국 ${pc(o.ratio[0] || 0)} 수 ${pc(o.ratio[1] || 0)} 탐 ${pc(o.ratio[2] || 0)} (영어 제외 기준)` : o.combo ? ' · ' + esc(o.combo) : ''}</td></tr><tr><th>영어 1/2/3등급 (식 안의 값)</th><td>${el}</td></tr></table></div></div>
    ${liveCard(e, J)}
    <details class="card" id="jd" ${wasOpen || Object.keys(j).length ? 'open' : ''}><summary><b>진학사 숫자</b> <span class="sub">${newest(id) ? '최신 ' + esc(newest(id)) : '직접 넣기'}</span></summary>${j.tr && j.tr.length > 1 ? cutTrend(j.tr) : ''}<p class="sub">사진·녹화는 ‘진학사 올리기’에서 올리면 자동으로 채워집니다. 여기서는 직접 고치거나 화면 글자를 붙여넣을 수 있습니다.</p><textarea id="paste" aria-label="진학사 화면 글자 붙여넣기" placeholder="여기에 붙여넣기"></textarea><div class="acts"><button class="btn g" data-act="parse">글자에서 채우기</button></div>
    <div class="f">${num('kan', '칸수', j.kan, 'min="1" max="9"')}${num('kanIdx', '같은 칸 안 내 순위', j.kanIdx)}${num('kanN', '같은 칸 인원', j.kanN)}${num('seats', '최종 모집인원(이월 포함)', j.seats)}${num('total', '모의지원자 수', j.total)}${num('rank', '내 등수', j.rank)}${num('first', '최초합격 예상 등수', j.first)}${num('last', '최종합격 예상 등수', j.last)}${num('cut', '최종컷(점수)', j.cut)}${num('live', '실시간 경쟁률', j.live)}${tri('fill', '3개년 충원율(%)')}${tri('comp', '3개년 경쟁률')}</div>
    <div class="acts"><button class="btn" data-act="log">오늘 기록으로 저장</button><button class="btn g" data-act="jclear">입력 지우기</button></div>
    ${J && J.p ? `<div class="tw"><table>${J.kr ? `<tr><th>이 대학 ${esc(j.kan)}칸 실제 합격률</th><td>최근 3개년 평균 ${pc(J.kr)}</td></tr>` : ''}${J.kan ? `<tr><th>세분 칸수</th><td>${J.kan.toFixed(2)}칸 → ${pc(J.pKan)}</td></tr>` : ''}${J.real ? `<tr><th>실제 지원자 기준 내 등수</th><td>약 ${Math.round(J.real)}등 (표본 보정 ×${J.k.toFixed(2)})</td></tr><tr><th>필요 충원율</th><td>${Math.round(J.needFill)}%${J.fillAvg !== undefined ? ` · 3개년 평균 ${Math.round(J.fillAvg)}% → ${pc(J.pFill)}` : ''}</td></tr>` : ''}${J.burst ? '<tr><th>실시간 경쟁률</th><td><b>예년의 3분의 1 수준으로 낮음</b>: 막판에 몰릴 수 있습니다</td></tr>' : ''}${J.why && J.why.length ? `<tr><th>진학사 믿는 정도</th><td>${J.tw < 1 ? `비중을 ${Math.round(J.tw * 100)}%로 줄임` : '그대로'} (${J.why.join(', ')})</td></tr>` : ''}${J.pCut ? `<tr><th>진학사 최종컷까지</th><td>${j.sc || o.score ? ((j.sc || o.score) - j.cut >= 0 ? '+' : '') + ((j.sc || o.score) - j.cut).toFixed(2) + '점' : ''} → ${pc(J.pCut)}</td></tr>` : ''}${J.mult ? `<tr><th>최종합격 등수 ÷ 내 등수</th><td>${J.mult.toFixed(2)} (1 이상이면 안쪽)</td></tr>` : ''}${(d => +j.rank > 0 && +j.last > 0 && +j.cut > 0 && Math.abs(j.last - j.rank) >= 3 && Math.abs(d) >= .05 ? `<tr><th>컷 둘레가 촘촘한 정도</th><td>내 점수와 최종컷 사이 ${Math.abs(d).toFixed(2)}점에 약 ${Math.abs(j.last - j.rank)}명. ${(r => r >= 1 ? `1점에 약 ${Math.round(r)}등` : `10점에 약 ${Math.max(1, Math.round(r * 10))}등`)(Math.abs((j.last - j.rank) / d))}이 바뀝니다</td></tr>` : '')((+j.sc || o.score) - j.cut)}${J.limit ? `<tr><th>한계경쟁률</th><td>${J.limit.toFixed(1)} : 1${J.compAvg ? ` · 3개년 평균 ${J.compAvg.toFixed(1)}` : ''}${J.liveOk !== undefined ? ` · <b>${J.burst && J.liveOk === 1 && +j.live * 2 <= J.limit ? '너무 낮아 유리로 보지 않음: 주의' : ['이미 넘음: 위험', '막판에 두 배로 늘면 넘음: 주의', '두 배로 늘어도 여유: 유리'][J.liveOk]}</b>` : ''}</td></tr>` : ''}</table></div>` : ''}</details>
    ${lg.length ? `<div class="card"><b>날짜별 기록</b><div class="tw"><table><tr><th>일시</th><th class="n">칸</th><th class="n">내 등수</th><th class="n">지원자</th><th class="n">상위</th><th class="n">최종합 등수</th><th class="n">확률</th></tr>${lg.map(x => `<tr><td>${esc(x.d)}</td><td class="n">${x.kan || '–'}</td><td class="n">${x.rank || '–'}</td><td class="n">${x.total || '–'}</td><td class="n">${x.rank && x.total ? (x.rank / x.total * 100).toFixed(0) + '%' : '–'}</td><td class="n">${x.last || '–'}</td><td class="n">${pc(x.p)}</td></tr>`).join('')}</table></div>${trend(lg)}</div>` : ''}
    <div class="acts">${st.hideU[o.uni] ? '' : st.hide[e.id] ? `<button class="btn g" data-show="${esc(e.id)}">이 학과 다시 넣기</button>` : '<button class="btn g" data-act="hide">이 학과 빼기</button>'}${st.hideU[o.uni] ? `<button class="btn g" data-showu="${esc(o.uni)}">${esc(o.uni)} 전체 다시 넣기</button>` : `<button class="btn g" data-hideu="${esc(o.uni)}">${esc(o.uni)} 전체 빼기</button>`}</div></div>`;
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = keep ? sc : 0;
  }
  /* 실시간 경쟁률: 넣을 때마다 시각과 함께 쌓아 흐름을 그린다 */
  function liveLog(id, v) { const L = st.lv[id] = st.lv[id] || [], n = L[L.length - 1], t = Date.now(); if (!(v > 0)) return; if (n && (n[1] === v || t - n[0] < 6e5)) { n[1] = v; return; } /* 10분 안에 다시 넣으면 고쳐 쓴 것으로 본다 */ L.push([t, v]); if (L.length > 60) L.shift(); }
  function liveCard(e, J) {
    const L = st.lv[e.id] || [], uni = e.o.uni, av = J && J.compAvg, lim = J && J.limit, W = 300, H = 90; let g = '', say = L.length ? '한 번 더 넣으면 흐름이 그려집니다.' : '경쟁률이 발표될 때마다 아래 ‘실시간 경쟁률’ 칸에 넣으면 여기에 쌓입니다.';
    if (L.length > 1) {
      const a = L[0][0], b = L[L.length - 1][0], mx = Math.max(...L.map(x => x[1]), lim && lim < L[L.length - 1][1] * 3 ? lim : 0) * 1.1, x = t => (8 + (W - 16) * (t - a) / (b - a || 1)).toFixed(1), y = v => (H - 6 - (H - 12) * v / mx).toFixed(1);
      g = `<svg class="lv" viewBox="0 0 ${W} ${H}" role="img" aria-label="경쟁률 ${L.map(q => stamp(q[0]) + ' ' + q[1]).join(', ')}">${lim && lim <= mx ? `<line x1="0" x2="${W}" y1="${y(lim)}" y2="${y(lim)}" class="lm"/><text x="${W - 4}" y="${Math.max(11, y(lim) - 4)}" text-anchor="end">한계 ${f1(lim)}</text>` : ''}<polyline points="${L.map(q => x(q[0]) + ',' + y(q[1])).join(' ')}"/>${L.map(q => `<circle cx="${x(q[0])}" cy="${y(q[1])}" r="3.5"/>`).join('')}</svg>`;
      const r = (p, q) => (q[1] - p[1]) / Math.max(.05, (q[0] - p[0]) / 36e5), k = L.length, n = r(L[k - 2], L[k - 1]), o = k > 2 ? r(L[0], L[k - 2]) : null;
      say = `${stamp(a)} ${L[0][1]} → ${stamp(b)} <b>${L[k - 1][1]} : 1</b>. ${o === null ? '' : n > o * 1.5 && n > 0 ? '<b class="c도전">늘어나는 속도가 빨라지고 있습니다.</b>' : n < o * .6 ? '늘어나는 속도가 느려지고 있습니다.' : '비슷한 속도로 늘고 있습니다.'}`;
    }
    return `<div class="card"><h3 class="t0">경쟁률 흐름</h3>${g}<p>${say}${L.length && av ? ` 지금은 예년 최종 평균 ${f1(av)}의 ${Math.round(L[L.length - 1][1] / av * 100)}%입니다.` : ''}</p>${L.length ? '<button class="lk" data-act="lvundo">마지막 기록 지우기</button>' : ''}${(d => d ? `<p class="dd"><b>${esc(d.txt)}</b>${tleft(d) ? ` (${tleft(d)})` : ''}<br>${d.rate ? `마지막 경쟁률 발표 ${esc(d.rate)} · ` : ''}최종 경쟁률 ${esc(d.fin)}부터</p>` : '')(JSDay.get(uni, e.o.dep))}<label class="sub" style="display:block">${esc(uni)} 메모 (이 대학 모든 학과에 같이 보입니다)<input type="text" data-dl="${esc(uni)}" value="${esc(st.dl[uni] || '')}" placeholder="예: 서류 1/11까지, 마감 시각 바뀜" style="width:100%"></label></div>`;
  }
  const cutTrend = t => { const a = t[0], b = t[t.length - 1], d = b[1] - a[1], k = t[Math.max(0, t.length - 4)], r = b[1] - k[1]; return `<p>최종컷 ${esc(a[0])} ${a[1]} → ${esc(b[0])} <b>${b[1]}</b> (${d >= 0 ? '+' : ''}${d.toFixed(2)})<br>${Math.abs(r) < .05 ? '최근 며칠은 거의 그대로입니다.' : r > 0 ? '<b class="c도전">최근에도 오르고 있어 더 밀릴 수 있습니다.</b>' : '<b class="c안정">최근 내려오고 있습니다.</b>'}</p>`; };
  function trend(l) { const a = l.filter(x => x.rank && x.total); if (a.length < 2) return '<p class="sub">두 번 이상 기록하면 흐름을 알려 줍니다.</p>'; const d = a[a.length - 1].rank / a[a.length - 1].total - a[0].rank / a[0].total; return `<p>${Math.abs(d) < .02 ? '내 위치가 거의 그대로입니다.' : d > 0 ? '<b class="c도전">위에서 사람이 들어와 밀리고 있습니다.</b>' : '<b class="c안정">위 사람이 빠져 올라가고 있습니다.</b>'}</p>`; }
  function draw() { nav(); if (!rows) { st.tab = 'score'; nav(); app.innerHTML = scoreTab(); return; } head(); app.innerHTML = ({ rec, combo, up, watch, carry, score: scoreTab, why })[st.tab](); }
  const refresh = () => { calc(); save(); if (dlg.open && cur) open(cur, true); draw(); };
  const dl = (n, t) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

  const pick = (fn, a) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = a || 'image/*,video/*'; i.hidden = true; i.onchange = () => { const f = [...i.files]; i.remove(); fn(f); }; i.oncancel = () => i.remove(); document.body.appendChild(i); i.click(); };
  async function clip() { try { const L = []; for (const it of await navigator.clipboard.read()) for (const t of it.types) if (/^image\//.test(t)) L.push(new File([await it.getType(t)], '붙여넣은 그림.png', { type: t })); if (!L.length) return toast('복사한 그림이 없습니다.'); feed(L); } catch (e) { toast('붙여넣기 권한이 없습니다. Ctrl+V를 눌러 보세요.'); } }
  const hasF = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', e => { if (hasF(e)) { e.preventDefault(); document.body.classList.add('dg'); } }); document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dg'); });
  document.addEventListener('drop', e => { if (!hasF(e)) return; e.preventDefault(); document.body.classList.remove('dg'); if (st.tab === 'carry' && st.cu) feedSeats(e.dataTransfer.files); else feed(e.dataTransfer.files); });
  document.addEventListener('paste', e => { const f = e.clipboardData && [...e.clipboardData.files]; if (f && f.length) { e.preventDefault(); if (st.tab === 'carry' && st.cu) feedSeats(f); else feed(f); } });
  /* 펼쳐 둔 상자는 화면을 다시 그려도 그대로 */
  document.addEventListener('toggle', e => { const t = e.target; if (t.id === 'hd') { st.ho = t.open; save(); } else if (t.id === 'wk') { if (!!st.wo !== t.open) { st.wo = t.open; save(); const y = scrollY; draw(); scrollTo(0, y); } } else if (t.id === 'fd') { st.fo = t.open; save(); } else if (t.dataset && t.dataset.sc) { if (t.open && st.so !== t.dataset.sc) { st.so = t.dataset.sc; save(); const y = t.getBoundingClientRect().top; draw(); const n = document.querySelector(`[data-sc="${CSS.escape(st.so)}"]`); if (n) scrollBy(0, n.getBoundingClientRect().top - y); } else if (!t.open && st.so === t.dataset.sc) { st.so = ''; save(); } } }, true);
  document.addEventListener('click', ev0 => {
    const b = ev0.target.closest('button'); if (!b) { if (ev0.target === dlg) dlg.close(); return; } const d = b.dataset;
    if (d.tab) { if (dlg.open) dlg.close(); if (d.cq !== undefined) st.cq = d.cq; if (d.cs2) st.cs = d.cs2; st.tab = d.tab; lim = 20; save(); draw(); scrollTo(0, 0); } else if (d.star) { if (st.fav[d.star]) { delete st.fav[d.star]; for (const k in st.pin) if (st.pin[k] === d.star) delete st.pin[k]; toast('즐겨찾기에서 뺐습니다.'); } else { st.fav[d.star] = 1; toast('즐겨찾기에 담았습니다. 3장 조합의 ‘★ 즐겨찾기에서’에서 볼 수 있습니다.'); } refresh(); } else if (d.pin) { const k = find(d.pin).gun; if (st.pin[k] === d.pin) delete st.pin[k]; else st.pin[k] = d.pin; cl = 5; save(); draw(); } else if (d.cs !== undefined) { st.cs = d.cs; cl = 5; save(); draw(); } else if (d.ord !== undefined) { st.ord = d.ord; lim = 20; save(); draw(); } else if (d.ou) { ouo[d.ou] = !ouo[d.ou]; draw(); } else if (d.of !== undefined) { st.of = d.of; lim = 20; save(); draw(); } else if (d.view) { st.view = d.view; lim = 20; save(); draw(); } else if (d.mode) { mode = d.mode; cl = 5; draw(); } else if (d.id) open(d.id);
    else if (d.act === 'fclr') { st.f = { gun: [], sido: [], kind: [], min: 1, q: '', noWomen: false, noCaution: false }; lim = 20; refresh(); toast('필터를 모두 풀었습니다.'); } else if (d.act === 'more') { lim += 30; draw(); } else if (d.act === 'morec') { cl += 10; draw(); } else if (d.act === 'favjin') { for (const i of Object.keys(st.jin)) if (find(i)) st.fav[i] = 1; refresh(); } else if (d.act === 'mores') { sl += 30; $('#sr').innerHTML = found(); } else if (d.act === 'morew') { wl += 30; draw(); } else if (d.act === 'close') dlg.close(); else if (d.hide) { st.hide[d.hide] = 1; refresh(); toast('이 학과를 뺐습니다.', find(d.hide).o.uni); } else if (d.hideu) { st.hideU[d.hideu] = 1; if (dlg.open) dlg.close(); refresh(); toast(`${d.hideu} 전체를 뺐습니다. 추천과 3장 조합에 나오지 않습니다.`); } else if (d.showu) { delete st.hideU[d.showu]; refresh(); toast(`${d.showu} 전체를 다시 넣었습니다.`); } else if (d.show) { delete st.hide[d.show]; refresh(); toast('원래 순위 자리로 돌아갔습니다.'); } else if (d.fc) { const a = st.f[d.fc]; st.f[d.fc] = !d.v ? [] : a.includes(d.v) ? a.filter(x => x !== d.v) : a.concat(d.v); st.fo = true; lim = 20; refresh(); } else if (d.sv) { st.sv = d.sv; lim = 20; save(); draw(); } else if (d.gx !== undefined) { undo(res.groups[d.gx]); refresh(); }
    else if (d.act === 'pick') pick(feed); else if (d.act === 'cpick') pick(feedSeats, 'image/*'); else if (d.act === 'live') goLive(); else if (d.act === 'livestop') liveS && liveS.stop(); else if (d.act === 'rdstop') { if (ctl) { ctl.stop = true; b.disabled = true; prog('읽던 장면만 마치고 정리합니다…', busy.p); } } else if (d.act === 'clip') clip(); else if (d.act === 'cno') { cres = null; draw(); }
    else if (d.act === 'cput') { let n = 0; for (const c of cres) { if (!c.on || !(c.n > 0)) continue; const o = rows.find(x => x.id === c.id); if (o.gun === '수시이월') { if (!c.gun) continue; st.opens[c.id] = { gun: c.gun, seats: c.n }; } else st.seats[c.id] = c.n; n++; } st.ups.unshift({ t: Date.now(), n: st.cu + ' 이월 인원표', f: '입학처 표 사진', at: md(Date.now()), m: n + '개 학과 인원을 넣었습니다.' }); cres = null; refresh(); toast(n + '개 학과 인원을 넣었습니다.'); } else if (d.act === 'run') run();
    else if (d.act === 'fav') { if (st.fav[cur]) { delete st.fav[cur]; for (const k in st.pin) if (st.pin[k] === cur) delete st.pin[k]; } else st.fav[cur] = 1; refresh(); } else if (d.act === 'hide') { st.hide[cur] = 1; dlg.close(); refresh(); toast('이 학과를 뺐습니다. 목록 맨 아래 ‘제외한 학과’에서 되돌릴 수 있습니다.'); }
    else if (d.act === 'parse') { const p = E.parsePaste($('#paste').value), n = Object.keys(p).length; if (!n) return toast('아는 항목을 찾지 못했습니다. 숫자를 직접 넣어 주세요.'); put(cur, p, md(Date.now())); st.jin[cur].up = Date.now(); refresh(); toast(n + '개 항목을 채웠습니다. 화면과 맞는지 확인하세요.'); }
    else if (d.act === 'lvundo') { const L = st.lv[cur]; L.pop(); if (!L.length) delete st.lv[cur]; if (st.jin[cur]) { if (L.length) st.jin[cur].live = L[L.length - 1][1]; else delete st.jin[cur].live; } refresh(); } else if (d.act === 'jclear') { delete st.jin[cur]; refresh(); } else if (d.act === 'log') { const j = st.jin[cur]; if (!j) return toast('먼저 진학사 숫자를 넣어 주세요.'); (st.log[cur] = st.log[cur] || []).push({ d: today(), kan: j.kan, rank: j.rank, total: j.total, last: j.last, p: find(cur).p }); refresh(); toast('기록했습니다.'); }
    else if (d.act === 'sync') { sy.typed = 0; syncNow(); } else if (d.act === 'export') dl('정시등록기_기록.json', JSON.stringify(st)); else if (d.act === 'import') { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { const x = JSON.parse(await i.files[0].text()); if (!x || !x.f || !x.jin) throw 0; const own = st.sy, sok = st.sok; for (const k of Object.keys(st)) delete st[k]; Object.assign(st, DEF, x); fix(x); st.sy = own; st.sok = sok; refresh(); toast('불러왔습니다.'); } catch (e) { toast('기록 파일이 아닙니다.'); } }; i.click(); }
    else if (d.act === 'wipe') { if (confirm('이 기기에 저장된 성적, 분석 결과, 진학사 기록을 모두 지울까요? 다른 기기의 기록은 그대로 남고, 이 기기에서 비밀번호를 다시 넣으면 돌아옵니다.')) { sy.key = null; clearTimeout(syT); localStorage.removeItem(KEY); idb('readwrite', x => x.clear()).catch(() => {}).then(() => location.reload()); } }
    else if (d.act === 'copy') { const t = Object.keys(st.fav).map(find).filter(Boolean).map(e => `${e.gun}군 ${e.o.uni} ${e.o.dep} ${e.seats}명 | ${e.cls} ${pc(e.p)} | 나 ${f1(e.o.mine)} 컷 ${f1(e.o.nMid)}`).join('\n'); if (!t) return toast('즐겨찾기가 없습니다.'); navigator.clipboard.writeText(t).then(() => toast('복사했습니다.'), () => toast('복사하지 못했습니다.')); }
  });
  document.addEventListener('input', e => { if (e.target.id !== 'sq') return; sq = e.target.value; sl = 20; clearTimeout(document.sqt); document.sqt = setTimeout(() => { const s = $('#sr'); if (!s) return; s.innerHTML = found(); $('#rl').hidden = !E.query(sq, rows).empty; }, 150); });
  document.addEventListener('change', e0 => {
    const t = e0.target, d = t.dataset; if (t.id === 'xf' && t.files[0]) return void readFile(t.files[0]);
    if (d.f) { st.f[d.f] = t.type === 'checkbox' ? t.checked : d.f === 'min' ? Math.max(1, +t.value || 1) : t.value; st.fo = true; lim = 20; refresh(); }
    else if (d.j) { const j = st.jin[cur] = st.jin[cur] || {}, v = t.value === '' ? null : +t.value; if (d.i !== undefined) { j[d.j] = j[d.j] || [null, null, null]; j[d.j][d.i] = v; } else if (v === null) delete j[d.j]; else j[d.j] = v; j.d = j.d || {}; if (v === null && d.i === undefined) delete j.d[d.j]; else j.d[d.j] = md(Date.now()); if (d.j === 'live') liveLog(cur, v); else j.up = Date.now(); const nx = ev0next(t); refresh(); if (nx) { const q = dlg.querySelector(nx); if (q) q.focus(); } }
    else if (d.dl) { if (t.value.trim()) st.dl[d.dl] = t.value.trim(); else delete st.dl[d.dl]; save(); draw(); toast('적어 두었습니다.'); } else if (d.gi !== undefined) { if (t.value) { apply(res.groups[d.gi], t.value); refresh(); } } else if (t.id === 'cu') { st.cu = t.value; cres = null; save(); draw(); } else if (t.id === 'cg') { st.cg = t.value; save(); } else if (d.cc !== undefined) cres[d.cc].on = t.checked; else if (d.cn !== undefined) { cres[d.cn].n = +t.value; } else if (d.w !== undefined) { st.wJ = +t.value; refresh(); }
    else if (d.open) { const p = st.opens[d.open] = st.opens[d.open] || {}; p[d.k] = t.value; if (!p.gun && !p.seats) delete st.opens[d.open]; calc(); save(); if (p.gun && p.seats) toast('추천 순위에 넣었습니다.'); }
    else if (t.id === 'cq') { st.cq = t.value; draw(); }
  });
  /* 입력 뒤 화면을 다시 그려도 다음 칸으로 이동 중인 초점을 유지 */
  let nextSel = null; document.addEventListener('pointerdown', e => { const q = e.target.closest && e.target.closest('[data-j]'); nextSel = q ? sel(q) : null; }); document.addEventListener('keydown', e => { if (e.key === 'Tab' && e.target.dataset && e.target.dataset.j) { const a = [...dlg.querySelectorAll('[data-j]')], n = a[a.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; nextSel = n ? sel(n) : null; } });
  const sel = q => `[data-j="${q.dataset.j}"]` + (q.dataset.i !== undefined ? `[data-i="${q.dataset.i}"]` : ''), ev0next = () => { const x = nextSel; nextSel = null; return x; };

  async function boot() {
    const s = document.getElementById('seed'); let d = null, k = null, syq = null; try { const q = await idb('readonly', x => x.get('d')); if (q && q.pk) d = q; k = await idb('readonly', x => x.get('k')); } catch (e) { /* 첫 실행 */ }
    if (s) { const q = JSON.parse(s.textContent); if (!d || !d.score || st.ver !== q.ver) d = adopt(q); }
    else { await vaultFetch(); if (vault && k) try { const q = await vaultOpen(k); opened = true; syq = q; if (!d || !d.score || st.ver !== q.ver) { d = adopt(q); await keep(q); } } catch (e) { /* 비밀번호가 바뀜: 다시 묻는다 */ } }
    if (d) { rows = E.unpack(d.pk); score = d.score; calc(); } draw(); if (syq) syncOn(syq);
  }
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'vf') return; e.preventDefault(); const pw = $('#vp').value, rem = $('#vr').checked, btn = e.target.querySelector('button'); if (!pw) return toast('비밀번호를 넣어 주세요.');
    if (!window.DecompressionStream) return toast('이 브라우저는 오래되어 열 수 없습니다. 크롬을 업데이트해 주세요.');
    btn.disabled = true; btn.textContent = '여는 중…';
    try { const key = await vaultKey(pw), q = adopt(await vaultOpen(key)); opened = true; syncOn(q).catch(() => {}); rows = E.unpack(q.pk); score = q.score; if (rem) { await keep(q); await idb('readwrite', x => x.put(key, 'k')).catch(() => {}); } calc(); st.tab = 'rec'; save(); draw(); scrollTo(0, 0); }
    catch (x) { btn.disabled = false; btn.textContent = '열기'; toast('비밀번호가 맞지 않습니다.'); }
  });
  boot();
  window.__jeongsi = { get ev() { return ev; }, get R() { return R; }, st };
})();
