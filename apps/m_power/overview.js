'use strict';
/**
 * overview.js - the car at a glance: the car in the middle, its speed and oil on the left, fuel, gear and range on the
 * right. The layout follows the Overview of bdangal/g80-apps (a look, not its code).
 *
 *   overview(pen, theme, data, L, pics, fx)   L: { w, h, id8, left, top, statusX }; fx: { lights 0..1 } while it lights up
 */
const { ID } = require('./pictures');
const { backdrop, panel, demoTag } = require('./backdrop');

const int = (v) => (v === null || v === undefined ? '--' : String(Math.round(v)));
const LABEL = { font: 'bold', spacing: 1 };

/** The texts of the page (main.js draws again only when one changes). */
function texts(d) {
    return {
        name: d.name, box: d.box === 'M' ? 'MANUAL' : d.box === 'A' ? 'AUTOMATIC' : '',
        speed: int(d.speed), oil: int(d.oil), fuel: d.fuel === null ? '--' : d.fuel.toFixed(d.units.places('gal')), range: int(d.range),
        odo: d.odo === null ? '--' : int(d.odo), gear: d.gear === null ? '--' : d.gear,
        part: d.fuel !== null && d.dials.tank ? Math.round(Math.min(1, d.fuel / d.dials.tank) * 500) / 500 : null, tank: d.dials.tank || 0,
        u: { speed: d.units.name('mph'), oil: d.units.name('\u00b0F'), fuel: d.units.name('gal'), way: d.units.name('mi') },
    };
}

/** A label over its number; y: the label's baseline. */
function reading(p, t, x, y, label, value, unit, size, gap) {
    const font = /[A-Z]/.test(value) ? 'bold' : 'num';                // (the number font has no letters: P, R, N)
    p.text(label, x, y, 30, t.dim, LABEL);
    const vy = y + gap, w = p.text(value, x - size * 0.04, vy, size, value === '--' ? t.dim : t.text, { font });
    if (unit) p.text(unit, x + w + size * 0.2, vy, Math.max(34, size * 0.36), t.dim, { font: 'label' });
    return vy;
}

/** The fuel bar: slanted, with fine ticks. Only where the tank's size is known: an empty bar would say an empty tank. */
function fuelBar(p, t, x, y, w, h, s) {
    if (!s.tank) return;
    const sl = h * 0.42, body = (a, b, c) => p.quad([[x + sl + a, y], [x + sl + b, y], [x + b, y + h], [x + a, y + h]], c);
    const W = w - sl;
    body(0, W, t.edge);
    p.quad([[x + sl + 2.2, y + 2], [x + w - 2.8, y + 2], [x + W - 2.2, y + h - 2], [x + 2.8, y + h - 2]], t.bg);
    if (s.part !== null && s.part > 0) {
        const f = 6 + (W - 12) * s.part, i = 6;
        const at = (a, q) => x + sl * (1 - q) + a;
        p.quad([[at(6, i / h), y + i], [at(f, i / h), y + i], [at(f, 1 - i / h), y + h - i], [at(6, 1 - i / h), y + h - i]], t.arc);
        p.line(at(f, -0.12), y - h * 0.12, at(f, 1.12), y + h * 1.12, 4, t.ink);
    }
    for (let i = 0; i <= 10; i++) p.rect(x + W * i / 10 - 1, y + h + 6, 2, i % 5 ? 6 : 10, t.dim);
    p.text('0', x, y + h + 40, 24, t.dim, { font: 'label' });
    p.text(String(s.tank), x + W, y + h + 40, 24, t.dim, { font: 'label', align: 'right' });
}

function car(p, t, x, y, w, pic, lights, on) {
    const h = w * pic.h / pic.w;
    // the light behind it, so the matte black stands out
    p.alpha(t.lightA); p.image(ID.light, x - w * 0.42, y - h * 0.44, w * 1.84, h * 1.75); p.alpha(1);
    p.alpha(t.lightA * 0.8); p.image(ID.light, x + w * 0.02, y - h * 0.32, w * 0.96, h * 0.95); p.alpha(1);
    p.image(pic.id, x, y, w, h);
    if (lights && on > 0) { p.alpha(on * t.lights); p.image(lights.id, x, y, w, h); }
    p.alpha(1);
}

