'use strict';
/**
 * details.js - Details: all the engine computer tells, on one page. Eight groups in six columns, and a table for the cylinders under
 * the first two. Each value stays until its next reading; one older than a minute is dimmed, and one this car does not have stays "--".
 */
const { GROUPS, CYLINDERS, about } = require('./engine');
const { written } = require('./fuelair');
const { backdrop, demoTag } = require('./backdrop');

const SMALL = { font: 'label' }, BOLD = { font: 'bold' };
const COLUMNS = [['engine'], ['service'], ['temps'], ['oil', 'valves'], ['fuel'], ['boost', 'spark']], ROWS = 15, TABLE = 11;     // TABLE: the row its heading is in

function layout(L) {
    const id8 = L.id8, k = id8 ? 1 : Math.min(1, L.h / 636), tall = id8 && L.h > 800, x = id8 ? 60 : L.left + 26, w = L.w - x - (id8 ? 60 : 26), gap = id8 ? 52 : 32, n = COLUMNS.length;
    const top = id8 ? (tall ? 50 : 10) : 74 * k, step = (L.h - top - (id8 ? (tall ? 40 : 8) : 6 * k)) / ROWS;
    return { x, w, top, gap, step, cw: (w - (n - 1) * gap) / n, head: id8 ? 26 : 19 * k, label: id8 ? 26 : 18 * k, size: id8 ? (tall ? 36 : 33) : 24 * k, unit: id8 ? 20 : 14 * k };
}

/** The page's words: { groups: { key: [[label, value, unit], ...] }, table: [[label, value of cylinder 1, ...], ...] } */
function texts(d) {
    const vals = d.vals || {}, has = (k) => vals[k] !== undefined, groups = {};
    GROUPS.forEach((g) => { groups[g.key] = g.list.filter(has).map((k) => { const w = written(k, vals[k], d.units); return [about(k).name, w.v, w.u, !!(d.old && d.old[k])]; }); });
    return { groups, table: CYLINDERS.map((c) => [c[0]].concat(c[1].map((k) => (has(k) ? written(k, vals[k], d.units).v : '')))) };
}

function details(p, t, d, L) {
    const G = layout(L), s = texts(d), colX = (c) => G.x + c * (G.cw + G.gap), base = (row, size) => G.top + (row + 0.5) * G.step + size * 0.36;
    const value = (v, x, row, old) => p.text(v, x, base(row, G.size), G.size, old || v === '--' ? t.dim : t.text, { font: /[A-Za-z]/.test(v) ? 'bold' : 'num', align: 'right' });
    const heading = (name, x, row, w) => { p.text(name, x, base(row, G.head), G.head, t.sel, BOLD); p.rect(x, G.top + (row + 1) * G.step - 3, w, 2, t.edge); };
    backdrop(p, t, L);
    COLUMNS.forEach((keys, c) => {
        const x = colX(c), col = G.unit * 2.9;
        let row = 0;
        // (the line between two columns; the table goes through under the first two)
        if (c) p.rect(x - G.gap / 2, G.top + 6, 1.5, G.step * (c === 1 ? TABLE - 0.5 : ROWS) - 12, t.edge);
        keys.forEach((key) => {
            const g = GROUPS.find((q) => q.key === key);
            heading(g.name, x, row++, G.cw);
            s.groups[key].forEach((r) => {
                // (units in a column of their own, so the numbers end under one another)
                const uw = p.width(r[2], G.unit, SMALL), room = col - G.unit * 0.4, w = p.width(r[1], G.size, { font: 'num' }), lw = p.width(r[0], G.label, SMALL), most = G.cw - col - w - G.unit * 0.6;
                p.text(r[0], x, base(row, G.label), lw > most ? G.label * most / lw : G.label, t.dim, SMALL);
                value(r[1], x + G.cw - col, row, r[3]);
                p.text(r[2], x + G.cw - room, base(row, G.size), uw > room ? G.unit * room / uw : G.unit, t.dim, SMALL);
                row++;
            });
        });
    });
    const x = colX(0), w = 2 * G.cw + G.gap, first = w * 0.17, cw = (w - first) / 6;
    heading('Cylinders', x, TABLE, w);
    for (let i = 0; i < 6; i++) p.text(String(i + 1), x + first + cw * (i + 1), base(TABLE, G.head), G.head, t.dim, { font: 'bold', align: 'right' });
    s.table.forEach((r, j) => { p.text(r[0], x, base(TABLE + 1 + j, G.label), G.label, t.dim, SMALL); r.slice(1).forEach((v, i) => { if (v) value(v, x + first + cw * (i + 1), TABLE + 1 + j); }); });
    if (d.demo) { if (L.id8) demoTag(p, t, x + G.cw, base(0, G.head), G.head, 'right'); else demoTag(p, t, L.left + 26, 50, 30); }
}

module.exports = { details, texts, layout };
