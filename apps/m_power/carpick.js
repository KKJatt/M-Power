'use strict';
/**
 * carpick.js - the car and its transmission on one page of Settings: every choice of both, one tap each.
 */
const { pill, TOP } = require('./kit/sheet');

const ink = (t) => t.ink || '#ffffff';
const BOX_X = 44, BOX_W = 340, CAR_X = 424, RIGHT = 1560, COLS = 3, Y = TOP + 66, BOTTOM = 512, GAP = 8;

/** o: { settings } */
function carSheet(o) {
    const { settings } = o, box = settings.item('gearbox'), car = settings.item('model');
    // the controller: Back (-1), the transmissions, then the cars (the manual ones are near the top of those)
    const all = box.options.map((x) => ['gearbox', x]).concat(car.options.map((x) => ['model', x]));
    const B = box.options.length, N = all.length, rows = Math.ceil(car.options.length / COLS);
    const pick = (i) => { const [key, x] = all[i]; if (settings.get(key) !== x[0]) settings.set(key, x[0], 'user'); return null; };
    return {
        title: 'Car', focus: B + Math.max(0, car.options.findIndex((x) => x[0] === settings.get('model'))), hand: false,
        draw(r, t) {
            r.clear(t.bg);
            r.text(box.label, BOX_X, TOP + 40, 32, t.text, { font: 'bold' });
            r.text(car.label, CAR_X, TOP + 40, 32, t.text, { font: 'bold' });
            const cw = (RIGHT - CAR_X + GAP) / COLS, ch = (BOTTOM - Y + GAP) / rows;
            return all.map(([key, x], i) => {
                const n = i - B, left = key === 'gearbox';
                const bx = left ? BOX_X : CAR_X + (n % COLS) * cw, by = left ? Y + i * ch : Y + Math.floor(n / COLS) * ch;
                const w = left ? BOX_W : cw - GAP, h = ch - GAP;
                pill(r, t, bx, by, w, h, x[1], settings.get(key) === x[0]);
                if (this.hand && i === this.focus) r.strokeRoundRect(bx - 4, by - 4, w + 8, h + 8, 9, 2.5, ink(t));
                return { x: bx - GAP / 2, y: by - GAP / 2, w: w + GAP, h: h + GAP, act: () => { this.focus = i; return pick(i); } };
            });
        },
        move(d) { this.hand = true; this.focus = Math.max(-1, Math.min(N - 1, this.focus + d)); },
        press() { this.hand = true; return this.focus < 0 ? 'close' : pick(this.focus); },
        back: () => 'close',
        top() { return this.focus < 0; },
        end() { return this.focus >= N - 1; },
    };
}

/** The Car row: "G80 M3, Manual"; "Detect automatically" once when both are left to it. */
function carName(settings) {
    const car = settings.display('model'), box = settings.display('gearbox');
    return car === box ? car : car + ', ' + box;
}

module.exports = { carSheet, carName };