/** Sizes and places: the page's normal height, or the whole screen (more height: all of it larger, nothing stretched). */
function layout(L) {
    const tall = L.h > 800;
    // k: the two side blocks' scale; car: the picture's width; x, bar: the right block's left edge and its bar's width;
    // mid: the car's middle, the screen's own; edge: how far the side
    // panels' edges are from it at the top, slanted by lean
    return tall ? { k: 1.22, car: 1060, carY: 118, mid: L.w / 2, x: -640, bar: 556, edge: 509, lean: 0.1, odo: 836 } : { k: 1, car: 864, carY: 84, mid: L.w / 2, x: -732, bar: 640, edge: 510, lean: 0.16, odo: 646 };
}

function wide(p, t, d, L, pics, fx) {
    const s = texts(d), M = layout(L), k = M.k, oy = Math.max(0, Math.round((L.h - 676 * k) / 2) - (k > 1 ? 6 : 0));
    backdrop(p, t, L);
    // the two sides, each its own block from the screen's edge; the car in the middle
    const l = p.at(0, oy, k), r = p.at(L.w, oy, k), e = (y) => M.edge + y * M.lean, a = (y) => M.mid - e(y), b = (y) => M.mid + e(y);
    panel(p, t, [[0, 0], [a(0), 0], [a(L.h), L.h], [0, L.h]], [[a(0), 0], [a(L.h), L.h]], -12);
    panel(p, t, [[b(0), 0], [L.w, 0], [L.w, L.h], [b(L.h), L.h]], [[b(0), 0], [b(L.h), L.h]], 12);
    const pic = (k > 1 && pics.has.full8) || pics.has.car8;
    if (pic) car(p, t, M.mid - M.car / 2, M.carY, M.car, pic, pics.has.lights8, fx.lights);

    l.text('M POWER', 48, 60, 46, t.text, { font: 'bold', spacing: 3 });
    l.rect(48, 84, 502, 3, t.rule);
    l.text(s.name, 66, 184, 72, t.text, { font: 'bold', spacing: 1 });
    if (s.box) l.text(s.box, 68, 236, 32, t.dim, { font: 'bold', spacing: 2 });
    reading(l, t, 68, 314, 'VEHICLE SPEED', s.speed, s.u.speed, 118, 104);
    reading(l, t, 68, 506, 'ENGINE OIL', s.oil, s.u.oil, 84, 78);

    reading(r, t, M.x, 132, 'FUEL REMAINING', s.fuel, s.u.fuel, 84, 78);
    fuelBar(r, t, M.x, 232, M.bar, 32, s);
    reading(r, t, M.x, 362, 'GEAR', s.gear, '', 84, 78);
    reading(r, t, M.x, 506, 'ESTIMATED RANGE', s.range, s.u.way, 84, 78);
    if (d.demo) { demoTag(r, t, -60, 60, 36, 'right'); r.rect(-550, 84, 490, 3, t.rule); }
    p.text('ODO  ' + s.odo + ' ' + s.u.way, M.mid, M.odo, 28 * k, t.dim, { font: 'bold', align: 'center', spacing: 1 });
}

/** The headlights alone, where they are on the page: while the rest is still dark. */
function lightsOnly(p, t, L, pics, a) {
    const M = layout(L), pic = pics.has.car8, li = pics.has.lights8;
    if (!pic || !li || !(a > 0)) return;
    p.alpha(a * t.lights); p.image(li.id, M.mid - M.car / 2, M.carY, M.car, M.car * pic.h / pic.w); p.alpha(1);
}

module.exports = { lightsOnly, wide, texts, reading, fuelBar, car, int, LABEL };
