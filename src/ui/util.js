import * as NET from '../engine/index.js';

export const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const U = NET.util;
export const PCN = h => NET.pcName(h);
