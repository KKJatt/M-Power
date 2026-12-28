'use strict';
/**
 * triplist.js - the Trips page: the drive going on, what today, the last days and everything add up to, and the last drives.
 * What it shows is recorded in trips.js.
 */
const { commas } = require('./units');
const { backdrop, demoTag } = require('./backdrop');

const SMALL = { font: 'label' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const none = (v) => v === null || v === undefined;
const two = (n) => (n < 10 ? '0' : '') + n;
const length = (ms) => { const m = Math.floor(ms / 60000); return Math.floor(m / 60) + ':' + two(m % 60); };
const hour = (at, metric) => { const d = new Date(at), h = d.getHours(), m = two(d.getMinutes()); return metric ? two(h) + ':' + m : (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); };
const day = (at, now) => { const d = new Date(at); return d.toDateString() === new Date(now).toDateString() ? 'Today' : MONTHS[d.getMonth()] + ' ' + d.getDate(); };

/** The page's words. */
function texts(d) {
    const U = d.units, T = d.trips || { cur: null, last: [], totals: [], price: null }, now = Date.now();
    const n = (u, v, places) => { const s = U.text(u, v, places), q = s.split('.'); return s === '--' ? s : commas(q[0]) + (q[1] ? '.' + q[1] : ''); };
    const far = (v) => n('mi', v, v !== null && U.of('mi', v) >= 1000 ? 0 : 1), money = (v) => (none(v) ? '--' : v >= 1000 ? commas(v.toFixed(0)) : v.toFixed(2));
    const cur = T.cur || T.last[0] || null, on = !!T.cur, z = cur || {}, vol = (v) => n('gal', none(v) ? null : v, !none(v) && U.of('gal', v) >= 1000 ? 0 : 1);
    const cells = [
        ['Distance', cur ? far(z.mi) : '--', U.name('mi')], ['Average', cur ? n('mpg', z.mpg) : '--', U.name('mpg')],
        ['Driving time', cur ? length(z.driveMs) : '--', 'h'], ['Fuel used', vol(z.gal), U.name('gal')], ['Cost', money(z.cost), '$'],
        ['Average speed', cur ? n('mph', z.speed) : '--', U.name('mph')], ['Top speed', cur ? n('mph', z.top) : '--', U.name('mph')], ['Standing', cur ? length(z.idleMs) : '--', 'h'],
    ];
    const line = (x) => [far(x.mi), vol(x.gal), n('mpg', x.mpg), money(x.cost)];
    // all time is the car's own (feed.js _life); without its odometer, what was recorded
    const car = T.car || null, all = car ? { n: 1, mi: car.mi, gal: car.gal, mpg: car.mpg, cost: none(car.gal) || none(T.price) ? null : car.gal * T.price } : T.totals[3];
    // what the numbers leave out, or why there are none
    const dark = T.totals.length ? T.totals[car ? 2 : 3].dark : 0;
    const note = !d.records ? 'Recording is off. Turn it on in Settings.' : !cur ? 'A trip starts by itself when you drive.' : dark > 0.5 && U.of('mi', dark) >= 1 ? 'No fuel reading for ' + n('mi', dark, 0) + ' ' + U.name('mi') + (car ? ' of these 30 days.' : ' since install.') : none(T.price) ? 'Type your gas price in Settings to see the cost.' : '';
    return {
        title: on ? 'THIS TRIP' : cur ? 'LAST TRIP' : 'THIS TRIP', since: cur ? (on ? 'since ' : day(z.start, now) + ', ') + hour(z.start, U.metric) : '', cells, note,
        units: [U.name('mi'), U.name('gal'), U.name('mpg'), '$'],
        totals: ['Today', '7 days', '30 days', car ? 'All time' : 'Since install'].map((name, i) => [name, i === 3 && car ? (car.worked ? 'fuel estimated' : 'from the car') : ''].concat((i === 3 ? all : T.totals[i]) && (i === 3 ? all : T.totals[i]).n ? line(i === 3 ? all : T.totals[i]) : ['--', '--', '--', '--'])),
        last: T.last.map((x) => [day(x.start, now), hour(x.start, U.metric)].concat(line(x))),
    };
}

function layout(L) {
    if (L.id8) {
        const tall = L.h > 800, top = tall ? 160 : 86;
        return { top, head: tall ? 128 : 62, h: L.h - top - (tall ? 40 : 14), name: 28, label: 32, size: 54, big: tall ? 132 : 112, unit: 27, cell: 50, blocks: [{ x: 60, w: 860 }, { x: 1000, w: 840 }, { x: 1920, w: 900 }], gap: 80, day: 0.27, small: 24 };
    }
    const k = Math.min(1, L.h / 636), x = L.left + 26, w = L.w - x - 26, g = 40;
    const a = w * 0.3, b = (w - a - 2 * g) * 0.49;
    return { top: 130 * k, head: 112 * k, h: L.h - 142 * k, name: 23 * k, label: 23 * k, size: 38 * k, big: 76 * k, unit: 20 * k, cell: 30 * k, blocks: [{ x, w: a }, { x: x + a + g, w: b }, { x: x + a + b + 2 * g, w: w - a - b - 2 * g }], gap: g, day: 0.27, small: 18 * k };
}

/** A table: five rows, a name (and the time under it), then distance, fuel, average and cost under one another. */
function table(p, t, G, b, title, units, rows) {
    const step = G.h / 5, first = b.w * G.day, cw = (b.w - first) / 4, right = (i) => b.x + first + cw * (i + 1);
    p.text(title, b.x, G.head, G.name, t.sel, { font: 'bold', spacing: 2 });
    units.forEach((u, i) => p.text(u, right(i), G.head, Math.min(G.unit, G.unit * cw * 0.92 / Math.max(1, p.width(u, G.unit, SMALL))), t.dim, { font: 'label', align: 'right' }));
    p.rect(b.x, G.head + G.name * 0.56, b.w, 2, t.edge);
    rows.forEach((r, i) => {
        const y = G.top + i * step, mid = y + step / 2;
        if (i) p.rect(b.x, y, b.w, 1.5, t.edge);
        if (r[1]) { p.text(r[0], b.x, mid - G.small * 0.15, G.label, t.text, SMALL); p.text(r[1], b.x, mid + G.small * 1.15, G.small, t.dim, SMALL); } else p.text(r[0], b.x, mid + G.label * 0.36, G.label, t.text, SMALL);
        r.slice(2).forEach((v, j) => { const w = p.width(v, G.cell, { font: 'num' }), z = Math.min(G.cell, G.cell * cw * 0.9 / w); p.text(v, right(j), mid + G.cell * 0.36, z, v === '--' ? t.dim : t.text, { font: 'num', align: 'right' }); });
    });
}

function trips(p, t, d, L) {
    const s = texts(d), G = layout(L), b = G.blocks[0];
    backdrop(p, t, L);
    [1, 2].forEach((i) => p.rect(G.blocks[i].x - G.gap / 2, G.top, 1.5, G.h, t.edge));
    p.text(s.title, b.x, G.head, G.name, t.sel, { font: 'bold', spacing: 2 });
    p.text(s.since, b.x + b.w, G.head, G.unit, t.dim, { font: 'label', align: 'right' });
    p.rect(b.x, G.head + G.name * 0.56, b.w, 2, t.edge);
    // two large ones, then two rows of three
    const cell = (c, x, y, w, size) => {
        p.text(c[0], x, y + G.label * 1.15, G.label, t.dim, SMALL);
        const base = y + G.label * 1.15 + size * 0.98, money = c[2] === '$' && c[1] !== '--', wide = p.width(c[1], size, { font: 'num' }) + p.width(c[2], G.unit, SMALL) + G.unit * 0.7, z = size * Math.min(1, w * 0.97 / wide);
        const at = money ? p.text('$', x, base, z * 0.72, t.text, SMALL) + z * 0.06 : 0, nw = p.text(c[1], x + at, base, z, c[1] === '--' ? t.dim : t.text, { font: 'num' });
        if (!money) p.text(c[2], x + nw + G.unit * 0.4, base, G.unit, t.dim, SMALL);
    };
    const tall = G.h * 0.4, low = G.h * 0.3;
    [0, 1].forEach((i) => cell(s.cells[i], b.x + i * b.w * 0.54, G.top + 4, b.w * (i ? 0.46 : 0.52), G.big));
    s.cells.slice(2).forEach((c, i) => { const y = G.top + tall + Math.floor(i / 3) * low; if (!(i % 3)) p.rect(b.x, y - 2, b.w, i ? 1.5 : 3, i ? t.edge : t.arc); cell(c, b.x + (i % 3) * b.w / 3, y + G.label * 0.15, b.w / 3 - G.unit * 0.5, G.size); });
    table(p, t, G, G.blocks[1], 'TOTALS', s.units, s.totals);
    table(p, t, G, G.blocks[2], 'LAST TRIPS', s.units, s.last);
    const m = G.blocks[1], step = G.h / 5;
    if (s.note) {
        p.rect(m.x, G.top + 4 * step, m.w, 1.5, t.edge);
        const z = Math.min(G.label * 0.92, G.label * 0.92 * m.w / p.width(s.note, G.label * 0.92, SMALL));
        p.text(s.note, m.x, G.top + 4.5 * step + z * 0.36, z, t.dim, SMALL);
    }
    if (!s.last.length) p.text('None yet.', G.blocks[2].x, G.top + step / 2 + G.label * 0.36, G.label, t.dim, SMALL);
    if (d.demo) { if (L.id8) demoTag(p, t, b.x + b.w * 0.5, G.head, 30, 'center'); else demoTag(p, t, b.x, 56, 30); }
}

module.exports = { trips, texts, layout };
