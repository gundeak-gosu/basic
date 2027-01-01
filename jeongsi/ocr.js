/* 진학사 화면 캡처(사진·녹화)에서 숫자를 읽는다. 모든 처리는 브라우저 안에서만 하고 그림은 저장하지 않는다. */
(function (root) {
  'use strict';
  const V = 'vendor/ocr/'; let worker = null, base = '';
  async function getWorker(tick) {
    if (worker) return worker;
    if (!root.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = V + 'tesseract.min.js'; s.onload = ok; s.onerror = () => no(Error('글자 인식 부품을 불러오지 못했습니다. 인터넷 연결을 확인하세요.')); document.head.appendChild(s); });
    base = new URL(V, location.href).href;
    worker = await root.Tesseract.createWorker('kor', 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.slice(0, -1), logger: m => tick && tick(m) }); return worker;
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  /* ── 진학사 점수 글꼴(일곱 획)을 획 단위로 읽기 ── */
  const SEG = { abcdef: '0', bc: '1', abdeg: '2', abcdg: '3', bcfg: '4', acdfg: '5', cdefg: '6', acdefg: '6', abc: '7', abcf: '7', abcdefg: '8', abcfg: '9', abcdfg: '9' };
  function glyph(B, W, x0, x1, y0, y1) {
    const w = x1 - x0, h = y1 - y0, on = (x, y) => B[y * W + x];
    const H = (r0, r1) => { let n = 0, t = 0; for (let x = Math.round(x0 + w * .35); x < x0 + w * .65; x++) { t++; for (let y = Math.round(y0 + h * r0); y < y0 + h * r1; y++) if (on(x, y)) { n++; break; } } return t && n / t > .6; };
    const Vv = (c0, c1, r0, r1) => { let n = 0, t = 0; for (let y = Math.round(y0 + h * r0); y < y0 + h * r1; y++) { t++; for (let x = Math.round(x0 + w * c0); x < x0 + w * c1; x++) if (on(x, y)) { n++; break; } } return t && n / t > .6; };
    return SEG[(H(0, .17) ? 'a' : '') + (Vv(.68, 1, .2, .4) ? 'b' : '') + (Vv(.68, 1, .62, .82) ? 'c' : '') + (H(.84, 1) ? 'd' : '') + (Vv(0, .32, .62, .82) ? 'e' : '') + (Vv(0, .32, .2, .4) ? 'f' : '') + (H(.4, .6) ? 'g' : '')] || '?';
  }
  /* 한 줄(y0~y1)의 x0 오른쪽에 있는 숫자 묶음들 */
  function segLine(B, W, y0, y1, x0, x1, lh) {
    const g = []; let s = -1;
    for (let x = x0; x <= x1; x++) { let ink = false; if (x < x1) for (let y = y0; y < y1; y++) if (B[y * W + x]) { ink = true; break; } if (ink && s < 0) s = x; else if (!ink && s >= 0) { let a = y1, b = y0; for (let y = y0; y < y1; y++) for (let q = s; q < x; q++) if (B[y * W + q]) { if (y < a) a = y; if (y > b) b = y; } g.push({ x0: s, x1: x, y0: a, y1: b + 1 }); s = -1; } }
    /* 묶음마다 높이를 따로 잰다. 글자보다 훨씬 큰 묶음(칸수 배터리 테두리, 상담 단추)은 버린다 */
    const G = []; for (const q of g) { const e = G[G.length - 1]; if (e && q.x0 - e[e.length - 1].x1 <= lh * 1.15) e.push(q); else G.push([q]); }
    const out = []; for (const e of G) { const H = Math.max(...e.map(q => q.y1 - q.y0)); if (H > lh * 1.4) continue; const full = e.filter(q => q.y1 - q.y0 > H * .8), top = Math.min(...full.map(q => q.y0)), bot = Math.max(...full.map(q => q.y1)); let t = '';
      if (H < lh * .4) t = '-'; else for (const q of e) { const w = q.x1 - q.x0, h = q.y1 - q.y0; t += h < H * .3 && w < H * .35 ? q.y0 > top + H * .7 ? '.' : '?' : h > H * .8 ? w < H * .25 ? '1' : glyph(B, W, q.x0, q.x1, top, bot) : '?'; }
      out.push({ s: t, x0: e[0].x0, x1: e[e.length - 1].x1 }); }
    return out;
  }
  const cuts = (a, b) => a && b && Math.abs(a / b - 1) < .2 ? { first: a, last: b } : { first: null, last: null };
  const num = s => /^\d{2,4}(\.\d+)?$/.test(s) ? +s : null;

  /* ── 화면 한 장 ── */
  async function readFrame(src, w0, h0) {
    const k = Math.min(3, Math.max(.5, 2200 / Math.max(w0, h0))), W = Math.round(w0 * k), H = Math.round(h0 * k), c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
    const im = x.getImageData(0, 0, W, H), d = im.data, F = { title: '', gun: '', mine: null, rows: [], days: [], kr: {}, text: '' };
    /* 파란 제목 띠 */
    let bs = -1, be = -1; for (let y = 0; y < H; y++) { let n = 0; for (let q = 0; q < W; q += 8) { const i = (y * W + q) * 4; if (d[i + 2] > 170 && d[i] < 90 && d[i + 2] - d[i] > 90) n++; } if (n > W / 8 * .6) { if (bs < 0) bs = y; be = y; } else if (bs >= 0 && y - be > 6) { if (be - bs > 30) break; bs = -1; } }
    const wk = await getWorker();
    if (bs >= 0 && be - bs > 30) {
      const th = be - bs, t = canvas(W, th), tx = t.getContext('2d'), ti = tx.createImageData(W, th); for (let i = 0, j = bs * W * 4; i < ti.data.length; i += 4, j += 4) { const v = Math.min(d[j], d[j + 1]) > 170 ? 0 : 255; ti.data[i] = ti.data[i + 1] = ti.data[i + 2] = v; ti.data[i + 3] = 255; } tx.putImageData(ti, 0, 0);
      const bx = boxOf(ti, W, th); if (bx) { F.gun = await gunBox(wk, d, W, bs, bx); tx.fillStyle = '#fff'; tx.fillRect(bx.x0 - 3, 0, bx.x1 - bx.x0 + 6, th); }
      await wk.setParameters({ tessedit_pageseg_mode: '6' }); const r = await wk.recognize(t, {}, { text: true, blocks: true }); const L = []; (r.data.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => L.push(l)))); L.sort((a, b) => b.text.replace(/[^가-힣]/g, '').length - a.text.replace(/[^가-힣]/g, '').length);
      const T = L.filter(l => l.text.replace(/[^가-힣]/g, '').length >= 2).sort((a, b) => a.bbox.y0 - b.bbox.y0).map(l => l.text.trim()).join(' ');
      if (T) F.title = T.replace(/\s+/g, ' ').replace(/[\s_~<>vV8*.-]+$/, '').trim();
    }
    /* 본문: 어두운 글자만 남긴 흑백 그림 */
    const y0 = bs >= 0 ? be + 2 : 0, h = H - y0, B = new Uint8Array(W * h), B2 = new Uint8Array(W * h), t = canvas(W, h), tx = t.getContext('2d'), ti = tx.createImageData(W, h);
    for (let i = 0, j = y0 * W * 4; i < B.length; i++, j += 4) { const l = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2], sat = Math.max(d[j], d[j + 1], d[j + 2]) - Math.min(d[j], d[j + 1], d[j + 2]); B[i] = l < 150 && sat < 70 ? 1 : 0; B2[i] = l < 196 && sat < 60 ? 1 : 0; const v = l < 125 && sat < 70 ? 0 : 255; ti.data[i * 4] = ti.data[i * 4 + 1] = ti.data[i * 4 + 2] = v; ti.data[i * 4 + 3] = 255; } tx.putImageData(ti, 0, 0);
    await wk.setParameters({ tessedit_pageseg_mode: '6' }); const r = await wk.recognize(t, {}, { text: true, blocks: true }); F.text = r.data.text;
    const lines = []; (r.data.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => lines.push(l))));
    const tone = (a, b) => { const q = { b: 0, g: 0, y: 0, n: 0 }; for (let y = a; y < b; y += 2) for (let p = Math.round(W * .05); p < W * .9; p += 9) { const i = ((y + y0) * W + p) * 4, R = d[i], G = d[i + 1], U = d[i + 2]; if (R < 225) continue; q.n++; if (U - R >= 6) q.b++; else if (R - U >= 16) q.y++; else if (G - U >= 3 && G >= R) q.g++; } const m = q.n * .6; return q.b > m ? 'first' : q.y > m ? 'me' : q.g > m ? 'add' : 'out'; };
    const hs = lines.filter(l => /^\D{0,3}\d{1,4}\s?등|^\D{0,3}\d{1,2}\s?\/\s?\d/.test(l.text)).map(l => l.words[0].bbox.y1 - l.words[0].bbox.y0).sort((a, b) => a - b), LH = hs[hs.length >> 1];
    for (const l of lines) {
      const s = l.text.replace(/\s+/g, ' ').trim(), pp = s.match(/\d{1,3}(?:\.\d)?(?=\s?%)/g) || [], kr = /^\D{0,3}([1-9])\s?칸/.exec(s);
      /* 대학별 칸수 합격률 3개년 표 */
      if (kr && /%/.test(s)) { const q = await pctLine(wk, t, W, h, l); if (q) F.kr[kr[1]] = q; continue; }
      if (/^\D{0,4}(?:추가합격|추합|충원)\s?[율률]/.test(s) && pp.length === 3) { F.fill = pp.map(Number); continue; }
      const rk = /^\D{0,3}(\d{1,4})\s?등\s?(\(나)?/.exec(s), dy = /^\D{0,3}(1[0-2]|0?[1-9])\s?\/\s?(\d{1,2})/.exec(s); if (/~/.test(s)) continue; const gap = !rk && !dy && /칸/.test(s) && !/칸\s?(이상|이하|수)/.test(s); if (!rk && !dy && !gap) continue;
      const hw = l.words[0].bbox, lh = LH || hw.y1 - hw.y0, my = (hw.y0 + hw.y1) / 2, a = Math.max(0, Math.round(my - lh * .85)), b = Math.min(h, Math.round(my + lh * .85)), km = /(\d)\s?칸/.exec(s); let kx = 0; for (const q of l.words) if (/칸/.test(q.text)) kx = q.bbox.x1;
      const pct = /%/.test(s); let kan = km ? +km[1] : null; if (kan === null || !kx) { /* 칸 숫자만 다시 */ const p = pct ? null : await kanAt(wk, t, W, h, a, b, hw.x1, lh); if (p) { kan = p.kan; kx = p.x1; } }
      const sg = m => segLine(m, W, a, b, kx ? kx + Math.round(lh * .6) : Math.round(W * .32), Math.round(W * .97), lh).map(q => q.s), OKN = /^(?=.{3})\d{1,4}(\.\d+)?$/, good = q => q.filter(v => OKN.test(v)).length, trim = q => { while (q.length && !OKN.test(q[0]) && q[0] !== '-') q.shift(); return q; }, s1 = trim(sg(B)), s2 = trim(sg(B2)), g1 = good(s1), g2 = good(s2);
      /* 해상도가 낮으면 획이 흐려진다. 진하게·연하게 두 번 읽어 더 온전한 쪽을 쓰고, 둘 다 온전한데 서로 다르면 버린다 */
      const seg = g1 && g1 === g2 && s1.join() !== s2.join() ? s1.map((v, i) => v === s2[i] ? v : '?') : g2 > g1 ? s2 : s1;
      if (gap) { const c = num(seg[0] || ''); if (kan && c !== null) F.rows.push({ r: 0, kan, sc: c, zone: tone(a, b) }); continue; }
      if (rk) { const o = { r: +rk[1], kan, sc: num(seg[0] || ''), zone: tone(a, b) }; if (rk[2] || o.zone === 'me') F.mine = o; else if (o.r > 0) F.rows.push(o); }
      else { const D = String(+dy[1]).padStart(2, '0') + '/' + String(+dy[2]).padStart(2, '0'); if (pct) { const n = s.slice(dy.index + dy[0].length).replace(/^\s*\(.?\)?/, '').match(/\d+(?:\.\d+)?/g); if (n) F.days.push({ d: D, total: +n[0] }); } else if (kan || num(seg[0] || '')) F.days.push({ d: D, kan, zone: tone(a, b), ...cuts(num(seg[0] || ''), num(seg[2] || '')) }); }
    }
    /* 등수 글자만 못 읽은 줄은 바로 위아래 등수 사이일 때만 채운다 */
    F.rows = F.rows.map((x, i, A) => x.r ? x : A[i - 1] && A[i + 1] && A[i - 1].r && A[i + 1].r === A[i - 1].r + 2 ? { ...x, r: A[i - 1].r + 1 } : null).filter(Boolean);
    return F;
  }
  function boxOf(im, W, h) { /* 글자보다 빽빽한 정사각형을 왼쪽부터 찾는다 */
    const D = im.data, col = x => { let n = 0; for (let y = 2; y < h - 2; y++) if (!D[(y * W + x) * 4]) n++; return n; }; let s = -1;
    for (let x = 0; x < W * .8; x++) { const n = col(x); if (n && s < 0) s = x; else if (!n && s >= 0) { const w = x - s; if (w > h * .16 && w < h * .7) { let y0 = h, y1 = 0, c = 0; for (let y = 2; y < h - 2; y++) for (let q = s; q < x; q++) if (!D[(y * W + q) * 4]) { c++; if (y < y0) y0 = y; if (y > y1) y1 = y; } const g = y1 - y0 + 1; if (g > w * .8 && g < w * 1.25 && c / (w * g) > .58) return { x0: s, x1: x, y0, y1: y1 + 1 }; return null; } if (w >= h * .7) return null; s = -1; } }
    return null;
  }
  async function gunBox(wk, d, W, bs, b) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, m = Math.max(3, Math.round(h * .13)), iw = w - 2 * m, ih = h - 2 * m; if (iw < 8 || ih < 8) return ''; const t = canvas(iw, ih), tx = t.getContext('2d'), im = tx.createImageData(iw, ih); for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const i = ((bs + b.y0 + m + y) * W + b.x0 + m + x) * 4, o = (y * iw + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = (d[i] + d[i + 1]) / 2; im.data[o + 3] = 255; } tx.putImageData(im, 0, 0);
    const s = 64 / ih, c = canvas(Math.round(iw * s) * 3 + 120, 130), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; for (let i = 0; i < 3; i++) x.drawImage(t, 30 + i * (iw * s + 20), 33, iw * s, ih * s);
    await wk.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '가나다' }); const r = await wk.recognize(c, {}, { text: true }); await wk.setParameters({ tessedit_char_whitelist: '' }); const q = r.data.text.match(/[가나다]/g); return q ? mode(q) : '';
  }
  /* 합격률 줄은 오른쪽 세 칸만 크게 키워 숫자 전용으로 다시 읽는다 */
  async function pctLine(wk, t, W, h, l) {
    const lh = l.words[0].bbox.y1 - l.words[0].bbox.y0, g = []; for (const q of l.words) { const b = q.bbox, e = g[g.length - 1]; if (e && b.x0 - e.bbox.x1 < lh * 1.2) { e.text += q.text; e.bbox = { x0: e.bbox.x0, x1: b.x1, y0: Math.min(e.bbox.y0, b.y0), y1: Math.max(e.bbox.y1, b.y1) }; } else g.push({ text: q.text, bbox: b }); } const w = g.filter(q => /%/.test(q.text)).slice(-3); if (w.length < 3) return null; const o = []; await wk.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.%' });
    for (const q of w) { const a = q.bbox, p = Math.round(lh * .5), cw = a.x1 - a.x0 + 2 * p, ch = a.y1 - a.y0 + 2 * p, v = [], m0 = /^(\d{1,2}\.\d|\d{1,3})\s?%$/.exec(q.text); if (m0 && +m0[1] <= 100) v.push(m0[1]); for (const s of [1, 1.6, 2.2]) { const c = canvas(cw * s, ch * s), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(t, a.x0 - p, Math.max(0, a.y0 - p), cw, ch, 0, 0, cw * s, ch * s); const r = await wk.recognize(c, {}, { text: true }), m = /(\d{1,3}(?:\.\d)?)\s?%/.exec(r.data.text); if (m && +m[1] <= 100) v.push(m[1]); } const b = mode(v); if (!b || v.filter(z => z === b).length < 2) { o.push(null); continue; } o.push(+b); }
    await wk.setParameters({ tessedit_char_whitelist: '' }); return o.some(x => x !== null) ? o : null;
  }
  async function kanAt(wk, t, W, h, a, b, x0, lh) {
    const w = Math.round(W * .45) - x0; if (w < 40) return null; const s = 2, c = canvas(w * s, (b - a) * s + 40), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(t, x0 + 4, a, w, b - a, 0, 20, w * s, (b - a) * s); await wk.setParameters({ tessedit_pageseg_mode: '7' }); const r = await wk.recognize(c, {}, { text: true, blocks: true }); let o = null; (r.data.blocks || []).forEach(B => B.paragraphs.forEach(p => p.lines.forEach(l => l.words.forEach((q, i) => { const m = /(\d)\s?칸/.exec((i ? l.words[i - 1].text : '') + q.text); if (m && /칸/.test(q.text)) o = { kan: +m[1], x1: x0 + Math.round(q.bbox.x1 / s) }; })))); return o;
  }

  /* ── 사진·녹화 → 화면들 ── */
  const small = (src, w, h) => { const c = canvas(64, 64), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data, o = new Uint8Array(4096); for (let i = 0; i < 4096; i++) o[i] = d[i * 4 + 1]; return o; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < 4096; i++) if (Math.abs(a[i] - b[i]) > 12) n++; return n / 4096; };
  async function* frames(file, stat) {
    if (/^video\//.test(file.type) || /\.(mp4|mov|webm|mkv)$/i.test(file.name || '')) {
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; const url = URL.createObjectURL(file); v.src = url;
      try {
        await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(Error('이 브라우저가 못 여는 동영상 형식입니다. 크롬에서 열거나 화면 캡처 사진으로 올려 주세요.')); setTimeout(() => no(Error('동영상을 여는 데 너무 오래 걸립니다.')), 30000); });
        const seek = t => new Promise(ok => { const k = setTimeout(ok, 4000); v.onseeked = () => { clearTimeout(k); ok(); }; v.currentTime = t; });
        if (!isFinite(v.duration)) { await seek(1e7); } const D = isFinite(v.duration) ? v.duration : v.currentTime; let last = null, n = 0; const step = Math.max(.5, D / 240);
        for (let t = 0; t < D && n < 90; t += step) { await seek(Math.min(t + .05, Math.max(0, D - .05))); const s = small(v, v.videoWidth, v.videoHeight); if (last && diff(last, s) < .012) continue; last = s; n++; stat && stat(t / D); yield [v, v.videoWidth, v.videoHeight]; }
      } finally { URL.revokeObjectURL(url); v.removeAttribute('src'); }
    } else { let b; try { b = await createImageBitmap(file); } catch (e) { throw Error('사진으로 열 수 없는 파일입니다.'); } stat && stat(0); yield [b, b.width, b.height]; b.close(); }
  }

  /* ── 여러 화면을 학과별로 합치기 ── */
  const nt = s => s.replace(/[^가-힣A-Za-z0-9]/g, '');
  const jamo = s => [...s].map(c => { const k = c.charCodeAt(0) - 44032; return k >= 0 && k < 11172 ? String.fromCharCode(4352 + Math.floor(k / 588), 4449 + Math.floor(k % 588 / 28)) + (k % 28 ? String.fromCharCode(4519 + k % 28) : '') : c.toUpperCase(); }).join('');
  const gram = s => { const o = {}; for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); o[g] = (o[g] || 0) + 1; } return o; };
  const sim = (a, b) => { if (!a || !b) return 0; a = jamo(a); b = jamo(b); const A = gram(a), B = gram(b); let n = 0; for (const g in A) if (B[g]) n += Math.min(A[g], B[g]); return 2 * n / Math.max(1, a.length + b.length - 2); };
  function merge(list) {
    const G = []; let cur = null; const sc = g => mode(g.mine.map(m => m.sc)); list = list.filter(f => nt(f.title).length >= 5).concat(list.filter(f => nt(f.title).length < 5));
    for (const f of list) { const t = nt(f.title); if (t.length >= 5) { cur = G.find(g => sim(g.key, t) > .72) || null; if (!cur) G.push(cur = { key: t, titles: {}, guns: {}, rows: {}, days: {}, mine: [], kr: {}, text: '', n: 0, t: 0 }); cur.titles[f.title] = (cur.titles[f.title] || 0) + 1; if (f.gun) cur.guns[f.gun] = (cur.guns[f.gun] || 0) + 1; } else { const c = f.mine && f.mine.sc ? G.filter(g => sc(g) === f.mine.sc) : []; cur = c.length === 1 ? c[0] : null; } if (!cur) { if (!f.mine && !f.rows.length && !f.days.length && !f.seats) continue; G.push(cur = { key: '', titles: {}, guns: {}, rows: {}, days: {}, mine: [], kr: {}, text: '', n: 0, t: 0 }); }
      cur.n++; cur.t = Math.max(cur.t, f.t || 0); for (const k in f.kr) (cur.kr[k] = cur.kr[k] || []).push(f.kr[k].join()); if (f.fill) cur.fill = f.fill; if (f.mine) cur.mine.push(f.mine); for (const r of f.rows) { (cur.rows[r.r] = cur.rows[r.r] || []).push(r); } for (const q of f.days) { const z = cur.days[q.d] = cur.days[q.d] || {}; for (const k in q) if (q[k] !== null && q[k] !== undefined) (z[k] = z[k] || []).push(q[k]); } cur.text += '\n' + f.text; }
    return G.map(sum).filter(g => g.found);
  }
  const mode = a => { const c = {}; let b = null; for (const x of a) if (x !== null && x !== undefined) { c[x] = (c[x] || 0) + 1; if (b === null || c[x] > c[b]) b = x; } return b; };
  function sum(g) {
    const o = { title: mode(Object.keys(g.titles).flatMap(t => Array(g.titles[t]).fill(t))) || '', gun: Object.keys(g.guns).sort((a, b) => g.guns[b] - g.guns[a])[0] || '', j: {}, days: {}, n: g.n, t: g.t, kr: null }, j = o.j; for (const k in g.kr) (o.kr = o.kr || {})[k] = mode(g.kr[k]).split(',').map(x => x === '' ? null : +x); if (o.kr) { /* 칸이 높을수록 합격률도 높아야 한다. 어긋난 숫자는 버린다 */ for (const k in o.kr) o.kr[k] = o.kr[k].map((x, i) => x !== null && Object.keys(o.kr).some(q => o.kr[q][i] !== null && (+q > +k && o.kr[q][i] < x - 15 || +q < +k && o.kr[q][i] > x + 15)) ? null : x); } if (g.fill) j.fill = g.fill;
    if (g.mine.length) { j.rank = mode(g.mine.map(m => m.r)); j.kan = mode(g.mine.map(m => m.kan)); j.sc = mode(g.mine.map(m => m.sc)); }
    const R = {}; for (const r in g.rows) R[r] = { kan: mode(g.rows[r].map(x => x.kan)), zone: mode(g.rows[r].map(x => x.zone)), sc: mode(g.rows[r].map(x => x.sc)) };
    /* 배경색이 바뀌는 등수 = 최초합·최종합 끝 */
    const ks = Object.keys(R).map(Number).sort((a, b) => a - b), edge = z => { let v = null; for (const k of ks) if (R[k].zone === z && R[k + 1] && R[k + 1].zone !== z && (z !== 'first' || R[k + 1].zone !== 'me')) v = k; return v; };
    const f = edge('first'), l = edge('add'); if (f) j.first = f; if (l) { j.last = l; if (R[l].sc) j.cut = R[l].sc; }
    /* 같은 칸 안에서 내 순서 (같은 칸의 위아래 경계가 다 보일 때만) */
    if (j.kan && j.rank) { let a = j.rank, b = j.rank; const same = k => k === +j.rank || R[k] && R[k].kan === +j.kan; while (same(a - 1)) a--; while (same(b + 1)) b++; if ((a === 1 || R[a - 1] && R[a - 1].kan) && R[b + 1] && R[b + 1].kan) { j.kanIdx = j.rank - a + 1; j.kanN = b - a + 1; } }
    const ds = Object.keys(g.days).sort(); for (const d of ds) { const z = g.days[d], q = {}; for (const k in z) { const v = mode(z[k]); q[k] = k === 'zone' ? v : +v; } o.days[d] = q; }
    const wd = ds.filter(d => o.days[d].last || o.days[d].kan), ld = wd[wd.length - 1]; if (ld) { const q = o.days[ld]; o.at = ld; if (q.kan && !j.kan) j.kan = q.kan; if (q.last) j.cut = q.last; if (q.zone && q.zone !== 'me') j.res = { first: '최초합격', add: '추가합격', out: '불합격' }[q.zone]; } const td = ds.filter(d => o.days[d].total).pop(); if (td) { j.total = o.days[td].total; o.at = o.at && o.at > td ? o.at : td; }
    const s = g.text.replace(/,/g, ''), lab = (re, mx) => { const m = re.exec(s); return m && +m[1] > 0 && +m[1] <= mx ? +m[1] : undefined; }; const seats = lab(/모집\s?(?:인원|정원)[^\d\n]{0,12}(\d{1,3})\s?명?/, 400); if (seats) j.seats = seats; if (wd.length > 1) { const T = wd.filter(d => o.days[d].last).map(d => [d, o.days[d].last]); if (T.length > 1) o.tr = T; }
    for (const k in j) if (j[k] === null || j[k] === undefined || j[k] === '') delete j[k]; else if (k !== 'res' && k !== 'fill') j[k] = +j[k];
    o.found = Object.keys(j).length > 0 || ds.length > 0 || !!o.kr; return o;
  }

  /* ── 읽은 제목을 분석기 학과와 잇기: 이름이 비슷하고 내 환산점수까지 같으면 확실 ── */
  const U = s => s.replace(/국립|대학교|대학|대$/g, ''); const DP = s => nt(s.replace(/학과|학부|전공|계열|대학|캠퍼스/g, ''));
  function match(rows, g) {
    const t = g.title, i = t.search(/대(?:학교)?\s*[\[(\[]|대\s/), un = U((i > 0 ? t.slice(0, i + 1) : t.slice(0, 6)).replace(/[^가-힣]/g, '')), rest = i > 0 ? t.slice(i + 1).replace(/^학교/, '') : t, c = /^\s*[\[(\[]\s*([가-힣]{1,6})\s*[\])\]]/.exec(rest), camp = c ? c[1] : '', m3 = c ? rest.slice(c[0].length) : rest, dep = nt(camp + m3), dep2 = nt(m3);
    const L = []; for (const o of rows) { const ou = U(o.uni.split('(')[0]), us = ou === un ? 1 : ou && un && (ou.includes(un) || un.endsWith(ou)) && Math.min(ou.length, un.length) > 1 ? .9 : sim(ou, un); if (us < .45) continue; const d = nt(o.dep), ds = Math.max(sim(d, dep), sim(d, dep2), sim(DP(o.dep), DP(m3)), dep2 && d.includes(DP(m3)) && DP(m3).length > 1 ? .75 : 0); const tk = o.dep.split(/[()\s]+/).map(nt).filter(x => x.length > 2), all = tk.length > 1 && tk.every(x => dep2.includes(x)) ? .15 : 0; const sc = g.j.sc && o.score ? Math.abs(o.score - g.j.sc) < .03 ? .35 : -.25 : 0, gs = g.gun && '가나다'.includes(o.gun) ? g.gun === o.gun ? .1 : -.12 : 0, ct = g.j.cut && o.sHi > o.sLo ? Math.abs(g.j.cut - o.sMid) < (o.sHi - o.sLo) * .8 ? .06 : -.15 : 0, cs = camp && (o.city === camp || o.uni.includes(camp) || o.dep.includes(camp)) ? .08 : 0; L.push({ o, s: us * .35 + ds * .65 + all + sc + gs + cs + ct, same: sc > 0, us, ds }); }
    L.sort((a, b) => b.s - a.s); const a = L[0], b = L[1]; return { list: L.slice(0, 8), sure: !!a && a.us >= .7 && (a.same && a.ds > .45 || a.ds > .7 && !(g.j.sc && !a.same)) && (!b || a.s - b.s > .04) };
  }
  /* 모집인원 표(이월 공지 등) 사진: 학과 이름이 든 줄의 마지막 숫자 */
  function seatTable(text, rows) {
    const L = text.split('\n').map(s => ({ t: nt(s), g: (/^\s*[|\[(]*\s*([가나다])\s*군?[\s|]/.exec(s) || [])[1] || '', n: (s.replace(/,/g, '').match(/(?<![\d.])\d{1,3}(?![\d.%])/g) || []).map(Number) })).filter(x => x.t && x.n.length); const out = [];
    /* 한 줄은 이름이 가장 길게 맞는 학과 하나로만: '건축공학과' 줄이 건축학과로 새지 않게 */
    const nm = rows.map(o => { const f = nt(o.dep.replace(/\(.*\)/, '')); return { o, f, d: DP(f) || f }; });
    for (const x of L) { const c = nm.map(q => ({ o: q.o, w: x.t.includes(q.f) ? q.f.length + 10 : q.d.length > 2 && x.t.includes(q.d) ? q.d.length : 0 })).filter(q => q.w && !(x.g && q.o.gun.length === 1 && q.o.gun !== x.g)), m = Math.max(0, ...c.map(q => q.w)); for (const q of c) if (q.w === m && !out.some(y => y.id === q.o.id)) out.push({ id: q.o.id, n: x.n[x.n.length - 1], gun: x.g }); }
    return out;
  }
  /* 파일 이름에 찍힌 날짜(Screenshot_20261230_…)가 있으면 그것이 찍은 날이다 */
  const fileTime = f => { const m = /(20\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?([0-3]\d)/.exec(f.name || ''), t = m ? new Date(+m[1], m[2] - 1, +m[3], 12).getTime() : 0; return t || f.lastModified || Date.now(); };
  /* 인원표는 칸막이 선을 지우고 읽는다 */
  async function readTable(files, stat) {
    const out = [], wk = await getWorker(); let i = 0;
    for (const f of files) { stat && stat(i++, files.length); for await (const [s, w0, h0] of frames(f)) { const k = Math.min(3, Math.max(.5, 2200 / Math.max(w0, h0))), W = Math.round(w0 * k), H = Math.round(h0 * k), c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H); const im = x.getImageData(0, 0, W, H), d = im.data, B = new Uint8Array(W * H); for (let q = 0; q < B.length; q++) { const j = q * 4; B[q] = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2] < 170 ? 1 : 0; }
      const E = new Uint8Array(W * H), run = (n, at, L) => { let s = -1; for (let q = 0; q <= n; q++) { const on = q < n && B[at(q)]; if (on && s < 0) s = q; else if (!on && s >= 0) { if (q - s > L) for (let z = s; z < q; z++) E[at(z)] = 1; s = -1; } } }; for (let y = 0; y < H; y++) run(W, q => y * W + q, W * .06); for (let q = 0; q < W; q++) run(H, y => y * W + q, H * .05);
      for (let q = 0; q < B.length; q++) { const v = B[q] && !E[q] ? 0 : 255; d[q * 4] = d[q * 4 + 1] = d[q * 4 + 2] = v; d[q * 4 + 3] = 255; } x.putImageData(im, 0, 0); await wk.setParameters({ tessedit_pageseg_mode: '6' }); out.push((await wk.recognize(c, {}, { text: true })).data.text); } }
    return out.join('\n');
  }
  async function readAll(files, stat) {
    const fs = [], err = []; let i = 0;
    for (const f of files) { i++; try { for await (const [s, w, h] of frames(f, p => stat && stat(i, files.length, p, fs.length))) { const q = await readFrame(s, w, h); q.t = fileTime(f); fs.push(q); stat && stat(i, files.length, null, fs.length); } } catch (e) { err.push({ name: f.name || '파일', m: e.message || String(e) }); } }
    return { groups: merge(fs), frames: fs.length, text: fs.map(f => f.title + '\n' + f.text).join('\n'), err };
  }
  /* PC에서 진학사 창을 공유해 두고, 화면이 바뀔 때마다 한 장씩 읽는다. 멈추면 그때까지 읽은 것을 합친다 */
  async function live(stat) {
    const m = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }), v = document.createElement('video'); v.muted = true; v.srcObject = m; await v.play();
    const fs = [], q = [], err = []; let last = null, prev = null, on = true, busy = Promise.resolve(); const end = () => { on = false; m.getTracks().forEach(t => t.stop()); };
    const tick = () => { if (!on || !v.videoWidth) return; const s = small(v, v.videoWidth, v.videoHeight), calm = prev && diff(prev, s) < .004; prev = s; if (!calm || last && diff(last, s) < .012 || q.length > 12) return; last = s; const c = canvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); q.push(c); stat(fs.length, q.length); busy = busy.then(async () => { const c = q[0]; try { const f = await readFrame(c, c.width, c.height); f.t = Date.now(); fs.push(f); } catch (e) { err.push({ name: '화면', m: e.message }); } q.shift(); stat(fs.length, q.length, fs[fs.length - 1]); }); };
    const iv = setInterval(tick, 350); const done = new Promise(ok => { const fin = async () => { clearInterval(iv); end(); await busy; ok({ groups: merge(fs), frames: fs.length, text: '', err }); }; m.getVideoTracks()[0].addEventListener('ended', fin, { once: true }); done0 = fin; }); return { stop: () => done0(), done };
  }
  let done0 = null;
  root.JSOcr = { live, readTable, canLive: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia), readAll, readFrame, merge, match, seatTable, sim };
})(window);
