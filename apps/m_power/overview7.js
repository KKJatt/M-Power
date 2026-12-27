'use strict';
/**
 * overview7.js - Overview for iDrive 7's smaller screen: its own arrangement of the same readings.
 */
const { backdrop, demoTag } = require('./backdrop');
const { texts, reading, fuelBar, car } = require('./overview');

function spot(L, pics) { const w = 760, pic = pics.has.car7; return pic ? { x: L.left + 30, y: (L.h - w * pic.h / pic.w) / 2 + 30, w, h: w * pic.h / pic.w } : null; }

function compact(p, t, d, L, pics, fx) {
    const s = texts(d);
    backdrop(p, t, L);
    const c = spot(L, pics);
    if (c) car(p, t, c.x, c.y, c.w, pics.has.car7, pics.has.lights7, fx.lights);
    p.text(s.name, 960, 140, 54, t.text, { font: 'bold' });
    reading(p, t, 960, 230, 'VEHICLE SPEED', s.speed, 'mph', 92, 84);
    reading(p, t, 960, 400, 'ENGINE OIL', s.oil, '\u00b0F', 64, 60);
    reading(p, t, 1420, 230, 'FUEL REMAINING', s.fuel, 'gal', 64, 60);
    fuelBar(p, t, 1420, 310, 440, 26, s);
    reading(p, t, 1420, 400, 'GEAR', s.gear, '', 64, 60);
    reading(p, t, 1420, 520, 'ESTIMATED RANGE', s.range, 'mi', 64, 60);
    if (d.demo) demoTag(p, t, 1300, 56, 30, 'right');
}
function lightsOnly(p, t, L, pics, a) {
    const c = spot(L, pics), li = pics.has.lights7;
    if (c && li && a > 0) { p.alpha(a * t.lights); p.image(li.id, c.x, c.y, c.w, c.h); p.alpha(1); }
}
module.exports = { compact, lightsOnly };
