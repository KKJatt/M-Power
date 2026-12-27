'use strict';
/**
 * power.js - horsepower and torque on two large dials, boost under and between them, the gear at the top right.
 */
const dial = require('./dial');
const { Pen } = require('./pen');
const { Recorder } = require('./kit/record');
const { backdrop, demoTag } = require('./backdrop');

/** Where the gauges are: { hp, torque, boost: { x, y, r }, gear: { x, y, size }, demo: { x, y, size } } in the page's pixels. */
function layout(L) {
    if (L.id8) {
        // the dials as large as the height allows, close together, the boost gauge in the gap under them
        const k = Math.min(1.33, L.h / 676), cy = L.h / 2 - 8 * k, cx = L.w / 2;
        return {
            hp: { x: cx - 480 * k, y: cy, r: 312 * k }, torque: { x: cx + 480 * k, y: cy, r: 312 * k }, boost: { x: cx, y: cy + 186 * k, r: 138 * k },
            gear: { x: L.w - (L.h > 700 ? 190 : 280), y: L.h > 700 ? 340 : 300, size: L.h > 700 ? 330 : 330 }, demo: { x: 60, y: 60 * (L.h > 700 ? 2 : 1), size: 36 },
        };
    }
    // iDrive 7: the dials right of BMW's back arrow and under its status corner, the gear in the free side on the right
    const k = Math.min(1, L.h / 636), cx = L.left + (L.w - L.left) * 0.455, cy = L.h / 2 + 22 * k;
    return {
        hp: { x: cx - 352 * k, y: cy, r: 268 * k }, torque: { x: cx + 352 * k, y: cy, r: 268 * k }, boost: { x: cx, y: cy + 172 * k, r: 112 * k },
        gear: { x: L.w - 142 * k, y: 330 * k, size: 270 * k }, demo: { x: L.left + 36, y: 56, size: 30 },
    };
}

const cache = {};
/** The faces, recorded once for a theme, a place and a set of ranges. */
function faces(p, t, L, G, D) {
    const cv = p.cv, key = [t.name, L.w, L.h, L.left, p.ox, p.oy, p.k, D.hp, D.torque, D.boost, cv.textScale, cv.w].join();
    if (cache.key !== key) {
        const r = new Recorder(cv.w, cv.h, { textScale: cv.textScale }), q = new Pen(r, p.ox, p.oy, p.k);
        dial.face(q.at(G.hp.x, G.hp.y, G.hp.r / 100), t, { max: D.hp });
        dial.face(q.at(G.torque.x, G.torque.y, G.torque.r / 100), t, { max: D.torque });
        dial.face(q.at(G.boost.x, G.boost.y, G.boost.r / 100), t, { max: D.boost, small: true });
        cache.key = key; cache.rec = r;
    }
    cv.append(cache.rec);
}

const whole = (v) => (v === null ? '--' : String(Math.round(v)));
const unsigned = (s) => (/^-0\.0+$/.test(s) ? s.slice(1) : s);
function texts(d) {
    return { hp: whole(d.hp), torque: whole(d.torque), boost: d.boost === null ? '--' : unsigned(d.boost.toFixed(d.units.places('psi'))), gear: d.gear === null ? '--' : d.gear };
}

/** hands: { hp, torque, boost } what the needles show (null: no reading); high: 0..1; peaks: { hp, torque, boost } */
function power(p, t, d, L, needles, high, peaks) {
    const G = layout(L), D = d.dials, s = texts(d), u = (x) => d.units.name(x).toUpperCase();
    backdrop(p, t, L);
    const on = (v, max) => (v === null ? 0.35 : 0.45 + 0.55 * Math.max(0, Math.min(1, v / max)));
    const pen = (g) => p.at(g.x, g.y, g.r / 100);
    dial.glow(pen(G.hp), t, t.glowA * on(needles.hp, D.hp), high);
    dial.glow(pen(G.torque), t, t.glowA * on(needles.torque, D.torque), 0);
    faces(p, t, L, G, D);
    dial.hands(pen(G.hp), t, { max: D.hp, value: needles.hp, number: s.hp, unit: u('hp'), est: true, peak: peaks.hp, high });
    dial.hands(pen(G.torque), t, { max: D.torque, value: needles.torque, number: s.torque, unit: d.units.metric ? 'Nm' : 'LB-FT', peak: peaks.torque, high: 0 });
    dial.hands(pen(G.boost), t, { max: D.boost, small: true, value: needles.boost, number: s.boost, unit: u('psi'), peak: peaks.boost, high: 0 });
    const g = G.gear, none = s.gear === '--';
    p.text(s.gear, g.x, g.y - (none ? g.size * 0.12 : 0), none ? g.size * 0.5 : g.size, none ? t.dim : t.text, { font: none ? 'num' : 'gear', align: 'center' });
    if (d.demo) demoTag(p, t, G.demo.x, G.demo.y, G.demo.size);
}

/** Which gauge is at x, y (the page's pixels): 'hp', 'torque', 'boost' or null. */
function gaugeAt(L, x, y) {
    const G = layout(L), hit = (g) => (x - g.x) * (x - g.x) + (y - g.y) * (y - g.y) < g.r * g.r;
    return hit(G.boost) ? 'boost' : hit(G.hp) ? 'hp' : hit(G.torque) ? 'torque' : null;
}

module.exports = { power, layout, texts, gaugeAt };
