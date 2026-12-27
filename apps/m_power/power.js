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
    const three = (cx, cy, k) => ({ hp: { x: cx - 520 * k, y: cy, r: 376 * k }, torque: { x: cx + 520 * k, y: cy, r: 376 * k }, boost: { x: cx, y: cy + 164 * k, r: 132 * k } });
    if (L.id8) {
        // as large as the height allows (a scale is open at the bottom, so it is less high than wide), the boost gauge
        // in the gap under and between them
        const tall = L.h > 800, k = tall ? 1.2 : 1;
        return Object.assign(three(L.w / 2, Math.round(L.h / 2 + 62 * k), k), { gear: { x: L.w - (tall ? 184 : 240), y: tall ? 352 : 296, size: 330 }, demo: { x: 66, y: tall ? 121 : 72, size: 36 } });
    }
    // iDrive 7: the dials right of BMW's back arrow and under its status corner, the gear in the free side on the right
    const k = Math.min(1, L.h / 636);
    return Object.assign(three(L.left + (L.w - L.left) * 0.44, 401 * k, 0.835 * k), { gear: { x: L.w - 132 * k, y: 330 * k, size: 270 * k }, demo: { x: L.left + 36, y: 56, size: 30 } });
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

/** shown: { hp, torque, boost } how far each scale is filled (null: no reading); peaks: { hp, torque, boost } */
function power(p, t, d, L, shown, peaks) {
    const G = layout(L), D = d.dials, s = texts(d);
    backdrop(p, t, L);
    const pen = (g) => p.at(g.x, g.y, g.r / 100);
    faces(p, t, L, G, D);
    dial.hands(pen(G.hp), t, { max: D.hp, value: shown.hp, number: s.hp, unit: d.units.name('hp').toUpperCase(), est: true, peak: peaks.hp });
    dial.hands(pen(G.torque), t, { max: D.torque, value: shown.torque, number: s.torque, unit: d.units.metric ? 'Nm' : 'LB-FT', peak: peaks.torque });
    dial.hands(pen(G.boost), t, { max: D.boost, small: true, value: shown.boost, number: s.boost, unit: d.units.name('psi').toUpperCase(), peak: peaks.boost });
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
