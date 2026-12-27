'use strict';
/**
 * dial.js - a round gauge: a dark face with thin ticks, a filled scale, a pointer near the rim and the number large in
 * the middle. Drawn at a radius of 100 round 0,0 (pen.js at()), so all three gauges are one family.
 */
const { withAlpha } = require('./kit/canvas');
const { ID } = require('./pictures');

const A0 = -132, A1 = 132;
const rad = (d) => d * Math.PI / 180;
const at = (r, a) => [Math.sin(rad(a)) * r, -Math.cos(rad(a)) * r];
/** The angle of value v on a scale from 0 to max; past the end it rests at the end. */
const angle = (v, max) => A0 + (A1 - A0) * Math.max(0, Math.min(1, v / max));

/** The steps of a scale: { major, minor } so that it reads easily. */
function steps(max, small) {
    if (small) return max <= 5 ? { major: 0.5, minor: 0.1 } : { major: 10, minor: 2.5 };       // bar, psi
    const major = max <= 1000 ? 100 : 200;
    return { major, minor: major / 5 };
}

/** The parts that stay as they are: face, ticks, numbers. o: { max, small, dim } */
function face(p, t, o) {
    const s = steps(o.max, o.small);
    p.circle(0, 0, 100, t.rim);
    p.circle(0, 0, 98.9, t.face);
    p.arc(0, 0, 90.5, 95, A0, A1, t.ring);
    const n = Math.round(o.max / s.minor);
    for (let i = 0; i <= n; i++) {
        const v = i * s.minor, a = angle(v, o.max), big = Math.abs(v / s.major - Math.round(v / s.major)) < 1e-6;
        const q = at(big ? 78 : 83, a), e = at(88, a);
        p.line(q[0], q[1], e[0], e[1], big ? (o.small ? 1.9 : 1.25) : (o.small ? 1.1 : 0.6), big ? t.tick : withAlpha(t.tick, 0.5));
        if (big) {
            const c = at(o.small ? 61 : 67, a), size = o.small ? (s.major < 1 ? 15 : 17) : 10.5;
            p.text(s.major < 1 && v % 1 ? v.toFixed(1) : String(Math.round(v)), c[0], c[1] + size * 0.36, size, t.num, { font: 'num', align: 'center' });
        }
    }
}

/**
 * The parts that move. o: { max, small, value (what the needle shows) or null, number (text), unit, est, peak or null,
 * high: 0..1 how far the glow has turned }
 */
function hands(p, t, o) {
    const off = o.value === null, a = angle(off ? 0 : o.value, o.max);
    if (off) p.alpha(0.32);
    if (!off && a > A0 + 0.3) {
        p.arc(0, 0, 90.5, 95, A0, a, t.arc);
        if (o.high > 0) { p.alpha(o.high); p.arc(0, 0, 90.5, 95, A0, a, t.high); p.alpha(1); }
    }
    // the pointer: slim, from outside the number to the scale
    const b = at(o.small ? 72 : 74, a), e = at(94, a), sx = Math.cos(rad(a)), sy = Math.sin(rad(a)), w = o.small ? 2.6 : 1.9, w2 = o.small ? 1.3 : 0.9;
    p.quad([[b[0] - sx * w, b[1] - sy * w], [e[0] - sx * w2, e[1] - sy * w2], [e[0] + sx * w2, e[1] + sy * w2], [b[0] + sx * w, b[1] + sy * w]], t.needle);
    if (off) p.alpha(1);
    if (o.peak !== null && o.peak !== undefined && o.peak > 0) {
        const pa = angle(o.peak, o.max), k = o.small ? 1.9 : 1.25, tip = at(96, pa), l = at(96 + 5.2 * k, pa - 2.1 * k), r = at(96 + 5.2 * k, pa + 2.1 * k);
        p.quad([tip, l, l, r], t.peak);
    }
    const size = o.small ? 46 : 47, y = o.small ? 15 : 14;
    const max = o.small ? 96 : 100, wd = p.width(o.number, size, { font: 'num' }), fit = wd > max ? size * max / wd : size;
    p.text(o.number, 0, y - (size - fit) * 0.36, fit, off ? t.dim : t.text, { font: 'num', align: 'center' });
    const us = o.small ? 15 : 10.5, uy = o.small ? 42 : 34;
    p.text(o.unit, 0, uy, us, t.dim, { font: 'bold', align: 'center', spacing: o.small ? 1 : 0.8 });
    if (o.est) p.text('EST.', 0, uy + 11, 7.4, t.dim, { font: 'bold', align: 'center', spacing: 0.8 });
}

/** The soft light round a gauge. */
function glow(p, t, strength, high) {
    const r = 150;
    if (strength > 0 && high < 1) { p.alpha(strength * (1 - high)); p.image(ID.glow, -r, -r, 2 * r, 2 * r); }
    if (strength > 0 && high > 0) { p.alpha(strength * high); p.image(ID.high, -r, -r, 2 * r, 2 * r); }
    p.alpha(1);
}

module.exports = { face, hands, glow, angle, steps, A0, A1 };
