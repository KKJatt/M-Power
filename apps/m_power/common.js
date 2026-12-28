'use strict';
/** common.js - what the Timer, Warm Up and Health pages share: colors of a state, dates, and a button. */
const { withAlpha } = require('./kit/canvas');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isNum = (x) => typeof x === 'number' && isFinite(x);
const two = (n) => (n < 10 ? '0' : '') + n;

function toneColor(t, tone) {
    return tone === 'ok' ? t.ok || '#2fc971' : tone === 'warn' ? t.warn || '#ffb31a' : tone === 'crit' ? t.crit || '#ff3340' : tone === 'cold' ? t.cold || '#7f9cff' : t.dim;
}

/** Dec 28, 2026 */
const day = (ms) => { const d = new Date(ms); return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); };
/** Dec 28 3:07 PM, or 15:07 with metric units */
function when(ms, metric) {
    const d = new Date(ms), h = d.getHours(), m = two(d.getMinutes());
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + '  ' + (metric ? two(h) + ':' + m : (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'));
}

/** The text, cut to a width with "..." */
function fitLine(p, text, size, maxW, opts) {
    let s = String(text || '');
    if (p.width(s, size, opts) <= maxW) return s;
    while (s.length > 1 && p.width(s + '...', size, opts) > maxW) s = s.slice(0, -1);
    return s.trim() + '...';
}

/** A button. o: tone (its color), off (cannot be used now), plain (without the theme's color) */
function button(p, t, x, y, w, h, label, size, key, fn, o) {
    const q = o || {}, c = q.off ? t.dim : q.tone ? toneColor(t, q.tone) : t.text;
    p.round(x, y, w, h, 7, withAlpha(q.off || !q.tone ? t.ink || '#ffffff' : c, q.off ? 0.05 : q.tone ? 0.22 : 0.1));
    p.text(label, x + w / 2, y + h / 2 + size * 0.35, size, c, { font: 'bold', align: 'center' });
    p.target(x, y, w, h, fn, key, 7);
}

module.exports = { isNum, two, toneColor, day, when, fitLine, button };
