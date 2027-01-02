/* 기기 연동: 항목마다 바뀐 시각을 적어 두고, 두 기기의 기록을 합칠 때 더 나중 것을 남긴다. 지운 것도 시각과 함께 남겨 되살아나지 않게 한다 */
(function (root) {
  'use strict';
  const MAPS = ['fav', 'pin', 'hide', 'hideU', 'opens', 'seats', 'dl', 'pref', 'jin', 'lv', 'log', 'kr'];
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h || 1; };
  /* 열쇠 순서가 달라도 같은 내용이면 같은 글자가 되게 */
  const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, q) => { o[q] = x[q]; return o; }, {}) : x);
  const upKey = u => u.t + '~' + u.n;
  function flat(st) { const o = {}; for (const m of MAPS) for (const k in st[m] || {}) if (st[m][k] !== undefined) o[m + '|' + k] = st[m][k]; o['wJ|'] = st.wJ; for (const u of st.ups || []) o['ups|' + upKey(u)] = u; return o; }
  function set(st, key, v) {
    const i = key.indexOf('|'), m = key.slice(0, i), k = key.slice(i + 1);
    if (m === 'wJ') { if (v !== undefined) st.wJ = v; return; }
    if (m === 'ups') { st.ups = (st.ups || []).filter(u => upKey(u) !== k); if (v) { st.ups.push(v); st.ups.sort((a, b) => b.t - a.t); } return; }
    if (!MAPS.includes(m) || k === '__proto__') return; st[m] = st[m] || {}; if (v === undefined) delete st[m][k]; else st[m][k] = v;
  }
  /* 바뀐 항목에 시각을 찍는다. 연동을 처음 켤 때 이미 있던 기록은 '오래된 것'으로 본다 */
  function stamp(st, now, init) {
    const first = init === undefined ? !st.sy : init, M = st.sy = st.sy || {}, F = flat(st); let n = 0;
    for (const k in F) { const h = hash(canon(F[k])), r = M[k]; if (r && r[1] === h) continue; const v = F[k], old = k.startsWith('jin|') ? Math.max(v.up || 1, ((st.lv || {})[k.slice(4)] || []).reduce((m, x) => Math.max(m, x[0]), 1)) : k.startsWith('lv|') && v.length ? v[v.length - 1][0] : k.startsWith('ups|') ? v.t : k === 'wJ|' && v === .5 ? 0 : 1; M[k] = [first ? old : Math.max(now, r ? r[0] + 1 : 0), h]; n++; }
    for (const k in M) if (M[k][1] && !(k in F)) { M[k] = [Math.max(now, M[k][0] + 1), 0]; n++; }
    return n;
  }
  const pack = st => { const F = flat(st), o = {}; for (const k in st.sy) o[k] = st.sy[k][1] ? [st.sy[k][0], F[k]] : [st.sy[k][0]]; return o; };
  /* 서버 것을 내 것에 합친다. got: 내 것이 바뀐 수, owe: 서버에 없는 새 내용이 내게 있는지 */
  function merge(st, rem) {
    const M = st.sy; let got = 0, owe = false;
    for (const k in rem) { const [t, v] = rem[k], h = rem[k].length > 1 ? hash(canon(v)) : 0, r = M[k]; if (r && r[1] === h) { if (t > r[0]) r[0] = t; else if (t < r[0]) owe = true; continue; } if (!r || t > r[0] || t === r[0] && h > r[1]) { set(st, k, h ? v : undefined); M[k] = [t, h]; got++; } else owe = true; }
    for (const k in M) if (!(k in rem)) { owe = true; break; }
    return { got, owe };
  }
  const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pipe = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(T)).arrayBuffer());
  async function seal(key, o) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('gzip')))), z = new Uint8Array(12 + c.length); z.set(iv); z.set(c, 12); return b64(z); }
  async function unseal(key, s) { const z = un64(s), p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: z.slice(0, 12) }, key, z.slice(12)); return JSON.parse(new TextDecoder().decode(await pipe(p, new DecompressionStream('gzip')))); }
  const api = { stamp, merge, pack, flat, seal, unseal, un64 };
  root.JSSync = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
