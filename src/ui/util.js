import * as NET from '../engine/index.js';

export const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const U = NET.util;
export const PCN = h => h === 'PC1' ? 'PC-1' : h === 'PC2' ? 'PC-2' : h;
