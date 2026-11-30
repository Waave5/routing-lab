// =====================================================================
// IPv6 addresses (Guía 4): 128-bit values as BigInt, RFC 5952 compression.
// IOS prints them in upper case, Windows in lower case.
// =====================================================================
const FULL = (1n << 128n) - 1n;

// Parses "2001:ABCD::1" (no prefix). Returns a BigInt, or null if invalid.
export function parse6(s) {
  if (typeof s !== 'string' || !/^[0-9a-fA-F:]+$/.test(s) || s.includes(':::')) return null;
  const dbl = s.split('::'); if (dbl.length > 2) return null;
  const part = x => x === '' ? [] : x.split(':');
  const head = part(dbl[0]), tail = dbl.length === 2 ? part(dbl[1]) : [];
  if ([...head, ...tail].some(h => !/^[0-9a-fA-F]{1,4}$/.test(h))) return null;
  const n = head.length + tail.length;
  if (dbl.length === 1 ? n !== 8 : n > 7) return null;
  const groups = [...head, ...Array(8 - n).fill('0'), ...tail];
  return groups.reduce((a, h) => (a << 16n) | BigInt(parseInt(h, 16)), 0n);
}
// "2001:DB8::1/64" → { addr, len } or null
export function parsePrefix6(s) {
  const m = typeof s === 'string' && s.match(/^([0-9a-fA-F:]+)\/(\d{1,3})$/); if (!m) return null;
  const a = parse6(m[1]), len = +m[2];
  return a == null || len > 128 ? null : { addr: a, len };
}
export const mask6 = len => len === 0 ? 0n : (FULL << BigInt(128 - len)) & FULL;
export const net6 = (a, len) => a & mask6(len);
export const sameNet6 = (a, b, len) => net6(a, len) === net6(b, len);
// Compressed text form (RFC 5952: longest run of ≥2 zero groups becomes "::").
export function fmt6(a, upper = true) {
  const g = []; for (let i = 7; i >= 0; i--) g.push(Number((a >> BigInt(i * 16)) & 0xffffn));
  let best = -1, bestLen = 1;
  for (let i = 0; i < 8;) { if (g[i] !== 0) { i++; continue; } let j = i; while (j < 8 && g[j] === 0) j++; if (j - i > bestLen) { best = i; bestLen = j - i; } i = j; }
  const hx = x => x.toString(16);
  let s = best < 0 ? g.map(hx).join(':') : g.slice(0, best).map(hx).join(':') + '::' + g.slice(best + bestLen).map(hx).join(':');
  return upper ? s.toUpperCase() : s;
}
export const valid6 = s => parse6(s) != null;
export const isLinkLocal = a => (a >> 118n) === 0x3fan;               // FE80::/10
// Cisco link-local: FE80:: + modified EUI-64 from the interface MAC (aaaa.bbbb.cccc).
export function eui64LinkLocal(mac) {
  const h = mac.replace(/\./g, ''), b = h.match(/../g).map(x => parseInt(x, 16));
  b[0] ^= 0x02;
  const iid = [b[0], b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]].reduce((a, x) => (a << 8n) | BigInt(x), 0n);
  return (0xfe80n << 112n) | iid;
}
// Does a typed string look like an IPv6 address (for ping / traceroute)?
export const looks6 = s => typeof s === 'string' && s.includes(':');
