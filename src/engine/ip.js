// ---------------- IPv4 helpers ----------------
export const ip2i = s => s.split('.').reduce((a, o) => a * 256 + (+o), 0) >>> 0;
export const i2ip = n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
export const maskOf = len => len === 0 ? 0 : (0xFFFFFFFF << (32 - len)) >>> 0;
export const netOf = (ip, len) => (ip2i(ip) & maskOf(len)) >>> 0;
export const netStr = (ip, len) => i2ip(netOf(ip, len));
export const classfulLen = ip => { const o = +ip.split('.')[0]; return o < 128 ? 8 : o < 192 ? 16 : 24; };
export const majorOf = ip => netStr(ip, classfulLen(ip));
export const validIp = s => typeof s === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every(o => +o <= 255);
export const lenToMask = len => i2ip(maskOf(len));
export const wildOf = len => i2ip((~maskOf(len)) >>> 0);
export function maskToLen(m) { if (!validIp(m)) return null; const n = ip2i(m); let l = 0; while (l < 32 && (n & (0x80000000 >>> l))) l++; return maskOf(l) === n ? l : null; }
export const sameNet = (a, b, len) => netOf(a, len) === netOf(b, len);
export const clone = o => JSON.parse(JSON.stringify(o));
export const pad = (s, n) => String(s).padEnd(n);
export const hms = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return [h, m, x].map(v => String(v).padStart(2, '0')).join(':'); };
