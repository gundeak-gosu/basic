/* 아주 작은 엑셀 수식 계산기: 고속성장분석기 파일 안의 수식을 브라우저에서 그대로 계산한다.
   (필요한 셀만 지연 계산 + 메모. 지원 함수는 분석기에서 쓰는 것만) */
(function (root) {
  'use strict';
  class XErr { constructor(m) { this.m = m; } }
  const ERR = new XErr('#ERR'), NA = new XErr('#N/A');
  const isE = v => v instanceof XErr;

  function lex(s) {
    const t = []; let i = 0; const n = s.length;
    while (i < n) {
      const ch = s[i];
      if (ch === ' ' || ch === '\n' || ch === '\r') { i++; continue; }
      if (ch === '"') { let j = i + 1, o = ''; for (;;) { if (j >= n) throw Error('따옴표'); if (s[j] === '"') { if (s[j + 1] === '"') { o += '"'; j += 2; continue; } break; } o += s[j++]; } t.push({ k: 'str', v: o }); i = j + 1; continue; }
      if (ch === "'") { const j = s.indexOf("'!", i); t.push({ k: 'sheet', v: s.slice(i + 1, j).replace(/''/g, "'") }); i = j + 2; continue; }
      const num = /^(\d+\.?\d*(?:E[+-]?\d+)?|\.\d+)/i.exec(s.slice(i, i + 40));
      if (num && !/^\$?\d+:\$?\d+/.test(s.slice(i, i + 20))) { t.push({ k: 'num', v: +num[0] }); i += num[0].length; continue; }
      const sub = s.slice(i, i + 80);
      let m;
      if ((m = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)/.exec(sub))) { t.push({ k: 'err' }); i += m[0].length; continue; }
      if ((m = /^([A-Za-z가-힣_][\w.가-힣]*)!/.exec(sub))) { t.push({ k: 'sheet', v: m[1] }); i += m[0].length; continue; }
      if ((m = /^\$?([A-Z]{1,3})\$?(\d+)(?![\w(])/.exec(sub))) { t.push({ k: 'cell', r: +m[2] - 1, c: col(m[1]) }); i += m[0].length; continue; }
      if ((m = /^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})(?![\w(])/.exec(sub))) { t.push({ k: 'cols', a: col(m[1]), b: col(m[2]) }); i += m[0].length; continue; }
      if ((m = /^\$?(\d+):\$?(\d+)/.exec(sub))) { t.push({ k: 'rows', a: +m[1] - 1, b: +m[2] - 1 }); i += m[0].length; continue; }
      if ((m = /^([A-Z][A-Z0-9.]*)/.exec(sub))) { t.push({ k: 'id', v: m[1] }); i += m[0].length; continue; }
      const two = s.substr(i, 2);
      if (two === '>=' || two === '<=' || two === '<>') { t.push({ k: 'op', v: two }); i += 2; continue; }
      if ('+-*/^&=<>(),:%~'.includes(ch)) { t.push({ k: 'op', v: ch }); i++; continue; }
      throw Error('수식 해석 불가: ' + s.slice(i, i + 20));
    }
    return t;
  }
  function col(s) { let n = 0; for (const c of s) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; }

  function num(v) {
    if (typeof v === 'number') return v;
    if (v === undefined || v === null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (isE(v)) return v;
    if (v === '') return ERR;
    const x = Number(v); return Number.isNaN(x) ? ERR : x;
  }
  const str = v => v === undefined || v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? String(+v.toPrecision(15)) : v;
  const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
  function cmp(a, b) {
    if (a === undefined || a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
    if (b === undefined || b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
    const ra = rank(a), rb = rank(b); if (ra !== rb) return ra - rb;
    if (ra === 1) { a = a.toUpperCase(); b = b.toUpperCase(); }
    if (ra === 0 && a !== b && Math.abs(a - b) <= 4e-15 * Math.abs(a)) return 0; /* 엑셀처럼 15자리 비교 */
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const keyOf = v => typeof v === 'string' ? 's' + v.toUpperCase() : typeof v + v;

  class Book {
    /* sheets: {이름: 2차원 배열(셀 {v,f} )} */
    constructor(sheets) {
      this.s = {};
      for (const n in sheets) { let w = 0; const d = sheets[n]; for (const r of d) if (r && r.length > w) w = r.length; this.s[n] = { n, d, h: d.length, w, memo: new Map() }; }
      this.maps = new Map(); this.ast = new Map(); this.over = new Map();
    }
    setInput(sheet, r, c, v) { this.over.set(sheet + '|' + r + '|' + c, v); }
    reset() { for (const n in this.s) this.s[n].memo.clear(); this.maps.clear(); }
    get(sheet, r, c) {
      const S = typeof sheet === 'string' ? this.s[sheet] : sheet;
      if (!S) return ERR;
      const row = S.d[r], cell = row && row[c], id = r * 16384 + c;
      if (this.over.size && S.n === '수능입력') { const k = S.n + '|' + r + '|' + c; if (this.over.has(k)) return this.over.get(k); }
      if (!cell) return undefined;
      if (!cell.f) return cell.t === 'e' ? ERR : (cell.v === undefined || cell.t === 'z') ? undefined : cell.v;
      if (S.memo.has(id)) return S.memo.get(id);
      S.memo.set(id, ERR);
      let fn = cell._c;
      if (!fn) { try { fn = new Parser(this, S, lex(cell.f), r, c).parse(); } catch (e) { const m = e.message; fn = () => { throw Error(S.n + ' ' + r + ',' + c + ': ' + m); }; } cell._c = fn; }
      let v = this.val(fn());
      if (v === undefined) v = 0;
      S.memo.set(id, v); return v;
    }
    val(x) { if (x && x.R) { if (x.u) return ERR; return this.get(x.S, x.r1, x.c1); } return x; }
    each(x, f) { if (x && x.R) { if (x.u) { for (const y of x.u) this.each(y, f); return; } const S = x.S; for (let r = x.r1; r <= Math.min(x.r2, S.h - 1); r++) for (let c = x.c1; c <= Math.min(x.c2, S.w - 1); c++) f(this.get(S, r, c), true); } else f(x, false); }
    nums(args) { const o = []; let e = null; for (const a of args) this.each(a, (v, ref) => { if (isE(v)) e = e || v; else if (typeof v === 'number') o.push(v); else if (!ref) { const q = num(v); if (isE(q)) e = e || q; else o.push(q); } }); return e || o; }
    line(x) { /* 한 줄짜리 범위의 값 배열 + 정확일치 색인 */
      const S = x.S, k = S.n + '|' + x.r1 + '|' + x.c1 + '|' + x.r2 + '|' + x.c2; let m = this.maps.get(k); if (m) return m;
      const a = []; const vert = x.c1 === x.c2;
      if (vert) for (let r = x.r1; r <= Math.min(x.r2, S.h - 1); r++) a.push(this.get(S, r, x.c1)); else for (let c = x.c1; c <= Math.min(x.c2, S.w - 1); c++) a.push(this.get(S, x.r1, c));
      const ix = new Map(); a.forEach((v, i) => { if (v !== undefined && !isE(v)) { const q = keyOf(v); if (!ix.has(q)) ix.set(q, i); } });
      m = { a, ix }; this.maps.set(k, m); return m;
    }
    find(x, v, mode) {
      if (isE(v)) return v; const L = this.line(x);
      if (mode === 0) { const i = L.ix.get(keyOf(v === undefined ? 0 : v)); return i === undefined ? NA : i; }
      let best = -1; const tv = typeof v;
      for (let i = 0; i < L.a.length; i++) { const q = L.a[i]; if (typeof q !== tv) continue; const k = cmp(q, v); if (mode > 0 ? k <= 0 : k >= 0) best = i; else if (best >= 0 || true) break; }
      return best < 0 ? NA : best;
    }
  }

  class Parser {
    constructor(B, S, t, r, c) { this.B = B; this.S = S; this.t = t; this.i = 0; this.r = r; this.c = c; }
    op(v) { const q = this.t[this.i]; if (q && q.k === 'op' && q.v === v) { this.i++; return true; } return false; }
    need(v) { if (!this.op(v)) throw Error(v + ' 필요'); }
    parse() { const e = this.cmpx(); if (this.i < this.t.length) throw Error('끝 오류'); return e; }
    cmpx() {
      let a = this.cat(); const B = this.B;
      for (;;) { const q = this.t[this.i]; if (!q || q.k !== 'op' || !['=', '<', '>', '<=', '>=', '<>'].includes(q.v)) return a; this.i++; const l = a, r = this.cat(), o = q.v;
        a = () => { const x = B.val(l()); if (isE(x)) return x; const y = B.val(r()); if (isE(y)) return y; const k = cmp(x, y); return o === '=' ? k === 0 : o === '<>' ? k !== 0 : o === '<' ? k < 0 : o === '>' ? k > 0 : o === '<=' ? k <= 0 : k >= 0; }; }
    }
    cat() { let a = this.add(); const B = this.B; while (this.op('&')) { const l = a, r = this.add(); a = () => { const x = B.val(l()); if (isE(x)) return x; const y = B.val(r()); if (isE(y)) return y; return str(x) + str(y); }; } return a; }
    bin(l, r, f) { const B = this.B; return () => { const x = num(B.val(l())); if (isE(x)) return x; const y = num(B.val(r())); if (isE(y)) return y; return f(x, y); }; }
    add() { let a = this.mul(); for (;;) { if (this.op('+')) a = this.bin(a, this.mul(), (x, y) => x + y); else if (this.op('-')) a = this.bin(a, this.mul(), (x, y) => x - y); else return a; } }
    mul() { let a = this.pow(); for (;;) { if (this.op('*')) a = this.bin(a, this.pow(), (x, y) => x * y); else if (this.op('/')) a = this.bin(a, this.pow(), (x, y) => y === 0 ? ERR : x / y); else return a; } }
    pow() { let a = this.un(); while (this.op('^')) a = this.bin(a, this.un(), (x, y) => Math.pow(x, y)); return a; }
    un() { const B = this.B; if (this.op('-')) { const a = this.un(); return () => { const x = num(B.val(a())); return isE(x) ? x : -x; }; } if (this.op('+')) return this.un(); let a = this.prim(); while (this.op('%')) { const b = a; a = () => { const x = num(B.val(b())); return isE(x) ? x : x / 100; }; } return a; }
    ref(S) {
      const q = this.t[this.i++]; if (!q) throw Error('참조'); let R;
      if (q.k === 'cell') { R = { R: 1, S, r1: q.r, c1: q.c, r2: q.r, c2: q.c }; if (this.op(':')) { const p = this.t[this.i++]; if (p.k !== 'cell') throw Error('범위'); R.r2 = p.r; R.c2 = p.c; } }
      else if (q.k === 'cols') R = { R: 1, S, r1: 0, c1: q.a, r2: 1048575, c2: q.b };
      else if (q.k === 'rows') R = { R: 1, S, r1: q.a, c1: 0, r2: q.b, c2: 16383 };
      else throw Error('참조 ' + q.k);
      return () => R;
    }
    prim() {
      const q = this.t[this.i]; if (!q) throw Error('식 없음');
      if (q.k === 'num' || q.k === 'str') { this.i++; return () => q.v; }
      if (q.k === 'err') { this.i++; return () => ERR; }
      if (q.k === 'sheet') { this.i++; const S = this.B.s[q.v]; if (!S) throw Error('시트 없음 ' + q.v); return this.ref(S); }
      if (q.k === 'cell' || q.k === 'cols' || q.k === 'rows') return this.ref(this.S);
      if (q.k === 'op' && q.v === '(') { this.i++; const L = [this.cmpx()]; while (this.op(',') || this.op('~')) L.push(this.cmpx()); this.need(')'); if (L.length === 1) return L[0]; return () => ({ R: 1, u: L.map(f => f()) }); }
      if (q.k === 'id') {
        this.i++;
        if (q.v === 'TRUE' || q.v === 'FALSE') { if (this.op('(')) this.need(')'); return () => q.v === 'TRUE'; }
        this.need('('); const a = [];
        if (!this.op(')')) { for (;;) { const p = this.t[this.i]; if (p && p.k === 'op' && (p.v === ',' || p.v === ')')) a.push(() => undefined); else a.push(this.cmpx()); if (this.op(')')) break; this.need(','); } }
        const F = FN[q.v]; if (!F) throw Error('미지원 함수 ' + q.v); return F(this.B, a, this);
      }
      throw Error('식 오류');
    }
  }
  const S1 = (g) => (B, a) => () => { const n = B.nums(a.map(f => f())); return isE(n) ? n : g(n); };
  const V = (g) => (B, a) => () => { const o = []; for (const f of a) { const v = B.val(f()); if (isE(v)) return v; o.push(v); } return g(...o); };
  const truth = v => isE(v) ? v : typeof v === 'string' ? ERR : !!v;
  const look = (B, a, vert) => () => {
    const v = B.val(a[0]()); if (isE(v)) return v; const R = a[1](), k = num(B.val(a[2]())); const m = a[3] ? B.val(a[3]()) : true;
    const line = vert ? { S: R.S, r1: R.r1, r2: R.r2, c1: R.c1, c2: R.c1 } : { S: R.S, r1: R.r1, r2: R.r1, c1: R.c1, c2: R.c2 };
    const i = B.find(line, v, m ? 1 : 0); if (isE(i)) return i; const x = vert ? B.get(R.S, R.r1 + i, R.c1 + k - 1) : B.get(R.S, R.r1 + k - 1, R.c1 + i); return x === undefined ? 0 : x;
  };
  const FN = {
    IF: (B, a) => () => { const t = truth(B.val(a[0]())); if (isE(t)) return t; return t ? a[1]() : a[2] ? a[2]() : false; },
    IFERROR: (B, a) => () => { const v = B.val(a[0]()); return isE(v) ? a[1]() : v; },
    AND: (B, a) => () => { let o = true; for (const f of a) { const v = truth(B.val(f())); if (isE(v)) return v; if (!v) o = false; } return o; },
    OR: (B, a) => () => { let o = false; for (const f of a) { const v = truth(B.val(f())); if (isE(v)) return v; if (v) o = true; } return o; },
    SUM: S1(n => n.reduce((x, y) => x + y, 0)), MAX: S1(n => n.length ? Math.max(...n) : 0), MIN: S1(n => n.length ? Math.min(...n) : 0),
    AVERAGE: S1(n => n.length ? n.reduce((x, y) => x + y, 0) / n.length : ERR),
    LARGE: (B, a) => () => { const n = B.nums([a[0]()]); if (isE(n)) return n; const k = num(B.val(a[1]())); if (isE(k)) return k; n.sort((x, y) => y - x); return k < 1 || k > n.length ? ERR : n[k - 1]; },
    SMALL: (B, a) => () => { const n = B.nums([a[0]()]); if (isE(n)) return n; const k = num(B.val(a[1]())); if (isE(k)) return k; n.sort((x, y) => x - y); return k < 1 || k > n.length ? ERR : n[k - 1]; },
    COUNTIFS: (B, a) => () => { const c = str(B.val(a[1]())), m = /^(>=|<=|<>|>|<|=)?(.*)$/.exec(c), o = m[1] || '='; const y = m[2] !== '' && !isNaN(m[2]) ? +m[2] : m[2]; let n = 0; B.each(a[0](), v => { if (isE(v) || v === undefined) return; if (typeof v !== typeof y) { if (o === '<>') n++; return; } const k = cmp(v, y); if (o === '=' ? k === 0 : o === '>' ? k > 0 : o === '<' ? k < 0 : o === '>=' ? k >= 0 : o === '<=' ? k <= 0 : k !== 0) n++; }); return n; },
    ROUND: V((x, d) => { x = num(x); d = num(d); const p = Math.pow(10, d); return Math.sign(x) * Math.round(Math.abs(x) * p + 1e-9) / p; }),
    POWER: V((x, y) => Math.pow(num(x), num(y))),
    FIND: V((x, s, p) => { const i = str(s).indexOf(str(x), p ? p - 1 : 0); return i < 0 ? ERR : i + 1; }),
    MID: V((s, p, n) => str(s).substr(p - 1, n)), SUBSTITUTE: V((s, a, b) => str(s).split(str(a)).join(str(b))),
    CONCATENATE: V((...x) => x.map(str).join('')),
    ROW: (B, a, P) => { const r = P.r + 1; return () => a.length ? a[0]().r1 + 1 : r; },
    MATCH: (B, a) => () => { const v = B.val(a[0]()); const R = a[1](); const m = a[2] ? num(B.val(a[2]())) : 1; const i = B.find(R, v, m); return isE(i) ? i : i + 1; },
    INDEX: (B, a) => () => { const R = a[0](); let r = num(B.val(a[1]())); if (isE(r)) return r; let c = a[2] ? num(B.val(a[2]())) : 1; if (isE(c)) return c; if (!a[2] && R.r1 === R.r2) { c = r; r = 1; } const rr = R.r1 + (r || 1) - 1, cc = R.c1 + (c || 1) - 1; if (rr > R.r2 || cc > R.c2) return ERR; return { R: 1, S: R.S, r1: rr, r2: rr, c1: cc, c2: cc }; },
    OFFSET: (B, a) => () => { const R = a[0](), p = a.slice(1).map(f => num(B.val(f()))); for (const q of p) if (isE(q)) return q; const r = R.r1 + p[0], c = R.c1 + p[1], h = p[2] || 1, w = p[3] || 1; return { R: 1, S: R.S, r1: r, c1: c, r2: r + h - 1, c2: c + w - 1 }; },
    VLOOKUP: (B, a) => look(B, a, true), HLOOKUP: (B, a) => look(B, a, false),
  };
  root.XLCalc = { Book, isErr: isE, lex };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.XLCalc;
