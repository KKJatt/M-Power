'use strict';
/** backdrop.js - what every page has behind it. */
const G = require('./kit/gauges');

function backdrop(p, t, L) {
    p.grad(0, 0, L.w, L.h, [[0, t.bg0], [1, t.bg1]]);
}

/** A side panel: a slanted sheet with a fine edge, and in Fiona and Kyalami a seam along it. pts: 4 corners; edge: the two along the seam. */
function panel(p, t, pts, edge, inset) {
    p.quad(pts, t.panel);
    p.line(edge[0][0], edge[0][1], edge[1][0], edge[1][1], 2, t.edge);
    if (t.stitch) {
        const d = inset || 10;
        G.stitch(p.cv, p.x(edge[0][0] + d), p.y(edge[0][1]), p.x(edge[1][0] + d), p.y(edge[1][1]), t.stitch, 15 * p.k, 10 * p.k, 2.2 * p.k);
    }
}

/** DEMO, always the same words and colour. */
function demoTag(p, t, x, y, size, align) {
    p.text('DEMO', x, y, size, t.warn, { font: 'bold', align: align || 'left', spacing: size * 0.12 });
}

module.exports = { backdrop, panel, demoTag };
