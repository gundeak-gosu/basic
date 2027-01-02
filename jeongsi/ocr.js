/* 진학사 화면 캡처(사진·녹화)에서 숫자를 읽는다. 모든 처리는 브라우저 안에서만 하고 그림은 저장하지 않는다. */
(function (root) {
  'use strict';
  const V = 'vendor/ocr/'; let worker = null, base = '', lib = null;
  const mk = () => root.Tesseract.createWorker('kor', 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.slice(0, -1) });
  async function getWorker() {
    if (!root.Tesseract) await (lib = lib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = V + 'tesseract.min.js'; s.onload = ok; s.onerror = () => { lib = null; no(Error('글자 인식 부품을 불러오지 못했습니다. 인터넷 연결을 확인하세요.')); }; document.head.appendChild(s); }));
    base = new URL(V, location.href).href; try { return await (worker = worker || mk()); } catch (e) { worker = null; throw e; }
  }
  /* 동영상은 여러 장면을 동시에 읽는다: 장면마다 판독기를 하나씩 빌려 쓰고 돌려준다 */
  const MOB = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || /Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1, SLOTS = MOB ? ((navigator.deviceMemory || 4) >= 8 && (navigator.hardwareConcurrency || 2) >= 6 ? 2 : 1) : Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), idle = [], wait = []; let made = 0;
  async function borrow() { if (idle.length) return idle.pop(); if (made < SLOTS) { const n = made++; try { const first = await getWorker(); return n ? await mk() : first; } catch (e) { made--; if (!made) throw e; } } return new Promise(ok => wait.push(ok)); }
  const giveBack = w => wait.length ? wait.shift()(w) : idle.push(w);
  /* 한 장면이 90초 넘게 안 끝나면 그 판독기는 죽은 것으로 보고 버린 뒤 새로 만든다 */
  async function drop(w) { made--; worker = null; try { w.terminate(); } catch (e) { /* 이미 죽음 */ } if (wait.length) { const ok = wait.shift(); borrow().then(ok, () => {}); } }
  const LIMIT = 90000, late = (p, ms) => { let k; return Promise.race([p, new Promise((_, no) => { k = setTimeout(() => no(Object.assign(Error('늦음'), { late: 1 })), ms); })]).finally(() => clearTimeout(k)); };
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
  const OKN = /^(?=.{3})\d{1,4}(\.\d+)?$/, TH = [150, 164, 176, 188, 198, 208];
  /* PC 녹화용: 획이 얇고 흐리므로 진하기 여섯 단계로 읽어 같은 자리의 온전한 값끼리 다수결. 표가 갈리면 버린다 */
  function segPC(at, W, y0, y1, x0, x1, u) {
    const C = []; for (const th of TH) { const B = at(th), g = []; let s = -1;
      for (let x = x0; x <= x1; x++) { let ink = false; if (x < x1) for (let y = y0; y < y1; y++) if (B[y * W + x]) { ink = true; break; } if (ink && s < 0) s = x; else if (!ink && s >= 0) { let a = y1, b = y0; for (let y = y0; y < y1; y++) for (let q = s; q < x; q++) if (B[y * W + q]) { if (y < a) a = y; if (y > b) b = y; } g.push({ x0: s, x1: x, y0: a, y1: b + 1 }); s = -1; } }
      const G = []; for (const q of g) { const e = G[G.length - 1]; if (e && q.x0 - e[e.length - 1].x1 <= u) e.push(q); else G.push([q]); }
      for (const e of G) { const hs = e.map(q => q.y1 - q.y0), mx = Math.max(...hs), big = hs.filter(h => h > mx * .5).sort((a, b) => a - b), H = big[big.length >> 1]; if (H < u * .5 || H > u * 1.3 || e.length < 3) continue; const f = e.filter(q => Math.abs(q.y1 - q.y0 - H) < H * .15); if (!f.length) continue; const top = Math.min(...f.map(q => q.y0)), bot = Math.max(...f.map(q => q.y1)); let t = '';
        for (const q of e) { const w = q.x1 - q.x0, h = q.y1 - q.y0; t += h < H * .45 && w < H * .45 && q.y0 > top + H * .5 ? '.' : Math.abs(h - H) > H * .2 ? '?' : w < H * .36 ? '1' : glyph(B, W, q.x0, q.x1, top, bot); }
        t = t.replace(/^\?+|\?+$/g, ''); if (OKN.test(t)) { const x = (e[0].x0 + e[e.length - 1].x1) / 2, c = C.find(c => Math.abs(c.x - x) < u * 1.6); if (c) c.v.push(t); else C.push({ x, v: [t] }); } } }
    return C.sort((a, b) => a.x - b.x).map(c => { const m = mode(c.v), k = c.v.filter(v => v === m).length; return { x: c.x / W, s: k * 2 > c.v.length ? m : '?' }; });
  }
  /* 배터리의 파란 막대 길이로 칸수 세기 (아홉 칸 중 몇 칸이 찼나) */
  function fillKan(d, W, y0, a, b) {
    const need = (b - a) * .25; let s = -1, run = null; for (let x = Math.round(W * .1); x < W * .5; x++) { let n = 0; for (let y = a; y < b; y++) { const i = ((y + y0) * W + x) * 4; if (d[i + 2] > 170 && d[i] < 135 && d[i + 2] - d[i] > 75) n++; } if (n >= need) { if (s < 0) s = x; } else if (s >= 0) { if (!run && x - s > W * .002) { run = [s, x]; } s = -1; if (run) break; } }
    if (!run) return null; /* 글자 둘레의 흰 띠가 막대를 끊으므로 맨 윗줄에서 끝을 다시 잰다 */ let end = run[1]; for (let y = a; y < b; y++) { let x = run[0] + 2, g = 0; if (!((d[((y + y0) * W + x) * 4 + 2] - d[((y + y0) * W + x) * 4]) > 75)) continue; while (x < W * .5) { const i = ((y + y0) * W + x) * 4; if (d[i + 2] > 170 && d[i] < 135 && d[i + 2] - d[i] > 75) { g = 0; if (x > end) end = x; } else if (++g > 2) break; x++; } }
    return { x0: run[0], n: (end + 1 - run[0]) / W, x1: run[0] + W * .037 };
  }
  const cuts = (a, b) => a && b && Math.abs(a / b - 1) < .2 ? { first: a, last: b } : { first: null, last: null };
  const num = s => /^\d{2,4}(\.\d+)?$/.test(s) ? +s : null;

  /* ── 화면 한 장 ── */
  const blueAt = (d, i) => d[i + 2] > 170 && d[i] < 90 && d[i + 2] - d[i] > 90;
  /* PC 화면: 위쪽 브라우저 창과 양옆 빈 곳을 잘라 내고 내용이 있는 가운데만 남긴다 (태블릿처럼 내용이 꽉 차면 그대로) */
  function focus(src, w, h) {
    const k = Math.min(1, 1400 / w), W = Math.round(w * k), H = Math.round(h * k), c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data;
    let y0 = -1, y1 = -1, l = W, r = 0; for (let y = 0; y < H; y++) { let n = 0, a = W, b = 0; for (let q = 0; q < W; q += 4) if (blueAt(d, (y * W + q) * 4)) { n++; if (q < a) a = q; b = q; } if (n > W / 4 * .6) { if (y0 < 0) y0 = y; y1 = y; if (a < l) l = a; if (b > r) r = b; } else if (y0 >= 0 && y - y1 > 4) { if (y1 - y0 > 12) break; y0 = -1; l = W; r = 0; } }
    if (y0 < 0 || y1 - y0 < 12) return null; const bw = r - l, from = y1 + Math.round(bw * .05); if (from > H - 40) return null;
    const ink = new Uint8Array(W); for (let q = l; q < r; q++) { let n = 0; for (let y = from; y < H; y++) { const i = (y * W + q) * 4; if (d[i] + d[i + 1] + d[i + 2] < 714) n++; } ink[q] = n > 2 ? 1 : 0; }
    const win = Math.round(bw * .06); let n = 0, x0 = -1; for (let q = l; q < r; q++) { n += ink[q]; if (q - win >= l) n -= ink[q - win]; if (q - l >= win && n > win * .35) { x0 = q - win; while (x0 < q && !ink[x0]) x0++; break; } }
    if (x0 < 0) return null; const m = Math.min(x0 - l, bw * .3); if (m < bw * .12) return null; const pad = bw * .025, a = Math.max(0, l + m - pad), b = Math.min(W, r - m + pad); return { x: a / k, y: y0 / k, w: (b - a) / k, h: (H - y0) / k };
  }
  /* 파란 밑줄이 그어진 탭: 0 모의지원 1 합격예측 2 예측변동 3 실제합격자 4 성적산출 5 입시결과 */
  function tabOf(d, W, H, y0, y1) {
    for (let y = y0; y < Math.min(H, y1); y++) { let s = -1; for (let q = 0; q <= W; q++) { const i = (y * W + q) * 4, on = q < W && d[i + 2] > 170 && d[i] < 150 && d[i + 2] - d[i] > 65; if (on && s < 0) s = q; else if (!on && s >= 0) { const n = q - s; if (n > W * .12 && n < W * .19) { const t = Math.round(((s + q) / 2 - W / 2) / n + 2.5); if (t >= 0 && t < 6) return t; } s = -1; } } } return -1;
  }
  async function readFrame(src0, w1, h1, pv) {
    let src = src0, w0 = w1, h0 = h1; const fc = focus(src0, w1, h1) || pv && pv.fc && pv.w === w1 && pv.h === h1 && pv.fc || null; /* 제목 띠가 잠깐 안 보이는 장면은 바로 앞 장면의 자리를 쓴다 */ if (fc) { w0 = Math.round(fc.w); h0 = Math.round(fc.h); src = canvas(w0, h0); src.getContext('2d').drawImage(src0, fc.x, fc.y, fc.w, fc.h, 0, 0, w0, h0); }
    const k = Math.min(3, Math.max(.5, 2200 / Math.max(w0, h0))), W = Math.round(w0 * k), H = Math.round(h0 * k), c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
    const im = x.getImageData(0, 0, W, H), d = im.data, F = { title: '', gun: '', mine: null, rows: [], days: [], kr: {}, text: '' };
    /* 파란 제목 띠 */
    let bs = -1, be = -1; for (let y = 0; y < H; y++) { let n = 0; for (let q = 0; q < W; q += 8) { const i = (y * W + q) * 4; if (d[i + 2] > 170 && d[i] < 90 && d[i + 2] - d[i] > 90) n++; } if (n > W / 8 * .6) { if (bs < 0) bs = y; be = y; } else if (bs >= 0 && y - be > 6) { if (be - bs > 30) break; bs = -1; } }
    const tall = be - bs > W * .1; if (root.__od) F.dbg = []; F.tab = bs >= 0 ? tabOf(d, W, H, be + 8, be + W * (tall ? .2 : .09)) : fc ? tabOf(d, W, H, 8, W * .2) : -1; if (F.tab < 0 && bs < 0 && pv) F.tab = pv.tab; F.pc = !!fc; if (pv) { pv.fc = fc; pv.w = w1; pv.h = h1; pv.tab = F.tab; }
    const wk = await borrow(); try { const q = await late(readBody(wk, fc, c, x, d, F, W, H, bs, be, tall), root.__late || LIMIT); giveBack(wk); return q; } catch (e) { if (e.late) { drop(wk); return F; } giveBack(wk); throw e; }
  }
  async function readBody(wk, fc, c, x, d, F, W, H, bs, be, tall) {
    if (bs >= 0 && be - bs > 30) {
      const th = be - bs, t = canvas(W, th), tx = t.getContext('2d'), ti = tx.createImageData(W, th); for (let i = 0, j = bs * W * 4; i < ti.data.length; i += 4, j += 4) { const v = Math.min(d[j], d[j + 1]) > 170 ? 0 : 255; ti.data[i] = ti.data[i + 1] = ti.data[i + 2] = v; ti.data[i + 3] = 255; } tx.putImageData(ti, 0, 0);
      const bx = boxOf(ti, W, th); if (bx) { F.gun = await gunBox(wk, d, W, bs, bx); tx.fillStyle = '#fff'; tx.fillRect(bx.x0 - 3, 0, bx.x1 - bx.x0 + 6, th); }
      await wk.setParameters({ tessedit_pageseg_mode: '6' }); const r = await wk.recognize(t, {}, { text: true, blocks: true }); const L = []; (r.data.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => L.push(l)))); L.sort((a, b) => b.text.replace(/[^가-힣]/g, '').length - a.text.replace(/[^가-힣]/g, '').length);
      const lh0 = l => l.bbox.y1 - l.bbox.y0, _st = tall && L.forEach(l => { const m = /^\D{0,3}(\d{1,3})\s+\d{1,2}\.\d{1,2}\s+\d{1,5}\s+\d{1,5}\D{0,3}$/.exec(l.text.replace(/,/g, '').trim()); if (m) F.hs = +m[1]; window.__hd && console.log('머리', l.text.trim()); }), big = tall ? Math.max(...L.filter(l => l.text.replace(/[^가-힣]/g, '').length >= 4).map(lh0)) * .8 : 0, T = L.filter(l => l.text.replace(/[^가-힣]/g, '').length >= 2 && lh0(l) >= big).sort((a, b) => a.bbox.y0 - b.bbox.y0).map(l => l.text.trim()).join(' ');
      if (T) F.title = T.replace(/\s+/g, ' ').replace(/[\s_~<>vV8*.-]+$/, '').trim();
    }
    let nk = 0; if (F.tab === 0 || F.tab > 2) return F; /* 모의지원·실제합격자 탭의 등수는 합격예측 등수와 다르므로 쓰지 않는다 */
    /* 본문: 어두운 글자만 남긴 흑백 그림 */
    const y0 = bs >= 0 ? be + 2 : 0, h = H - y0, B = new Uint8Array(W * h), B2 = new Uint8Array(W * h), t = canvas(W, h), tx = t.getContext('2d'), ti = tx.createImageData(W, h);
    for (let i = 0, j = y0 * W * 4; i < B.length; i++, j += 4) { const l = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2], sat = Math.max(d[j], d[j + 1], d[j + 2]) - Math.min(d[j], d[j + 1], d[j + 2]); B[i] = l < (fc ? 176 : 150) && sat < 70 ? 1 : 0; B2[i] = l < (fc ? 206 : 196) && sat < 60 ? 1 : 0; const v = fc ? sat < 90 ? Math.max(0, Math.min(255, (l - 60) * 1.7)) : 255 : l < 125 && sat < 70 ? 0 : 255; ti.data[i * 4] = ti.data[i * 4 + 1] = ti.data[i * 4 + 2] = v; ti.data[i * 4 + 3] = 255; } tx.putImageData(ti, 0, 0);
    const lum = fc ? new Uint8Array(W * h) : null, TB = {}, at = th => TB[th] || (TB[th] = lum.map(v => v < th ? 1 : 0)), u = Math.round(W * .0118); let tk = t; if (fc) { for (let i = 0, j = y0 * W * 4; i < lum.length; i++, j += 4) lum[i] = Math.max(d[j], d[j + 1], d[j + 2]) - Math.min(d[j], d[j + 1], d[j + 2]) < 70 ? .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2] : 255; tk = canvas(W, h); const kx = tk.getContext('2d'), ki = kx.createImageData(W, h); for (let i = 0, j = y0 * W * 4; i < B.length; i++, j += 4) { const v = Math.max(0, Math.min(255, (Math.max(d[j], d[j + 1], d[j + 2]) - 70) * 2.6)); ki.data[i * 4] = ki.data[i * 4 + 1] = ki.data[i * 4 + 2] = v; ki.data[i * 4 + 3] = 255; } kx.putImageData(ki, 0, 0); }
    await wk.setParameters({ tessedit_pageseg_mode: '6' }); const r = await wk.recognize(t, {}, { text: true, blocks: true }); F.text = r.data.text;
    const lines = []; (r.data.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => lines.push(l))));
    const tone = (a, b) => { const q = { b: 0, g: 0, y: 0, n: 0 }; for (let y = a; y < b; y += 2) for (let p = Math.round(W * .05); p < W * .9; p += 9) { const i = ((y + y0) * W + p) * 4, R = d[i], G = d[i + 1], U = d[i + 2]; if (R < 225) continue; q.n++; if (U - R >= 6) q.b++; else if (R - U >= 16) q.y++; else if (G - U >= 3 && G >= R) q.g++; } const m = q.n * .6; return q.b > m ? 'first' : q.y > m ? 'me' : q.g > m ? 'add' : 'out'; };
    const hs = lines.filter(l => /^\D{0,3}\d{1,4}\s?등|^\D{0,3}\d{1,2}\s?\/\s?\d/.test(l.text)).map(l => l.words[0].bbox.y1 - l.words[0].bbox.y0).sort((a, b) => a - b), LH = hs[hs.length >> 1];
    for (const l of lines) {
      const s = l.text.replace(/\s+/g, ' ').trim(), pp = s.match(/\d{1,3}(?:\.\d)?(?=\s?%)/g) || [], kr = /^\D{0,3}([1-9])\s?칸/.exec(s);
      /* PC 요약: 내 등수/분석대상자수, 최초·최종 예상컷 (예측변동 탭에서는 진학사 줄만, 셀프 허수 줄은 버린다) */
      const um = [...s.matchAll(/(\d{1,4})\s?등?\s?\/\s?(\d{1,4})\s?명/g)].filter(m => +m[1] <= +m[2]); if (um.length && /등/.test(s)) { if (/셀프|허수/.test(s)) continue; const q = { r: +um[0][1], total: +um[0][2] }; if (um[1]) q.last = +um[1][1]; const sm = /(\d{2,4}(?:\.\d+)?)\s?점/.exec(s.slice(0, um[0].index)); if (sm) q.sc = +sm[1]; let ex = 0; for (const z of l.words) if (/명/.test(z.text)) ex = z.bbox.x1;
        if (ex && fc) { const z = l.words[0].bbox, my = (z.y0 + z.y1) / 2, v = segPC(at, W, Math.max(0, Math.round(my - u)), Math.min(h, Math.round(my + u)), ex + 4, Math.round(W * .97), u).slice(-2); if (v.length === 2) { q.c1 = num(v[0].s); q.c2 = num(v[1].s); } } F.sum = q; continue; }
      const up = /(\d{1,4})\s?명\s+(1[0-2]|[1-9])\s?월\s?(\d{1,2})\s?일/.exec(s); if (up) { F.up = { total: +up[1], d: up[2].padStart(2, '0') + '/' + up[3].padStart(2, '0') }; continue; }
      const yr = /^\D{0,3}20(2[3-6])\D/.exec(s + ' '); if (yr && pp.length >= 5) { const q = await pctLine(wk, t, W, h, l, 6); if (q) q.forEach((v, i) => { if (v !== null) (F.kr[7 - i] = F.kr[7 - i] || [null, null, null])[26 - yr[1]] = v; }); continue; }
      /* 대학별 칸수 합격률 3개년 표 */
      if (kr && /%/.test(s)) { const q = await pctLine(wk, t, W, h, l); if (q) F.kr[kr[1]] = q; continue; }
      if (/^\D{0,4}(?:추가합격|추합|충원)\s?[율률]/.test(s) && pp.length === 3) { F.fill = pp.map(Number); continue; }
      const rk = /^\D{0,3}(\d{1,4})\s?등\s?(\(나)?/.exec(s), dy = /^\D{0,3}(1[0-2]|0?[1-9])\s?\/\s?(\d{1,2})/.exec(s); if (/~/.test(s)) continue; const gap = !rk && !dy && /칸/.test(s) && !/칸\s?(이상|이하|수)/.test(s); if (!rk && !dy && !gap) continue;
      if (fc) { /* PC 녹화 */
        const z = l.words[0].bbox, my = (z.y0 + z.y1) / 2, a = Math.max(0, Math.round(my - u)), b = Math.min(h, Math.round(my + u)), pct = /%/.test(s);
        if (dy && pct) { const D = dy[1].padStart(2, '0') + '/' + dy[2].padStart(2, '0'), w = l.words.find(q => (q.bbox.x0 + q.bbox.x1) / 2 > W * .17 && (q.bbox.x0 + q.bbox.x1) / 2 < W * .27); let n = w && /^\d{1,4}$/.test(w.text) ? +w.text : null; if (n === null) n = await digits(wk, t, W * .17, a, W * .1, b - a); if (n) F.days.push({ d: D, total: n }); continue; }
        const f = fillKan(d, W, y0, a, b), fq = f ? f.n / .00385 + .4 : 0, fk = f && Math.abs(fq - Math.round(fq)) < .35 ? Math.round(fq) : null, o = f && (nk < 2 || !fk || Math.abs(fq - fk) > .15 || rk && rk[2]) && ++nk ? await kanBox(wk, tk, f.x0, f.x1, a, b) : null, kan = fk && (o === null || o === fk) ? fk : o && Math.abs(o - fq) < .6 ? o : null, seg = segPC(at, W, a, b, Math.round(f ? f.x1 + u * .6 : W * .3), Math.round(W * .97), u), near = x => { const q = seg.find(q => Math.abs(q.x - x) < .035); return q ? num(q.s) : null; }; F.dbg && F.dbg.push([s.slice(0, 9), f && f.n / .00385, o, seg]);
        if (dy) { const D = dy[1].padStart(2, '0') + '/' + dy[2].padStart(2, '0'); if (kan) F.days.push({ d: D, kan, zone: tone(a, b), ...cuts(near(.504), near(.763)) }); continue; }
        if (gap) continue; const s0 = seg.length ? seg[0].s : '', s1 = seg.length > 1 && Math.abs(seg[1].x - .501) < .03 ? seg[1].s : '', r = { r: +rk[1], kan, sc: num(s1.length > s0.length && s1.startsWith(s0) || s0 === '?' && s1 ? s1 : s0), zone: tone(a, b) }; if (rk[2] || r.zone === 'me') F.mine = r; else if (r.r > 0 && F.tab !== 2) F.rows.push(r); continue;
      }
      const hw = l.words[0].bbox, lh = LH || hw.y1 - hw.y0, my = (hw.y0 + hw.y1) / 2, a = Math.max(0, Math.round(my - lh * .85)), b = Math.min(h, Math.round(my + lh * .85)), km = /(\d)\s?칸/.exec(s); let kx = 0; for (const q of l.words) if (/칸/.test(q.text)) kx = q.bbox.x1;
      const pct = /%/.test(s); let kan = km ? +km[1] : null; if (kan === null || !kx) { /* 칸 숫자만 다시 */ const p = pct ? null : await kanAt(wk, tk, W, h, a, b, hw.x1, lh); if (p) { kan = p.kan; kx = p.x1; } }
      const sg = m => segLine(m, W, a, b, kx ? kx + Math.round(lh * .6) : Math.round(W * .32), Math.round(W * .97), lh).map(q => q.s), good = q => q.filter(v => OKN.test(v)).length, trim = q => { while (q.length && !OKN.test(q[0]) && q[0] !== '-') q.shift(); return q; }, s1 = trim(sg(B)), s2 = trim(sg(B2)), g1 = good(s1), g2 = good(s2);
      /* 해상도가 낮으면 획이 흐려진다. 진하게·연하게 두 번 읽어 더 온전한 쪽을 쓰고, 둘 다 온전한데 서로 다르면 버린다 */
      const seg = g1 && g1 === g2 && s1.join() !== s2.join() ? s1.map((v, i) => v === s2[i] ? v : '?') : g2 > g1 ? s2 : s1;
      if (gap) { const c = num(seg[0] || ''); if (kan && c !== null) F.rows.push({ r: 0, kan, sc: c, zone: tone(a, b) }); continue; }
      if (rk) { const o = { r: +rk[1], kan, sc: num(seg[0] || ''), zone: tone(a, b) }; if (rk[2] || o.zone === 'me') F.mine = o; else if (o.r > 0 && F.tab !== 2) F.rows.push(o); }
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
  async function pctLine(wk, t, W, h, l, N = 3) {
    const lh = l.words[0].bbox.y1 - l.words[0].bbox.y0, g = []; for (const q of l.words) { const b = q.bbox, e = g[g.length - 1]; if (e && b.x0 - e.bbox.x1 < lh * 1.2) { e.text += q.text; e.bbox = { x0: e.bbox.x0, x1: b.x1, y0: Math.min(e.bbox.y0, b.y0), y1: Math.max(e.bbox.y1, b.y1) }; } else g.push({ text: q.text, bbox: b }); } const w = g.filter(q => /%/.test(q.text)).slice(-N); if (w.length < N) return null; const o = []; await wk.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.%' });
    for (const q of w) { const a = q.bbox, p = Math.round(lh * .5), cw = a.x1 - a.x0 + 2 * p, ch = a.y1 - a.y0 + 2 * p, v = [], m0 = /^(\d{1,2}\.\d|\d{1,3})\s?%$/.exec(q.text); if (m0 && +m0[1] <= 100) v.push(m0[1]); for (const s of [1, 1.6, 2.2]) { const c = canvas(cw * s, ch * s), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(t, a.x0 - p, Math.max(0, a.y0 - p), cw, ch, 0, 0, cw * s, ch * s); const r = await wk.recognize(c, {}, { text: true }), m = /(\d{1,3}(?:\.\d)?)\s?%/.exec(r.data.text); if (m && +m[1] <= 100) v.push(m[1]); } const b = mode(v); if (!b || v.filter(z => z === b).length < 2) { o.push(null); continue; } o.push(+b); }
    await wk.setParameters({ tessedit_char_whitelist: '' }); return o.some(x => x !== null) ? o : null;
  }
  async function digits(wk, t, x, y, w, h) { const c = canvas(w * 2, h * 2 + 20), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(t, x, y, w, h, 0, 10, w * 2, h * 2); await wk.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' }); const r = await wk.recognize(c, {}, { text: true }); await wk.setParameters({ tessedit_char_whitelist: '' }); const m = /\d{1,4}/.exec(r.data.text); return m ? +m[0] : null; }
  async function kanBox(wk, t, x0, x1, a, b) { const w = x1 - x0, s = 3, h = b - a, c = canvas(w * .72 * s + 40, h * .8 * s + 40), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(t, x0 + w * .14, a + h * .1, w * .72, h * .8, 20, 20, w * .72 * s, h * .8 * s); await wk.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '123456789칸' }); const r = await wk.recognize(c, {}, { text: true }); await wk.setParameters({ tessedit_char_whitelist: '' }); const m = /^\s*(\d)\s*칸/.exec(r.data.text); return m ? +m[1] : null; }
  async function kanAt(wk, t, W, h, a, b, x0, lh) {
    const w = Math.round(W * .45) - x0; if (w < 40) return null; const s = 2, c = canvas(w * s, (b - a) * s + 40), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(t, x0 + 4, a, w, b - a, 0, 20, w * s, (b - a) * s); await wk.setParameters({ tessedit_pageseg_mode: '7' }); const r = await wk.recognize(c, {}, { text: true, blocks: true }); let o = null; (r.data.blocks || []).forEach(B => B.paragraphs.forEach(p => p.lines.forEach(l => l.words.forEach((q, i) => { const m = /(\d)\s?칸/.exec((i ? l.words[i - 1].text : '') + q.text); if (m && /칸/.test(q.text)) o = { kan: +m[1], x1: x0 + Math.round(q.bbox.x1 / s) }; })))); return o;
  }

  /* ── 사진·녹화 → 화면들 ── */
  const small = (src, w, h) => { const c = canvas(64, 64), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data, o = new Uint8Array(4096); for (let i = 0; i < 4096; i++) o[i] = d[i * 4 + 1]; return o; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < 4096; i++) if (Math.abs(a[i] - b[i]) > 12) n++; return n / 4096; };
  /* 스크롤 영상: 앞에서 읽은 장면을 위아래로 밀어 겹쳐 보고, 새로 나온 부분이 적으면 건너뛴다. 안 겹치면(표만 바뀜, 다른 화면) 반드시 읽는다 */
  const PH = 320, PW = 48; const tallPic = (src, w, h) => { const c = canvas(PW, PH), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h, 0, 0, PW, PH); const d = x.getImageData(0, 0, PW, PH).data, o = new Uint8Array(PW * PH); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 1]; return o; };
  const OV = { top: .26, move: .3, px: 14, bad: .02 };
  function seen(a, b) { /* 2 그대로, 1 밀면 겹침, 0 새 화면 */
    const y0 = Math.round(PH * OV.top), M = Math.round(PH * OV.move), miss = (s, st) => { let n = 0, k = 0; for (let y = Math.max(y0, y0 + s); y < Math.min(PH, PH + s); y += st) { const p = y * PW, q = (y - s) * PW; for (let x = 0; x < PW; x++) { if (Math.abs(a[p + x] - b[q + x]) > OV.px) n++; k++; } } return n / k; };
    if (miss(0, 1) < .006) return 2; let bs = 0, bm = 9; for (let s = -M; s <= M; s++) { const m = miss(s, 3); if (m < bm) { bm = m; bs = s; } } return miss(bs, 1) < OV.bad ? 1 : 0;
  }
  /* ── 동영상 열기: ① 영상 재생기 ② 파일을 직접 풀기(mp4·mov) ③ 메모리에 복사해 재생기로. 막히면 읽던 지점부터 다음 길로 잇는다 ── */
  const shown = () => document.hidden ? new Promise(ok => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); ok(); } }; document.addEventListener('visibilitychange', f); }) : null;
  const gap = D => Math.max(.5, D / 1200);
  async function* viaPlayer(file, from, ctl, last) {
    const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = 'auto'; const url = URL.createObjectURL(file); v.src = url;
    try {
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(Error('이 브라우저가 못 여는 동영상 형식입니다. 크롬에서 열거나 화면 캡처 사진으로 올려 주세요.')); setTimeout(() => no(Error('동영상을 여는 데 너무 오래 걸립니다.')), 30000); });
      const seek = t => new Promise(ok => { const k = setTimeout(() => ok(0), 4000); v.onseeked = () => { clearTimeout(k); ok(1); }; v.currentTime = t; });
      if (!isFinite(v.duration)) { await seek(1e7); } const D = isFinite(v.duration) ? v.duration : v.currentTime, step = gap(D); let slow = 0;
      for (let t = from; t < D && !(ctl && ctl.stop); t += step) { await shown(); slow = await seek(Math.min(t + .05, Math.max(0, D - .05))) ? 0 : slow + 1; if (slow > 2 && !last) throw Error('동영상 재생이 멈췄습니다.'); yield [v, v.videoWidth, v.videoHeight, t, D]; }
    } finally { URL.revokeObjectURL(url); v.removeAttribute('src'); }
  }
  /* mp4·mov 목차(moov)에서 영상 조각의 위치와 시각만 꺼낸다 */
  async function mp4(file) {
    const bad = () => Error('이 동영상은 직접 풀 수 없습니다.'), cut = async (a, n) => new DataView(await file.slice(a, a + n).arrayBuffer()), nm = (d, p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3)); let M = null;
    for (let p = 0; p + 8 <= file.size;) { const h = await cut(p, 16); let n = h.getUint32(0), k = 8; if (n === 1 && h.byteLength >= 16) { n = Number(h.getBigUint64(8)); k = 16; } if (!n) n = file.size - p; if (n < k) break; if (nm(h, 4) === 'moov') { M = await cut(p + k, n - k); break; } p += n; }
    if (!M) throw bad(); const kids = (a, z) => { const L = []; for (let p = a; p + 8 <= z;) { const n = M.getUint32(p); if (n < 8 || p + n > z) break; L.push({ t: nm(M, p + 4), a: p + 8, z: p + n }); p += n; } return L; }, get = (b, ...path) => path.reduce((q, t) => q && kids(q.a, q.z).find(x => x.t === t), b);
    for (const tr of kids(0, M.byteLength).filter(x => x.t === 'trak')) {
      const hd = get(tr, 'mdia', 'hdlr'); if (!hd || nm(M, hd.a + 8) !== 'vide') continue; const S = get(tr, 'mdia', 'minf', 'stbl'), md = get(tr, 'mdia', 'mdhd'), th = get(tr, 'tkhd'); if (!S || !md) continue;
      const T = M.getUint32(md.a + (M.getUint8(md.a) ? 20 : 12)), box = t => kids(S.a, S.z).find(x => x.t === t), sd = box('stsd'), e = sd && kids(sd.a + 8, sd.z)[0]; if (!e || !T) continue;
      const w = M.getUint16(e.a + 24), h = M.getUint16(e.a + 26), ex = kids(e.a + 78, e.z), c = ex.find(x => /^(avcC|hvcC|vpcC|av1C)$/.test(x.t)); if (!c) throw bad(); const u = i => M.getUint8(c.a + i), x2 = n => n.toString(16).padStart(2, '0').toUpperCase(), d2 = n => String(n).padStart(2, '0'); let codec;
      if (c.t === 'avcC') codec = 'avc1.' + x2(u(1)) + x2(u(2)) + x2(u(3));
      else if (c.t === 'hvcC') { let r = 0, f = M.getUint32(c.a + 2); for (let i = 0; i < 32; i++) { r = (r << 1 | f & 1) >>> 0; f >>>= 1; } const cs = []; for (let i = 6; i < 12; i++) cs.push(u(i)); while (cs.length && !cs[cs.length - 1]) cs.pop(); codec = [e.t, ['', 'A', 'B', 'C'][u(1) >> 6] + (u(1) & 31), r.toString(16), (u(1) & 32 ? 'H' : 'L') + u(12), ...cs.map(q => q.toString(16))].join('.'); }
      else if (c.t === 'vpcC') codec = ['vp09', d2(u(4)), d2(u(5)), d2(u(6) >> 4)].join('.'); else codec = 'av01.' + (u(1) >> 5) + '.' + d2(u(1) & 31) + (u(2) & 128 ? 'H' : 'M') + '.' + (u(2) & 64 ? '10' : '08');
      const tab = (b, k, n) => { const L = []; if (b) for (let i = 0, N = M.getUint32(b.a + 4); i < N; i++) L.push(Array.from({ length: n }, (_, j) => M.getInt32(b.a + 8 + (i * n + j) * k))); return L; }; const zb = box('stsz'), co = box('stco') || box('co64'); if (!zb || !co) throw bad();
      const fix = M.getUint32(zb.a + 4), N = M.getUint32(zb.a + 8), big = co.t === 'co64', CN = M.getUint32(co.a + 4), sc = tab(box('stsc'), 4, 3), P = []; if (!N) throw bad(); /* 조각난(fragmented) mp4는 여기 안 적혀 있다 */
      for (let k = 0, s = 0, r = 0; k < CN && s < N; k++) { while (sc[r + 1] && sc[r + 1][0] <= k + 1) r++; let o = big ? Number(M.getBigUint64(co.a + 8 + k * 8)) : M.getUint32(co.a + 8 + k * 4); for (let j = 0; j < sc[r][1] && s < N; j++, s++) { const n = fix || M.getUint32(zb.a + 12 + s * 4); P.push({ o, n, key: false }); o += n; } }
      let i = 0, t = 0; for (const [n, d] of tab(box('stts'), 4, 2)) for (let k = 0; k < n && P[i]; k++) { P[i++].t = t; t += d; } const D = t / T; i = 0; for (const [n, d] of tab(box('ctts'), 4, 2)) for (let k = 0; k < n && P[i]; k++) P[i++].t += d;
      const ks = box('stss'); if (ks) for (const [k] of tab(ks, 4, 1)) { if (P[k - 1]) P[k - 1].key = true; } else P.forEach(p => { p.key = true; }); const t0 = P.reduce((m, p) => Math.min(m, p.t), 1 / 0); for (const p of P) p.t = (p.t - t0) / T;
      let turn = 0; if (th) { const q = th.a + (M.getUint8(th.a) ? 52 : 40), a = M.getInt32(q), b = M.getInt32(q + 4); turn = b > 0 ? 90 : b < 0 ? 270 : a < 0 ? 180 : 0; }
      return { P, D, turn, cfg: { codec, codedWidth: w, codedHeight: h, optimizeForLatency: true, ...(c.t === 'avcC' || c.t === 'hvcC' ? { description: new Uint8Array(M.buffer.slice(c.a, c.z)) } : {}) } };
    }
    throw bad();
  }
  async function* viaCodec(file, from, ctl) {
    if (!root.VideoDecoder) throw Error('이 브라우저는 동영상을 직접 풀지 못합니다.'); const { P, D, turn, cfg } = await mp4(file); if (!(await VideoDecoder.isConfigSupported(cfg)).supported) throw Error('이 브라우저가 못 푸는 동영상 형식입니다.');
    const step = gap(D), keys = P.map((p, i) => p.key ? i : -1).filter(i => i >= 0), keyAt = t => { let k = keys[0] || 0; for (const i of keys) if (P[i].t <= t + 1e-4) k = i; else break; return k; }; let goal = from, tries = 0;
    const pic = f => { const w = f.displayWidth, h = f.displayHeight, side = turn % 180, c = canvas(side ? h : w, side ? w : h), x = c.getContext('2d', { willReadFrequently: true }); x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 180); x.drawImage(f, -w / 2, -h / 2, w, h); return c; };
    while (goal < D && !(ctl && ctl.stop)) {
      const picks = []; let prev = null, err = null, ping = () => {}; const took = f => { while (prev && goal < D && f > goal + .05) { const c = pic(prev); picks.push([c, c.width, c.height, goal, D]); goal += step; while (goal < D && f > goal + .05) goal += step; } };
      const dec = new VideoDecoder({ output: f => { try { took(f.timestamp / 1e6); } catch (e) { err = e; } if (prev) prev.close(); prev = f; ping(); }, error: e => { err = e; ping(); } }), g0 = goal, tick = () => new Promise(ok => { ping = ok; setTimeout(ok, 50); });
      try {
        dec.configure(cfg); let i = keyAt(goal), buf = null, b0 = 0, idle = Date.now(), fed = 0;
        while (!err && i < P.length && goal < D && !(ctl && ctl.stop)) {
          if (picks.length) { yield picks.shift(); await shown(); idle = Date.now(); continue; } if (dec.decodeQueueSize > 8) { await tick(); if (Date.now() - idle > 15000) throw Error('동영상을 푸는 중 멈췄습니다.'); continue; } idle = Date.now();
          const k = keyAt(goal); if (k > i) i = k; /* 볼 장면 사이의 필요 없는 구간은 건너뛴다 */ const p = P[i]; if (!buf || p.o < b0 || p.o + p.n > b0 + buf.byteLength) { b0 = p.o; buf = new Uint8Array(await file.slice(b0, b0 + Math.max(p.n, 4 << 20)).arrayBuffer()); }
          dec.decode(new EncodedVideoChunk({ type: p.key ? 'key' : 'delta', timestamp: Math.round(p.t * 1e6), data: buf.subarray(p.o - b0, p.o - b0 + p.n) })); i++; if (++fed % 8 === 0) await new Promise(ok => setTimeout(ok)); }
        if (!err && goal < D && !(ctl && ctl.stop)) { await late(dec.flush(), 20000); if (!err) took(D + 1); } while (picks.length) yield picks.shift(); if (err) throw err;
      } catch (e) { while (picks.length) yield picks.shift(); if (goal > g0) tries = 0; if (++tries > 2) throw e; /* 다른 앱에 다녀오면 해독기를 빼앗길 수 있다. 새로 열어 잇는다 */ } finally { if (prev) prev.close(); prev = null; if (dec.state !== 'closed') dec.close(); }
    }
  }
  async function* viaCopy(file, from, ctl) { if (file.size > 4e8) throw Error('동영상이 너무 큽니다.'); yield* viaPlayer(new Blob([await file.arrayBuffer()], { type: file.type || 'video/mp4' }), from, ctl, true); }
  async function* frames(file, stat, ctl) {
    if (/^video\//.test(file.type) || /\.(mp4|mov|webm|mkv)$/i.test(file.name || '')) {
      let at = 0, why = null; const ref = [];
      for (const open of [viaPlayer, viaCodec, viaCopy]) {
        try {
          for await (const [v, w, h, t, D] of open(file, at, ctl)) { let c = v; if (v.tagName === 'VIDEO') { /* 한 번만 꺼내 복사본으로 읽는다. 읽는 도중에 막히는 일이 없다 */ c = canvas(w, h); c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, w, h); } const s = tallPic(c, w, h); at = t; stat && stat(t / D); let n = 0; for (const r of ref) { n += seen(r, s); if (n > 1) break; } if (n < 2) { /* 같은 내용을 서로 다른 장면에서 두 번은 읽어야 잘못 읽은 숫자를 걸러 낸다 */ ref.unshift(s); ref.length = Math.min(3, ref.length); yield [c, w, h]; } at = t + gap(D); }
          return;
        } catch (e) { root.console && console.warn('동영상', open.name, at, e.message); if (!why) why = e; if (ctl && ctl.stop) return; }
      }
      throw why.name === 'SecurityError' ? Error(at ? `영상의 ${Math.round(at)}초까지만 읽었습니다. 브라우저가 그 뒤 화면을 내주지 않습니다. 남은 부분은 화면 캡처 사진으로 올려 주세요.` : '이 브라우저가 영상의 화면을 내주지 않습니다. 크롬을 최신으로 바꾸거나 화면 캡처 사진으로 올려 주세요.') : why;
    } else { let b; try { b = await createImageBitmap(file); } catch (e) { throw Error('사진으로 열 수 없는 파일입니다.'); } stat && stat(0); yield [b, b.width, b.height]; b.close(); }
  }

  /* ── 여러 화면을 학과별로 합치기 ── */
  const nt = s => s.replace(/[^가-힣A-Za-z0-9]/g, '');
  const jamo = s => [...s].map(c => { const k = c.charCodeAt(0) - 44032; return k >= 0 && k < 11172 ? String.fromCharCode(4352 + Math.floor(k / 588), 4449 + Math.floor(k % 588 / 28)) + (k % 28 ? String.fromCharCode(4519 + k % 28) : '') : c.toUpperCase(); }).join('');
  const gram = s => { const o = {}; for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); o[g] = (o[g] || 0) + 1; } return o; };
  const sim = (a, b) => { if (!a || !b) return 0; a = jamo(a); b = jamo(b); const A = gram(a), B = gram(b); let n = 0; for (const g in A) if (B[g]) n += Math.min(A[g], B[g]); return 2 * n / Math.max(1, a.length + b.length - 2); };
  function merge(list) {
    const G = []; let cur = null; const sc = g => mode(g.mine.map(m => m.sc)); list = list.filter(f => nt(f.title).length >= 5).concat(list.filter(f => nt(f.title).length < 5));
    for (const f of list) { const t = nt(f.title); if (t.length >= 5) { cur = G.find(g => sim(g.key, t) > .72) || null; if (!cur) G.push(cur = { key: t, titles: {}, guns: {}, rows: {}, days: {}, mine: [], sum: [], hs: [], up: [], kr: {}, text: '', n: 0, t: 0 }); cur.titles[f.title] = (cur.titles[f.title] || 0) + 1; if (f.gun) cur.guns[f.gun] = (cur.guns[f.gun] || 0) + 1; } else { const c = f.mine && f.mine.sc ? G.filter(g => sc(g) === f.mine.sc) : []; cur = c.length === 1 ? c[0] : null; } if (!cur) { if (!f.mine && !f.rows.length && !f.days.length && !f.seats) continue; G.push(cur = { key: '', titles: {}, guns: {}, rows: {}, days: {}, mine: [], sum: [], hs: [], up: [], kr: {}, text: '', n: 0, t: 0 }); }
      cur.n++; cur.t = Math.max(cur.t, f.t || 0); for (const k in f.kr) (cur.kr[k] = cur.kr[k] || []).push(f.kr[k]); if (f.pc) cur.pc = 1; if (f.hs) cur.hs.push(f.hs); if (f.sum) cur.sum.push(f.sum); if (f.up) cur.up.push(f.up); if (f.fill) cur.fill = f.fill; if (f.mine) cur.mine.push(f.mine); for (const r of f.rows) { (cur.rows[r.r] = cur.rows[r.r] || []).push(r); } for (const q of f.days) { const z = cur.days[q.d] = cur.days[q.d] || {}; for (const k in q) if (q[k] !== null && q[k] !== undefined) (z[k] = z[k] || []).push(q[k]); } cur.text += '\n' + f.text; }
    return G.map(sum).filter(g => g.found);
  }
  const mode = a => { const c = {}; let b = null; for (const x of a) if (x !== null && x !== undefined) { c[x] = (c[x] || 0) + 1; if (b === null || c[x] > c[b]) b = x; } return b; };
  function sum(g) {
    const o = { title: mode(Object.keys(g.titles).flatMap(t => Array(g.titles[t]).fill(t))) || '', gun: Object.keys(g.guns).sort((a, b) => g.guns[b] - g.guns[a])[0] || '', j: {}, days: {}, n: g.n, t: g.t, kr: null }, j = o.j; for (const k in g.kr) (o.kr = o.kr || {})[k] = [0, 1, 2].map(i => mode(g.kr[k].map(a => a[i]))); if (o.kr) { /* 칸이 높을수록 합격률도 높아야 한다. 어긋난 숫자는 버린다 */ for (const k in o.kr) o.kr[k] = o.kr[k].map((x, i) => x !== null && Object.keys(o.kr).some(q => o.kr[q][i] !== null && (+q > +k && o.kr[q][i] < x - 15 || +q < +k && o.kr[q][i] > x + 15)) ? null : x); } if (g.fill) j.fill = g.fill;
    if (g.mine.length) { j.rank = mode(g.mine.map(m => m.r)); j.kan = mode(g.mine.map(m => m.kan)); j.sc = mode(g.mine.map(m => m.sc)); }
    if (g.sum.length) { const v = k => mode(g.sum.map(q => q[k])), r = mode(g.mine.map(m => m.r).concat(g.sum.map(q => q.r))); j.rank = r; j.total = v('total'); if (v('last')) j.last = v('last'); if (!j.sc) j.sc = v('sc'); }
    const R = {}; for (const r in g.rows) R[r] = { kan: mode(g.rows[r].map(x => x.kan)), zone: mode(g.rows[r].map(x => x.zone)), sc: mode(g.rows[r].map(x => x.sc)) };
    /* 칸수는 등수가 내려갈수록 낮아지기만 한다. 못 읽은 줄의 위아래가 같은 칸이면 그 줄도 같은 칸 */
    { const at = k => +k === +j.rank ? +j.kan || null : R[k] && R[k].kan, L = Object.keys(R).map(Number).concat(+j.rank || []).sort((a, b) => a - b); for (const r in R) if (!R[r].kan) { const a = L.filter(k => k < +r && at(k)).pop(), b = L.find(k => k > +r && at(k)); if (a && b && +at(a) === +at(b)) R[r].kan = at(a); } }
    /* 배경색이 바뀌는 등수 = 최초합·최종합 끝 */
    const ks = Object.keys(R).map(Number).sort((a, b) => a - b), edge = z => { let v = null; for (const k of ks) if (R[k].zone === z && R[k + 1] && R[k + 1].zone !== z && (z !== 'first' || R[k + 1].zone !== 'me')) v = k; return v; };
    const f = edge('first'), l = edge('add'); if (f) j.first = f; if (l) { j.last = l; if (R[l].sc) j.cut = R[l].sc; }
    /* 같은 칸 안에서 내 순서 (같은 칸의 위아래 경계가 다 보일 때만) */
    if (j.kan && j.rank) { let a = j.rank, b = j.rank; const same = k => k === +j.rank || R[k] && R[k].kan === +j.kan; while (same(a - 1)) a--; while (same(b + 1)) b++; if ((a === 1 || R[a - 1] && R[a - 1].kan) && R[b + 1] && R[b + 1].kan) { j.kanIdx = j.rank - a + 1; j.kanN = b - a + 1; } }
    const yk = d => (+d.slice(0, 2) < 9 ? 1 : 0) + d, ds = Object.keys(g.days).sort((a, b) => yk(a) < yk(b) ? -1 : 1); /* 1월이 12월보다 뒤 */ for (const d of ds) { const z = g.days[d], q = {}; for (const k in z) { const v = mode(z[k]); q[k] = k === 'zone' ? v : +v; } o.days[d] = q; }
    const own = { cut: j.cut, kan: j.kan }; const wd = ds.filter(d => o.days[d].last || o.days[d].kan), ld = wd[wd.length - 1]; if (ld) { const q = o.days[ld]; o.at = ld; if (q.kan && !j.kan) j.kan = q.kan; if (q.last) j.cut = q.last; if (q.zone && q.zone !== 'me') j.res = { first: '최초합격', add: '추가합격', out: '불합격' }[q.zone]; } const td = ds.filter(d => o.days[d].total).pop(); if (td) { j.total = o.days[td].total; o.at = o.at && yk(o.at) > yk(td) ? o.at : td; }
    if (g.up.length) { const d = mode(g.up.map(q => q.d)); if (!o.at || yk(d) >= yk(o.at)) { o.at = d; j.total = mode(g.up.map(q => q.total)); } }
    /* 날짜별 표를 끝까지 못 읽었으면(중간에 멈춤) 지난 날의 컷·칸수를 최신 값으로 쓰지 않는다 */ if (ld && yk(ld) < yk(o.at)) { j.cut = own.cut; j.kan = own.kan; delete j.res; }
    if (g.sum.length) { const c = mode(g.sum.map(q => q.c2)), t = mode(g.sum.map(q => q.total)); if (c) j.cut = c; if (t) j.total = t; }
    const s = g.text.replace(/,/g, ''), lab = (re, mx) => { const m = re.exec(s); return m && +m[1] > 0 && +m[1] <= mx ? +m[1] : undefined; }; const seats = g.pc ? mode(g.hs) : lab(/모집\s?(?:인원|정원)[^\d\n]{0,12}(\d{1,3})\s?명?/, 400); if (seats) j.seats = seats; if (wd.length > 1) { const T = wd.filter(d => o.days[d].last).map(d => [d, o.days[d].last]); if (T.length > 1) o.tr = T; }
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
  async function readAll(files, stat, ctl) {
    const fs = [], err = []; let i = 0;
    for (const f of files) { if (ctl && ctl.stop) break; i++; const pv = {}, n0 = fs.length, run = new Set(); let bad = null, nd = 0; try { for await (const [s, w, h] of frames(f, p => stat && stat(i, files.length, p, fs.length), ctl)) { const at = n0 + nd++; fs[at] = null; /* 그림은 부르는 즉시 복사되므로 다음 장면으로 넘어가도 된다 */ const p = readFrame(s, w, h, pv).then(q => { q.t = fileTime(f); fs[at] = q; }, e => { bad = e; }).then(() => { run.delete(p); }); run.add(p); if (run.size >= SLOTS) await Promise.race(run); if (bad) throw bad; } while (run.size) await Promise.race(run); if (bad) throw bad; } catch (e) { err.push({ name: f.name || '파일', m: e.message || String(e) }); } await Promise.all(run); for (let k = fs.length - 1; k >= n0; k--) if (!fs[k]) fs.splice(k, 1);
      /* 제목 띠가 안 보이거나 스크롤로 반쯤 가려 엉뚱한 글자가 제목으로 읽힌 장면: 앞뒤 장면의 학과가 같으면 그 학과 것, 다르면 어느 쪽인지 모르므로 버린다 */
      const S = fs.slice(n0), ok = q => nt(q.t0).length >= 5 && (!q.pc || /[가-힣A-Z]대(학교)?\s*([(\[\s]|$)/.test(q.t0)) /* 태블릿 화면은 제목에 대학 이름이 없다 */, ttl = (a, d) => { for (let k = a; S[k]; k += d) if (ok(S[k])) return S[k].t0; return ''; }; S.forEach(q => { q.t0 = q.title; }); if (S.length > 1) S.forEach((q, k) => { if (ok(q)) return; const a = ttl(k - 1, -1), b = ttl(k + 1, 1), empty = nt(q.t0).length < 5; if (a && b ? sim(nt(a), nt(b)) > .72 : (a || b) && q.pc) q.title = a || b; else if (a && !b && empty) q.title = a; else if (q.pc && a && b) Object.assign(q, { title: '', mine: null, rows: [], days: [], sum: null, up: null, kr: {} }); }); }
    return { groups: merge(fs), frames: fs.length, text: fs.map(f => f.title + '\n' + f.text).join('\n'), err };
  }
  /* PC에서 진학사 창을 공유해 두고, 화면이 바뀔 때마다 한 장씩 읽는다. 멈추면 그때까지 읽은 것을 합친다 */
  async function live(stat) {
    const m = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }), v = document.createElement('video'); v.muted = true; v.srcObject = m; await v.play();
    const fs = [], q = [], err = [], pv = {}; let last = null, prev = null, on = true, busy = Promise.resolve(); const end = () => { on = false; m.getTracks().forEach(t => t.stop()); };
    const tick = () => { if (!on || !v.videoWidth) return; const s = small(v, v.videoWidth, v.videoHeight), calm = prev && diff(prev, s) < .004; prev = s; if (!calm || last && diff(last, s) < .012 || q.length > 12) return; last = s; const c = canvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); q.push(c); stat(fs.length, q.length); busy = busy.then(async () => { const c = q[0]; try { const f = await readFrame(c, c.width, c.height, pv); f.t = Date.now(); fs.push(f); } catch (e) { err.push({ name: '화면', m: e.message }); } q.shift(); stat(fs.length, q.length, fs[fs.length - 1]); }); };
    const iv = setInterval(tick, 350); const done = new Promise(ok => { const fin = async () => { clearInterval(iv); end(); await busy; ok({ groups: merge(fs), frames: fs.length, text: '', err }); }; m.getVideoTracks()[0].addEventListener('ended', fin, { once: true }); done0 = fin; }); return { stop: () => done0(), done };
  }
  let done0 = null;
  root.JSOcr = { live, readTable, canLive: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia), readAll, readFrame, merge, match, seatTable, sim };
})(window);
