'use strict';
/**
 * overview7.js - Overview for iDrive 7's screen: its own arrangement of the same readings. The car stands on the left
 * beside BMW's back arrow, everything there is to read is on one panel on the right, in two columns.
 */
const { backdrop, panel, demoTag } = require('./backdrop');
const { texts, reading, fuelBar, car } = require('./overview');

const H = 636;                      // the page's height it is laid out for; a lower one gets all of it smaller
const EDGE = -1022, LEAN = 0.07;    // the panel's left edge at the top, from the screen's right side, and its slant
const A = -940, B = -500;           // the two columns
const scale = (L) => Math.min(1, L.h / H);

/** The car's place: in the middle between the back arrow and the panel. */
function spot(L, pics) {
    const pic = pics.has.car7, k = scale(L), w = 748 * k;
    return pic ? { x: L.left + (L.w - 1012 * k - L.left - w) / 2, y: (L.h - w * pic.h / pic.w) / 2 + 20 * k, w, h: w * pic.h / pic.w } : null;
}

function compact(p, t, d, L, pics, fx) {
    const s = texts(d), k = scale(L), r = p.at(L.w, 0, k), h = L.h / k, e = (y) => EDGE + y * LEAN;
    backdrop(p, t, L);
    panel(r, t, [[e(0), 0], [0, 0], [0, h], [e(h), h]], [[e(0), 0], [e(h), h]], 12);
    const c = spot(L, pics);
    if (c) car(p, t, c.x, c.y, c.w, pics.has.car7, pics.has.lights7, fx.lights);

    // the title stays left of BMW's status corner
    r.text('M POWER', A, 52, 36, t.text, { font: 'bold', spacing: 3 });
    r.rect(A, 71, 340, 3, t.rule);
    if (d.demo) demoTag(r, t, A + 340, 52, 30, 'right');
    const w = r.text(s.name, A, 144, 58, t.text, { font: 'bold', spacing: 1 });
    if (s.box) r.text(s.box, A + w + 26, 144, 30, t.dim, { font: 'bold', spacing: 2 });

    reading(r, t, A, 210, 'VEHICLE SPEED', s.speed, s.u.speed, 112, 98);
    reading(r, t, A, 400, 'ENGINE OIL', s.oil, s.u.oil, 66, 62);
    reading(r, t, A, 526, 'ODOMETER', s.odo, s.u.way, 66, 62);
    reading(r, t, B, 210, 'FUEL REMAINING', s.fuel, s.u.fuel, 66, 62);
    fuelBar(r, t, B, 292, 440, 26, s);
    reading(r, t, B, 400, 'GEAR', s.gear, '', 66, 62);
    reading(r, t, B, 526, 'ESTIMATED RANGE', s.range, s.u.way, 66, 62);
}

/** The headlights alone, where they are on the page: while the rest is still dark. */
function lightsOnly(p, t, L, pics, a) {
    const c = spot(L, pics), li = pics.has.lights7;
    if (c && li && a > 0) { p.alpha(a * t.lights); p.image(li.id, c.x, c.y, c.w, c.h); p.alpha(1); }
}
module.exports = { compact, lightsOnly };
