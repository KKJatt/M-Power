'use strict';
/**
 * fuelair.js - Fuel & Air: what goes into the engine, eight readings with a line each of their last two minutes, so a change
 * is seen and not only a number. Under the line stand the lowest and the highest in it.
 */
const { withAlpha } = require('./kit/canvas');
const { TILES, about } = require('./engine');
const { commas } = require('./units');
const { backdrop, demoTag } = require('./backdrop');

const SMALL = { font: 'label' }, NUM = { font: 'num' };
const none = (v) => v === null || v === undefined;

/** A value of engine.js as it is written in the units shown: { v, u } */
function written(k, v, U) {
    const x = about(k), u = x.u === 'lambda' || x.u === '\u00b0' ? '' : U.name(x.u);
    if (none(v)) return { v: '--', u };
    if (typeof v === 'string') return { v, u: '' };        // (said in words: the oil level)
    if (x.words) return { v: x.words[v] || '--', u: '' };
    const s = U.of(x.u, v), other = U.metric && U.name(x.u) !== x.u;
    // (engine speed and the high pressure move all the time: to the nearest ten; bar is coarse enough by itself)
    const n = (x.round && !other ? Math.round(s / x.round) * x.round : s).toFixed(other ? U.places(x.u) : x.d).replace(/^-(0(\.0+)?)$/, '$1');
    return { v: (/^\d{4,}$/.test(n) ? commas(n) : n) + (x.u === '\u00b0' ? x.u : ''), u };
}

/** The page's words: [{ k, name, v, u, low, high }] */
function texts(d) {
    return TILES.map(([k]) => {
        const w = written(k, d.vals && d.vals[k], d.units), a = (d.trend && d.trend[k] || []).map((p) => p[1]).concat(d.vals ? d.vals[k] : null).filter((v) => !none(v));
        return { k, name: about(k).name, v: w.v, u: w.u, low: a.length ? written(k, Math.min.apply(null, a), d.units).v : '--', high: a.length ? written(k, Math.max.apply(null, a), d.units).v : '--' };
    });
}

/** Where the eight are, in the page's pixels: four across, two down. */
function layout(L) {
    const id8 = L.id8, x0 = id8 ? 60 : L.left + 26, gap = id8 ? 60 : 34, k = id8 ? 1 : Math.min(1, L.h / 636), top = id8 ? (L.h > 800 ? 56 : 18) : 74 * k, foot = id8 ? (L.h > 800 ? 40 : 16) : 12 * k;
    const w = (L.w - x0 - (id8 ? 60 : 26) - 3 * gap) / 4, h = (L.h - top - foot) / 2;
    return { gap, w, h, label: id8 ? 32 : 24 * k, size: id8 ? (L.h > 800 ? 92 : 78) : 56 * k, unit: id8 ? 30 : 23 * k, small: id8 ? 28 : 21 * k, line: id8 ? 4 : 3, tiles: TILES.map((t, i) => ({ x: x0 + (i % 4) * (w + gap), y: top + Math.floor(i / 4) * h })) };
}

/**
 * The line: it begins at the left with the first reading and grows to the right; two minutes fill it, and from then on the oldest
 * leaves at the left. Shaded below. Where there was no reading there is no line.
 */
function trace(p, t, b, s) {
    const seen = s.pts.filter((q) => !none(q[1])).map((q) => q[1]), floor = b.y + b.h;
    if (!seen.length) { p.rect(b.x, floor, b.w, 2, t.edge); return; }
    let lo = Math.min.apply(null, seen), hi = Math.max.apply(null, seen);
    if (hi - lo < s.span) { const m = (hi + lo) / 2; lo = m - s.span / 2; hi = m + s.span / 2; }
    const from = Math.max(s.pts.start || 0, s.now - s.ms), dot = b.line * 1.7, x = (at) => b.x + (b.w - dot) * (at - from) / s.ms, y = (v) => floor - 8 - (b.h - 8 - dot) * (v - lo) / (hi - lo);
    const runs = [];
    let run = null, last = null;
    s.pts.forEach((q) => {
        const at = none(q[1]) || q[0] < from ? null : [x(q[0]), y(q[1]), q[0]];
        if (!at) run = null; else if (run && at[2] - last[2] < 3000) run.push(at); else runs.push(run = [at]);
        last = at;
    });
    runs.forEach((r) => p.under(r, floor, withAlpha(t.arc, 0.2)));
    p.rect(b.x, floor, b.w, 2, t.edge);
    runs.forEach((r) => { for (let i = 1; i < r.length; i++) p.line(r[i - 1][0], r[i - 1][1], r[i][0], r[i][1], b.line, t.arc); });
    if (last) p.circle(last[0], last[1], dot, t.needle);
}

function fuelair(p, t, d, L) {
    const s = texts(d), G = layout(L);
    backdrop(p, t, L);
    G.tiles.forEach((b, i) => {
        const q = s[i], low = q.v === '--', y1 = b.y + G.label * 1.3, y2 = y1 + G.size * 1.02;
        if (i % 4) p.rect(b.x - G.gap / 2, b.y + 8, 1.5, G.h - 22, t.edge);
        p.text(q.name, b.x, y1, G.label, t.dim, SMALL);
        const w = p.text(q.v, b.x, y2, G.size, low ? t.dim : t.text, NUM);
        p.text(q.u, b.x + w + G.unit * 0.4, y2, G.unit, t.dim, SMALL);
        const foot = b.y + G.h - G.small * 0.5, top = y2 + G.small * 0.8;
        trace(p, t, { x: b.x, y: top, w: G.w, h: foot - G.small * 1.25 - top, line: G.line }, { pts: d.trend && d.trend[q.k] || [], span: TILES[i][1], now: d.trendT, ms: d.trendMs });
        // under it: what the line covers, its lowest and its highest
        let x = b.x;
        [['last 2 min', ''], ['low', q.low], ['high', q.high]].forEach((r) => {
            x += p.text(r[0], x, foot, G.small, t.dim, SMALL) + G.small * 0.35;
            if (r[1]) x += p.text(r[1], x, foot, G.small, r[1] === '--' ? t.dim : t.text, NUM);
            x += G.small * 0.75;
        });
    });
    if (d.demo) { if (L.id8) demoTag(p, t, L.w - 60, G.tiles[3].y + G.label * 1.3, 30, 'right'); else demoTag(p, t, L.left + 26, 48, 30); }
}

module.exports = { fuelair, texts, layout, written, trace };
