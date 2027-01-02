/* 정시등록기 확률·순위 엔진 (화면과 무관한 순수 계산) */
(function (root) {
  'use strict';
  const COL = ['uni', 'dep', 'verdict', 'score', 'mine', 'sHi', 'sMid', 'sLo', 'nHi', 'nMid', 'nLo', 'h', 'tag', 'gun', 'seats', 'sido', 'city', 'kind', 'su', 'sd', 'formula', 'parts', 'combo', 'need', 'pick', 'wpick', 'tam', 'ratio', 'eng'];
  const n = v => typeof v === 'number' && isFinite(v) ? v : null;
  const r = (v, d) => v === null ? null : +v.toFixed(d);
  /* 분석기 결과 시트 → 학과 목록 */
  function extract(book, isErr) {
    const S = '전체기준분석결과', rows = []; const H = book.s[S].h;
    for (let i = 5; i < H; i++) {
      const g = c => { const v = book.get(S, i, c); return isErr(v) || v === undefined ? '' : v; };
      if (!g(1)) continue;
      rows.push({ uni: g(1), dep: g(2), verdict: g(3), score: r(n(g(6)), 3), mine: r(n(g(7)), 3), sHi: r(n(g(9)), 3), sMid: r(n(g(10)), 3), sLo: r(n(g(11)), 3), nHi: r(n(g(12)), 2), nMid: r(n(g(13)), 3), nLo: r(n(g(14)), 2), h: [15, 16, 17, 18, 19].map(c => r(n(g(c)), 2)), tag: g(25), gun: g(26), seats: n(g(27)) || 0, sido: g(28), city: g(29), kind: g(30), su: g(31), sd: g(32), formula: g(34), parts: g(36), combo: g(37), need: g(38), pick: g(39), wpick: g(40), tam: g(41), ratio: [45, 46, 47].map(c => r(n(g(c)), 4)), eng: [48, 49, 50, 51, 52].map(c => r(n(g(c)), 2)) });
    }
    return rows;
  }
  const pack = rows => rows.map(o => COL.map(k => o[k]));
  const unpack = a => { const seen = {}; return a.map(x => { const o = {}; COL.forEach((k, j) => { o[k] = x[j]; }); let id = o.uni + '|' + o.dep + '|' + o.gun; if (seen[id]) id += '#' + (++seen[id]); else seen[id] = 1; o.id = id; return o; }); };

  const logit = p => Math.log(p / (100 - p)), inv = x => 100 / (1 + Math.exp(-x));
  const lg = p => Math.log(p / (1 - p)), sig = x => 1 / (1 + Math.exp(-x));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function phi(z) { const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989423 * Math.exp(-z * z / 2); const p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }
  const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : NaN; };
  const bin = s => s < 3 ? 0 : s < 5 ? 1 : s < 10 ? 2 : s < 20 ? 3 : 4;
  const BINS = ['1~2명', '3~4명', '5~9명', '10~19명', '20명+'];
  const isSpecial = o => String(o.tag).startsWith('★');
  const isCollege = o => /년제/.test(o.gun);
  const ok = x => x !== null && x > 0 && x < 100;

  /* 5개년 합격선으로 "예상이 얼마나 빗나가는가"를 모집인원별로 학습 */
  function train(rows, upto) {
    const main = rows.filter(o => '가나다'.includes(o.gun) && o.gun.length === 1 && !isSpecial(o));
    const T = upto === undefined ? 5 : upto;
    const X = main.map(o => o.h.slice().reverse().map(v => ok(v) ? logit(v) : NaN)); /* 2022→2026학년도 */
    const cum = [0, 0, 0, 0, 0];
    for (let y = 1; y < 5; y++) cum[y] = cum[y - 1] + median(X.map(x => x[y] - x[y - 1]).filter(isFinite));
    const Y = X.map(x => x.map((v, y) => v - cum[y]));
    const pred = (y, t) => { const last = y[t - 1], p = y.slice(Math.max(0, t - 4), t - 1).filter(isFinite); return isFinite(last) ? p.length ? .6 * last + .4 * p.reduce((a, b) => a + b, 0) / p.length : last : NaN; };
    const res = [[], [], [], [], []];
    for (let t = 2; t < T; t++) main.forEach((o, i) => { const e = Y[i][t] - pred(Y[i], t); if (isFinite(e)) res[bin(o.seats)].push(e); });
    res.forEach(a => a.sort((a, b) => a - b));
    /* 마지막 해를 숨기고 맞혀보는 검증 */
    return { main, Y, pred, res, cum };
  }
  const tail = (a, x) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return 1 - lo / a.length; };
  const QS = [-1.28, -.52, 0, .52, 1.28];
  function pHist(res, seats, margin, hasHist) {
    let b = bin(seats); if (!hasHist) b = Math.max(0, b - 1);
    const a = res[b]; if (!a || a.length < 20) return null;
    let s = 0; for (const q of QS) s += tail(a, -margin + q * .12); return s / QS.length;
  }
  /* 2026학년도 결과를 가리고 예측 → 실제와 비교 */
  function backtest(rows) {
    const M = train(rows, 4), dec = Array.from({ length: 10 }, () => ({ n: 0, p: 0, a: 0 })); let br = 0, N = 0;
    for (let i = 0; i < M.main.length; i++) { const o = M.main[i], act = M.Y[i][4], pr = M.pred(M.Y[i], 4); if (!isFinite(act) || !isFinite(pr)) continue;
      for (let d = -1.2; d <= 1.2; d += .1) { const p = pHist(M.res, o.seats, d, true); if (p === null) continue; const y = act > pr - d ? 1 : 0, k = Math.min(9, Math.floor(p * 10)); dec[k].n++; dec[k].p += p; dec[k].a += y; br += (p - y) ** 2; N++; } }
    return { brier: br / N, n: N, bins: dec.map(d => ({ n: d.n, p: d.p / d.n, a: d.a / d.n })) };
  }

  /* ── 진학사 계층 ── */
  const KAN = [[1, .02], [2.5, .05], [3.5, .20], [4.5, .38], [5.5, .67], [6.5, .90], [7.5, .95], [8.5, .98], [9.9, .99]];
  function pKan(k) { if (!(k > 0)) return null; if (k <= 1) return .02; for (let i = 1; i < KAN.length; i++) if (k <= KAN[i][0]) { const [a, p] = KAN[i - 1], [b, q] = KAN[i]; return sig(lg(p) + (lg(q) - lg(p)) * (k - a) / (b - a)); } return .99; }
  /* 대학별 칸수 합격률 [올해-1, -2, -3]: 최근 해를 두 배로 본 평균 */
  function krAvg(kr, k) { const a = kr && (kr[k] || k > 7 && kr[7]); if (!a) return null; let s = 0, w = 0; a.forEach((x, i) => { if (x !== null && isFinite(x)) { const q = i ? 1 : 2; s += x * q; w += q; } }); return w ? s / w / 100 : null; }
  /* 모의지원은 접수가 가까울수록 믿을 만하다. 처음에는 원하는 곳에 상향으로 넣다가 점점 안정으로 내려와 합격선이 대개 올라간다.
     그래서 12/31 전 자료가 '유리하다'고 할 때만 비중을 줄인다. 불리하다는 자료는 그대로 믿는다. 모의지원자가 아주 적은 학과도 줄인다 */
  const md = d => { const m = /(\d+)\/(\d+)/.exec(d || ''); return m ? (+m[1] > 8 ? +m[1] - 12 : +m[1]) * 100 + +m[2] : null; };
  function trust(j, seats, good) {
    const ds = ['kan', 'rank', 'cut'].map(k => j.d && md(j.d[k])).filter(x => x !== null && x !== undefined), t = ds.length ? Math.max(...ds) : null, why = []; let w = 1;
    if (t !== null && t < 31) { why.push('12/31 전 자료'); if (good) w *= t <= 25 ? .4 : .7; }
    if (+j.total > 0 && +j.total < Math.max(15, 2 * seats)) { why.push('모의지원자가 적음'); w *= good ? .5 : .75; }
    return { w, why };
  }
  /* j: {kan, kanIdx, kanN, rank, total, first, last, seats, fill:[3], comp:[3], cut, live} */
  function jinhak(j, seats0, kr, dcut) {
    const o = { sig: [], notes: [] }; if (!j) return null; const seats = +j.seats || seats0;
    if (+j.kan > 0) { o.kan = +j.kan + (+j.kanN > 0 && +j.kanIdx > 0 ? clamp((j.kanN - j.kanIdx) / j.kanN, 0, .99) : .5); o.pKan = pKan(o.kan); const q = krAvg(kr, +j.kan); if (q !== null) { /* 이 대학의 실제 3개년 칸수 합격률 쪽으로 60% 옮긴다 */ o.kr = q; o.pKan = sig(lg(o.pKan) + .6 * (lg(clamp(q, .02, .98)) - lg(pKan(Math.floor(+j.kan) + .5)))); } o.sig.push([o.pKan, 1]); }
    const rk = +j.rank, f = (j.fill || []).map(Number).filter((x, i) => j.fill[i] !== '' && j.fill[i] !== null && isFinite(x)), c = (j.comp || []).map(Number).filter(x => x > 0);
    if (rk > 0 && seats >= 1) {
      o.k = +j.first > 0 ? clamp(seats / j.first, .5, 3) : 1; o.real = rk * o.k; o.needFill = Math.max(0, (o.real - seats) / seats * 100);
      if (f.length) { const s = .28; o.pFill = f.reduce((a, x) => a + phi((Math.log(1 + x / 100) - Math.log(1 + o.needFill / 100)) / s), 0) / f.length; o.fillAvg = f.reduce((a, b) => a + b, 0) / f.length; o.sig.push([clamp(o.pFill, .02, .98), 1]); }
      if (+j.last > 0) { o.mult = j.last / rk; o.pLast = clamp(phi(Math.log(o.mult) / .28), .02, .98); o.sig.push([o.pLast, 1]); }
      if (+j.total > 0) { const fin = f.length ? seats * (1 + o.fillAvg / 100) : +j.last > 0 ? j.last * o.k : seats; o.limit = fin / (rk / j.total) / seats; /* 내 위치 비율이 유지될 때 버틸 수 있는 경쟁률 */ }
      /* 마지막 발표 뒤 마감까지 지원자의 절반 가까이가 더 들어올 수 있다. 두 배가 되어도 한계 안이어야 유리 */
      if (+j.live > 0 && o.limit) o.liveOk = +j.live * 2 <= o.limit ? 2 : +j.live <= o.limit ? 1 : 0;
    }
    if (c.length) o.compAvg = c.reduce((a, b) => a + b, 0) / c.length;
    if (+j.live > 0 && o.compAvg && +j.live < o.compAvg * .35) { o.burst = true; if (o.liveOk === 2) o.liveOk = 1; } /* 유별나게 낮으면 마감 직전에 몰린다 */
    /* 진학사 최종컷과 내 점수의 거리(등수 기준): 컷 바로 아래면 절반이 안 된다 */
    if (dcut !== null && dcut !== undefined) { let t = 0; if (j.tr && j.tr.length > 3) { const b = j.tr, n = b.length - 1; t = b[n][1] > b[n - 3][1] ? .08 : 0; } o.pCut = clamp(phi((dcut - t) / .25), .02, .98); o.sig.push([o.pCut, 1]); }
    if (o.sig.length) { let a = 0, w = 0; for (const [p, q] of o.sig) { a += lg(clamp(p, .02, .98)) * q; w += q; } o.p = sig(a / w); }
    if (o.liveOk === 0 && o.p) { o.p = sig(lg(o.p) - .6); o.notes.push('실시간 경쟁률이 한계경쟁률을 넘음'); }
    if (o.liveOk === 2 && o.p) o.p = sig(lg(o.p) + .3);
    return o;
  }

  /* 진학사 최종컷(점수)이 분석기 예상컷보다 얼마나 높은지를 상위 누적% 로짓 차이로 잰다 */
  function cutGap(o, cut) {
    if (!(cut > 0) || !ok(o.nHi) || !ok(o.nMid) || !ok(o.nLo)) return null;
    const P = [[o.sLo, o.nLo], [o.sMid, o.nMid], [o.sHi, o.nHi]]; if (ok(o.mine)) P.push([o.score, o.mine]);
    P.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < P.length; i++) if (cut >= P[i - 1][0] && cut <= P[i][0]) { const [a, x] = P[i - 1], [b, y] = P[i], t = b > a ? (cut - a) / (b - a) : 1; return logit(o.nMid) - (logit(x) + t * (logit(y) - logit(x))); }
    return null;
  }
  /* 진학사 컷에서 내 점수까지의 거리(로짓). +면 내가 안쪽. 분석기 점수표 밖이면 점수 차의 부호만 본다 */
  function cutDist(o, cut) { const g = cutGap(o, cut); if (g === null || !ok(o.mine)) return null; return logit(o.nMid) - g - logit(o.mine); }
  /* 입력한 학과 3곳 이상에서 공통으로 높으면 전체 합격선을 올려 잡는다. 표본이 적으므로 n/(n+3)만큼만 반영하고, 확률을 올려 주지는 않는다 */
  function cutShift(rows, jin) {
    const gaps = []; for (const o of rows) { const j = jin && jin[o.id]; if (j && +j.cut > 0) { const d = cutGap(o, +j.cut); if (d !== null) gaps.push({ id: o.id, d }); } }
    const n = gaps.length, mean = n ? gaps.reduce((a, x) => a + x.d, 0) / n : 0;
    return { n, mean, g: n >= 3 ? clamp(mean * n / (n + 3), 0, .4) : 0, gaps };
  }

  const CAUTION = [[/승선|해사|항해|기관시스템|해양경찰|해양플랜트운영/, '승선·해사 계열: 신체검사·의무승선/기숙 생활 여부를 요강에서 확인'], [/항공운항|비행/, '조종 계열: 신체검사 기준과 높은 비행교육비 확인'], [/간호|물리치료|임상병리|방사선|치위생|작업치료|응급구조/, '보건 계열: 적성·실습 여부 고려'], [/교육과$|교육학과|교육전공|교육과\(/, '사범 계열: 면접·교직 인적성 반영 여부 확인'], [/체육|무용|미술|디자인|음악|연기|영상|예술/, '실기·포트폴리오 반영 여부 확인'], [/야간/, '야간 과정']];
  const caution = o => CAUTION.filter(c => c[0].test(o.dep)).map(c => c[1]);

  /* 대학 치우침: 3년 내내 예상보다 합격선이 높게 나온 대학은 그만큼(60%) 합격선을 올려 잡는다. 분석기 예상이 이미 움직인 몫은 뺀다.
     2026학년도를 가리고 확인: 그런 대학의 예측 49% → 46%, 실제 45%. 낮게 나온 대학은 확률을 올려 주지 않는다 */
  function uniBias(M) {
    const G = {}, c = []; M.main.forEach((o, i) => { const g = G[o.uni] = G[o.uni] || { y: {}, a: [] }; for (let t = 2; t < 5; t++) { const e = M.Y[i][t] - M.pred(M.Y[i], t); if (isFinite(e)) (g.y[t] = g.y[t] || []).push(e); } const d = ok(o.nMid) ? logit(o.nMid) - M.cum[4] - M.pred(M.Y[i], 5) : NaN; if (isFinite(d)) { g.a.push(d); c.push(d); } });
    const c0 = median(c), B = {};
    for (const u in G) { const g = G[u], y = Object.values(g.y), m = y.map(median), n = y.reduce((a, x) => a + x.length, 0); if (y.length < 3 || n < 9 || !m.every(v => v < -.02)) continue; const moved = g.a.length ? Math.min(0, median(g.a) - c0) : 0, v = -Math.min(0, .6 * (median(m) * n / (n + 8) - moved)); if (v > .02) B[u] = Math.min(.35, v); }
    return B;
  }
  /* 전체 평가. st: {opens:{id:{gun,seats}}, seats:{id:n}, jin:{id:{...}}, wJ, pref:{uni:±}} */
  const memo = new WeakMap();
  function learned(rows) { let m = memo.get(rows); if (!m) { m = { M: train(rows), bt: backtest(rows) }; m.cal = calibrator(m.bt); m.ub = uniBias(m.M); memo.set(rows, m); } return m; }
  /* 검증에서 '예측보다 덜 붙은' 확률대는 실제 비율만큼 낮춘다(올려 주지는 않음) */
  function calibrator(bt) { const P = [[0, 0]]; let last = 0; for (const b of bt.bins) { if (!(b.n > 50)) continue; last = Math.max(last, Math.min(b.a, b.p)); P.push([b.p, last]); } P.push([1, 1]); return p => { for (let i = 1; i < P.length; i++) if (p <= P[i][0]) { const [a, u] = P[i - 1], [b, v] = P[i]; return u + (v - u) * (p - a) / (b - a || 1); } return p; }; }
  /* 환산식 대조 결과. st.chk['대학|식'] = [등급, 설명]. 3 진학사 환산점수와 일치, 2 모집요강과 일치, 1 기사·작년 요강으로만 확인, 0 확인 못 함 */
  function evaluate(rows, st) {
    st = st || {}; const K = learned(rows), M = K.M, out = [], CS = cutShift(rows, st.jin);
    const base = rows.filter(o => !isCollege(o) && !isSpecial(o) && ok(o.mine) && !/제외|오류/.test(o.verdict)).map(o => logit(o.mine));
    const b = median(base), seen = {}, fk = o => o.uni + '|' + o.formula; /* 진학사가 보여 준 내 환산점수와 같으면 그 식은 실전에서 확인된 것 */
    for (const o of rows) { const j = st.jin && st.jin[o.id]; if (j && +j.sc > 0 && o.score) { const same = Math.abs(j.sc - o.score) < .03; if (same || seen[fk(o)] === undefined) seen[fk(o)] = same; } }
    for (const o of rows) {
      let gun = o.gun, seats = o.seats, opened = false; const jn = st.jin && st.jin[o.id]; const op = st.opens && st.opens[o.id];
      if (op && op.gun) { gun = op.gun; seats = +op.seats || 1; opened = true; }
      const s1 = st.seats && +st.seats[o.id] || jn && +jn.seats || 0; let shift = 0;
      if (s1 && !opened && s1 !== o.seats && o.seats >= 1) { shift = clamp(.15 * Math.log(s1 / o.seats), -.15, .2); seats = s1; }
      if (!'가나다'.includes(gun) || gun.length !== 1) continue;
      if (/제외|오류/.test(o.verdict) || !ok(o.mine) || o.score === null || o.sMid === null) continue;
      if (!(o.sHi > o.sMid && o.sMid > o.sLo) || !ok(o.nMid)) continue;
      const z = (o.score - o.sMid) / (o.score >= o.sMid ? o.sHi - o.sMid : o.sMid - o.sLo) * .8416, up = CS.g + (K.ub[o.uni] || 0), gz = CS.g && ok(o.nHi) && o.nHi < o.nMid ? CS.g / (logit(o.nMid) - logit(o.nHi)) * .8416 : 0, pa = phi(z + shift * 1.5 - gz);
      const margin = logit(o.nMid) + shift - up - logit(o.mine), hist = o.h.filter(ok), hh = o.h.slice(0, 2).some(ok);
      /* 이월로 인원이 늘어도 과거 변동 폭은 원래 인원 기준: 구간 경계에서 확률이 뛰지 않게 */
      const pr = pHist(M.res, Math.max(1, opened ? seats : Math.min(seats, Math.max(1, o.seats))), margin, hh); if (pr === null) continue; const pe = K.cal(pr);
      let p0 = .35 * (pa < .5 ? pa * (.6 + .8 * pa) : pa) + .65 * pe;
      p0 = clamp(p0, .005, .985);
      let p = p0; const J = jinhak(jn, seats, st.kr && st.kr[o.uni], jn && +jn.cut > 0 ? cutDist(o, +jn.cut) : null); const w = st.wJ === undefined ? .5 : st.wJ; if (J && J.p) { let q = J.p < p0 ? Math.min(.85, w + .2) : w, tr = trust(jn, seats, J.p >= p0); J.why = tr.why; J.tw = tr.w; /* 둘이 다르면 낮은 쪽을 더 믿는다 */ q *= tr.w; p = sig((1 - q) * lg(p0) + q * lg(J.p)); }
      const adv = b - logit(o.mine), vRaw = -logit(o.nMid), pref = st.pref && +st.pref[o.uni] || 0;
      const wins = hist.filter(x => x >= o.mine).length;
      const e = { o, id: o.id, gun, seats, opened, pa, pe, p0, p, J, adv, margin, v: vRaw - .5 * clamp(adv, -.5, 2) + pref * .15, vRaw, wins, hn: hist.length, cau: caution(o).concat(K.ub[o.uni] >= .04 ? ['이 대학은 최근 3년 내내 합격선이 예상보다 높게 나와 확률을 조금 낮췄습니다'] : []), chk: 0, note: '', high: adv > .15 /* ‘유리한 대학’ 탭과 같은 기준 */ }; const ck = st.chk && st.chk[fk(o)]; if (ck) { e.chk = ck[0]; e.note = ck[1] || ''; e.hak = ck[2] === 1; e.bad = ck[2] === 2; if (e.bad && !seen[fk(o)]) e.high = false; } if (seen[fk(o)]) e.chk = 3; e.diff = seen[fk(o)] === false; e.lean = e.chk < 1 && (e.high || e.bad); if (e.lean && !(J && J.p)) p = e.p = sig(lg(p) - (e.bad ? .8 : .25)); /* 확인 못 한 유리함은 조금 깎는다 */
      const safe2 = J && J.p ? J.p >= .85 : pe >= .9 && pa >= .62;
      e.cls = p >= .85 && safe2 ? '안정' : p >= .45 ? '적정' : p >= .2 ? '도전' : '위험';
      out.push(e);
    }
    return { list: out, base: inv(b), res: M.res.map(a => a.length), bt: K.bt, cs: CS };
  }
  /* 검색식: 띄어쓰기 = 하나라도(OR), 쉼표나 & = 모두(AND), -단어 = 빼기. "충북대 충남대 & 기계" = (충북대 또는 충남대) 그리고 기계 */
  function query(s, rows) {
    const neg = [], G = String(s || '').toLowerCase().split(/[,，&＆]+/).map(g => g.split(/\s+/).filter(w => w && !(w[0] === '-' && (w.length > 1 && neg.push(w.slice(1)), true)))).filter(g => g.length);
    const nick = o => String(o.tag || '').replace('★', ''), at = {}; /* '서울대'에 남서울대가 섞이지 않게: 그 말로 시작하는 대학이 있으면 그 대학만 */
    for (const w of neg.concat(...G)) if (/대(학교?)?$/.test(w)) at[w] = (rows || []).some(o => o.uni.startsWith(w));
    const fn = o => { const t = `${o.uni} ${o.dep} ${nick(o)} ${o.gun}군`.toLowerCase(), hit = w => at[w] ? o.uni.startsWith(w) : t.includes(w); return !neg.some(hit) && G.every(g => g.some(hit)); };
    fn.hits = o => { const t = `${o.uni} ${o.dep} ${nick(o)} ${o.gun}군`.toLowerCase(); return G.reduce((n, g) => n + g.filter(w => at[w] ? o.uni.startsWith(w) : t.includes(w)).length, 0); }; /* 친 말이 몇 개나 들어갔나 */
    fn.and = G.length; fn.empty = !G.length && !neg.length; return fn;
  }
  function passFilter(e, f) {
    const o = e.o; if (!f) return true;
    if (f.gun && f.gun.length && !f.gun.includes(e.gun)) return false;
    if (f.sido && f.sido.length && !f.sido.includes(o.sido)) return false;
    if (f.kind && f.kind.length && !f.kind.includes(o.kind)) return false;
    if (f.min && e.seats < f.min) return false;
    if (f.noWomen && /여자대학교|여대/.test(o.uni)) return false;
    if (f.noSpecial && isSpecial(o)) return false;
    if (f.noCaution && e.cau.length) return false;
    if (f.q && !(f.fq = f.fq || query(f.q, f.rows))(o)) return false;
    return true;
  }
  /* 도전 근거: 과거 합격선 3년 이상 자료 중 2번 이상 안쪽, 5개년 실측 25% 이상, 환산식을 한 번이라도 확인. 하나라도 없으면 '근거 약함' */
  function ground(e) {
    const no = []; if (e.hn < 3) no.push(e.hn ? `과거 합격선 자료가 ${e.hn}년뿐` : '과거 합격선 자료 없음'); else if (e.wins < 2) no.push(`자료 있는 ${e.hn}년 중 ${e.wins}번만 합격선 안`);
    if (e.pe < .25) no.push(`과거 기준 확률 ${Math.round(e.pe * 100)}%`); if (e.hak) no.push('내신 포함'); if (e.bad || e.chk < 1) no.push('환산식 미확인'); return no;
  }
  /* 세 목록의 순위. skip(e): 사용자가 뺀 학과. 안 쓸 곳이 '안정 학과의 합격선' 기준을 올리지 않게 한다 */
  const LOW = '안정 학과보다 합격선이 높지 않음';
  function rank(ev, f, skip) {
    const L = ev.list.filter(e => passFilter(e, f)), S = L.filter(e => e.cls === '안정');
    const top = (skip ? S.filter(e => !skip(e)) : S).map(e => e.v).sort((a, b) => b - a), v0 = top.length ? top[Math.min(9, top.length - 1)] : 0;
    for (const e of L) { e.up = e.v - v0; e.snipe = e.p * Math.max(0, e.up + .1); e.fit = e.p * (e.v + 1); e.no = ground(e); if (e.cls === '도전' && e.up <= 0) e.no.push(LOW); }
    const by = k => (a, b) => b[k] - a[k] || b.p - a.p;
    /* 대학마다 학과군별 식이 다르므로 대학×식으로 묶고, 갈 만한 학과(20% 이상)가 있는 곳만 유리한 순서로 */
    const G = {}; for (const e of L) { const k = e.o.uni + '|' + e.o.formula, q = G[k] = G[k] || { key: k, uni: e.o.uni, adv: e.adv, mine: e.o.mine, chk: e.chk, list: [], n: { 안정: 0, 적정: 0, 도전: 0, 위험: 0 } }; q.n[e.cls]++; if (e.cls !== '위험') q.list.push(e); }
    const U = Object.values(G).filter(u => u.list.length && !u.list[0].bad); U.forEach(u => u.list.sort(by('vRaw'))); U.sort((a, b) => b.adv - a.adv);
    /* 도전 학과는 빠짐없이 snipe나 weak 중 한 곳에 들어간다 */
    /* 진학사 때문에 20% 아래로 내려간 2~3칸 학과는 지우지 않고 낮은 확률 그대로 보여 준다 */
    const dare = L.filter(e => (e.cls === '도전' || e.up > 0 && e.cls === '위험' && e.J && e.J.p && e.p0 >= .2 && e.p >= .05)).sort(by('snipe'));
    return { dare, snipe: dare.filter(e => !e.no.length), weak: dare.filter(e => e.no.length), fit: L.filter(e => e.cls === '적정').sort(by('fit')), safe: S.sort(by('vRaw')), schools: U, all: L, v0 };
  }
  /* 가·나·다 3장 조합 */
  function combos(L, opt) {
    opt = Object.assign({ fail: 2, minSafe: .9, top: 5 }, opt); const g = { 가: [], 나: [], 다: [] };
    for (const e of L) if (e.p >= .18 && !e.hak && !e.bad && (e.p >= .45 || !ground(e).length)) g[e.gun].push(e); /* 근거 약한 도전과, 내신이 섞이는데 분석기 점수에 실제 내신이 없는 곳은 조합에서 뺀다 */
    for (const k in g) { const a = g[k], pick = new Set(); const add = (fn, n) => a.slice().sort((x, y) => fn(y) - fn(x)).slice(0, n).forEach(e => pick.add(e)); add(e => e.p * (e.v + 1), 22); add(e => e.p >= opt.minSafe ? e.v + 9 : 0, 14); add(e => e.p * Math.max(0, e.up), 22); g[k] = [...pick]; }
    const R = []; const A = g.가, B = g.나, C = g.다; if (!A.length) A.push(null); if (!B.length) B.push(null); if (!C.length) C.push(null);
    for (const a of A) for (const b of B) for (const c of C) {
      const t = [a, b, c].filter(Boolean).sort((x, y) => y.v - x.v); if (!t.length) continue; if (t.filter(e => e.lean).length > 1) continue; /* 계산식 미확인 대학에 몰빵 금지 */ let q = 1, E = 0; for (const e of t) { E += q * e.p * e.v; q *= 1 - e.p; } E -= q * opt.fail;
      const mx = Math.max(...t.map(e => e.p)); if (opt.minSafe && mx < opt.minSafe) continue; if (opt.dare && !t.some(e => e.p < .5 && e.up > 0)) continue;
      R.push({ t: [a, b, c], E, fail: q, all: 1 - q });
    }
    R.sort((x, y) => y.E - x.E); const out = [], used = {};
    for (const r of R) { const ks = r.t.filter(Boolean).map(e => e.id); if (ks.filter(k => (used[k] || 0) >= 2).length || out.some(o => o.t.filter((e, i) => e && r.t[i] && e.id === r.t[i].id).length >= 2)) continue; ks.forEach(k => used[k] = (used[k] || 0) + 1); out.push(r); if (out.length >= opt.top) break; }
    return out;
  }
  /* 즐겨찾기만으로 만드는 3장: 거르지 않고 모든 경우를 견준다. pin = {가: id} 는 꼭 쓸 학과 */
  function favCombos(L, opt, pin) {
    opt = Object.assign({ fail: 2 }, opt); pin = pin || {};
    const g = ['가', '나', '다'].map(k => { const a = L.filter(e => e.gun === k), x = a.filter(e => e.id === pin[k]); return x.length ? x : a.length ? a : [null]; }), R = [];
    for (const a of g[0]) for (const b of g[1]) for (const c of g[2]) {
      const t = [a, b, c].filter(Boolean).sort((x, y) => y.v - x.v); if (!t.length) continue;
      let q = 1, E = 0; for (const e of t) { E += q * e.p * e.v; q *= 1 - e.p; }
      R.push({ t: [a, b, c], E: E - q * opt.fail, fail: q, all: 1 - q, safe: t.some(e => e.cls === '안정' && !e.hak && !e.bad), dare: t.some(e => e.cls === '도전') });
    }
    return R.sort((x, y) => y.safe - x.safe || (opt.dare ? y.dare - x.dare : 0) || y.E - x.E); /* 균형·공격은 도전 한 장을 먼저 챙긴다 */
  }
  /* 진학사 화면 글자 붙여넣기 → 칸 채우기 (라벨을 찾아 바로 뒤 숫자를 읽음, 반드시 사람이 확인) */
  function parsePaste(t) {
    const s = t.replace(/,/g, '').replace(/[ \t ]+/g, ' '), o = {}; const g = (...L) => { for (const l of L) { const m = new RegExp(l + '[^\\d\\n]{0,14}\\n?[^\\d\\n]{0,8}(\\d+(?:\\.\\d+)?)').exec(s); if (m) return +m[1]; } return undefined; };
    const many = (...L) => { for (const l of L) { const i = s.search(new RegExp(l)); if (i < 0) continue; const seg = s.slice(i, i + 160).replace(/20\d\d(?:학년도|년)?/g, ' '); const m = seg.match(/\d+(?:\.\d+)?/g); if (m) return m.slice(0, 3).map(Number); } return undefined; };
    o.seats = g('최종\\s?모집\\s?인원', '모집\\s?인원', '모집\\s?정원'); o.total = g('분석\\s?대상자?', '모의\\s?지원자?\\s?수?', '전체\\s?지원자?', '지원자\\s?수');
    o.rank = g('나의\\s?(?:등수|석차|순위)', '내\\s?(?:등수|석차|순위)', '지원자\\s?중\\s?(?:나의\\s?)?(?:등수|석차)', '석차'); o.first = g('최초\\s?합격?');
    o.last = g('최종\\s?합격?', '추가\\s?합격?', '추합'); o.cut = g('최종\\s?컷'); const k = /(\d)\s?칸/.exec(s); if (k) o.kan = +k[1];
    o.fill = many('충원율', '충원\\s?률'); o.comp = many('경쟁률'); for (const q in o) if (o[q] === undefined) delete o[q]; return o;
  }
  /* 실시간 경쟁률의 모양. L: [[시각, 경쟁률]…], av: 예년 최종 평균, last: 마지막 발표 시각.
     surge 마지막 구간의 속도가 앞의 어느 구간보다 두 배 넘게 빠르고 지금 값의 2할 넘게 늘었음, low 마지막 발표 6시간 전부터 예년의 절반 아래이거나 미달, even 그 밖. 기록 3번 미만이면 low만 본다.
     확률은 바꾸지 않는다(과거 시간대별 경쟁률이 없어 얼마나 맞는지 잴 수 없음) */
  function flow(L, av, last, now) {
    if (!L || !L.length) return ''; const n = L.length, v = L[n - 1][1]; if (last && now > last - 216e5 && (v < 1 || av && v < av * .5)) return 'low';
    if (n < 3) return ''; const r = L.slice(1).map((q, i) => (q[1] - L[i][1]) / Math.max(.25, (q[0] - L[i][0]) / 36e5)), e = r[n - 2], m = Math.max(0, ...r.slice(0, -1));
    return e > 2 * m && v - L[n - 2][1] > v * .2 ? 'surge' : 'even';
  }
  const api = { flow, COL, extract, pack, unpack, evaluate, rank, query, combos, favCombos, backtest, jinhak, cutGap, cutShift, trust, parsePaste, passFilter, isSpecial, isCollege, BINS, logit, inv, pKan };
  root.JSEngine = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
