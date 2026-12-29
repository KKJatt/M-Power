'use strict';
/**
 * check.js - the Check page (Settings): what the car really sends. Four parts: every signal, the boost test, the
 * gear test and the engine computer's answers, with the iDrive version, the car and the app's version over all of them. The page to photograph
 * to show what works, so the raw values are here as they came.
 */
const { withAlpha } = require('./kit/canvas');
const { pill, TOP } = require('./kit/sheet');
const { units } = require('./units');
const { MORE } = require('./boost');
const { steady } = require('./kit/steady');
const { RAW_LIST, about, decode, read } = require('./engine');
const { written } = require('./fuelair');
const { when } = require('./common');

const W = 1600, LEFT = 40, RIGHT = 1560;
const ALL_PARTS = ['Signals', 'Boost test', 'Gear test', 'Engine values', 'M Mode'];   // (M Mode: iDrive 8 only)
const PROBE_OLD = 10000;               // an answer of the engine computer from longer ago is marked as old: each comes round in two or three seconds
let drawnT = 0;
/** The check page is open now. */
const checking = () => steady() - drawnT < 700;

const ink = (t) => t.ink || '#ffffff';
const box = { M: 'manual', A: 'automatic', '': '--' };
const age = (ms) => (ms === null ? '--' : ms < 10000 ? (ms / 1000).toFixed(1) + ' s' : ms < 600000 ? Math.round(ms / 1000) + ' s' : 'old');
const PID = (p) => (p === null ? '--' : 'PID ' + ('0' + p.toString(16).toUpperCase()).slice(-2));
const BOLD = { font: 'bold' };

function fit(r, s, size, w, o) { const x = r.textWidth(s, size, o); return x > w ? size * w / x : size; }

function tile(r, t, x, y, w, h, label, value, o) {
    o = o || {};
    r.fillRect(x, y, w, 1.5, t.line);
    r.text(label, x, y + 33, 21, t.dim, BOLD);
    const size = fit(r, value, o.size || 38, w - 12, BOLD);
    r.text(value, x, y + h - 20, size, value === '--' ? t.dim : t.text, BOLD);
}

const STATE = { 1: 'parked', 2: 'parked', 3: 'parked', 5: 'ignition off', 7: 'ignition on', 8: 'starting', 10: 'ready to drive', 12: 'switching off' };
const TOOL = { none: 'not installed: add "Stay in M Sport" in the Store', silent: 'installed, not answering' };

/** The M Mode part's lines, [name, text]. m: mmode.js. Unknown shows "--" or the reason. */
function mmodeRows(m, metric) {
    const s = m.state, car = s && s.car, at = (t) => when(t, metric);
    const rows = [['Tool', s ? 'running, version ' + s.version : TOOL[m.tool] || '--'],
        ['Now', s ? s.now : '--'],
        ['Car', car ? (car.answering ? 'answering' : 'not answering') + '  \u00b7  M Mode ' + (s.mode || '--') + '  \u00b7  M1 / M2 ' + s.setup + '  \u00b7  ' + (STATE[s.cond] || '--') : '--'],
        ['Raw bytes', car && car.raw ? car.raw : '--'],
        ['Command', car ? (car.found ? 'found' : 'not found') + '  \u00b7  ' + (car.command || '--') + '  \u00b7  layout: ' + car.layout : '--'],
        ['Last start', s && s.start ? at(s.start.at) + '  \u00b7  ' + s.start.tries + (s.start.tries === 1 ? ' try' : ' tries') + '  \u00b7  ' + s.start.result : '--']];
    const changes = s ? s.changes.slice().reverse() : [];
    rows.push(['Changes', changes.length ? 'the last ' + changes.length + ', newest first' : 'none yet']);
    changes.forEach((c) => {
        rows.push([at(c.t), c.from + ' to ' + c.to + '  \u00b7  M1 / M2 ' + c.m + '  \u00b7  ' + c.did]);
        rows.push(['', 'before  ' + (c.before || '--')]);
        rows.push(['', 'after   ' + (c.after || '--')]);
    });
    return rows;
}

const hex = (b) => b.map((x) => ('0' + x.toString(16).toUpperCase()).slice(-2)).join(' ');

/** One row of Engine values: what came back for x (engine.js RAW_LIST), and what it reads as. -> [answer, reads as] */
function answer(x, got, U) {
    if (!got) return ['not asked yet', '--'];
    const u = got.uds;
    if (!u) return ['no answer', '--'];
    const old = got.lost || steady() - got.t > PROBE_OLD ? '  (old)' : '';
    if (u[0] === 0x7F) return ['refused, code ' + hex(u.slice(2, 3)) + old, '--'];
    const d = u.slice(3), say = (v) => { const w = written(x.k, v, U); return w.v + (w.u ? ' ' + w.u : ''); }, raw = hex(d) + old;
    if (!x.k) return [raw, ''];                 // (bytes only: they get the rest of the row, some answers are long)
    const good = read(x.k, x.way, d);
    if (good !== null) return [raw, say(good)];
    const r = decode(x.way, d);
    return [raw, r === null ? 'no reading in it' : say(about(x.k).conv(r)) + ', not possible'];
}

/** feed: feed.js; info: { version, id8() } */
function checkSheet(feed, info) {
    let part = 0, y0 = 0, most = 0, focus = 0, hand = false;
    const PARTS = ALL_PARTS.slice(0, info.id8() && info.mmode ? 5 : 4);
    const BELOW = PARTS.length;          // the knob's place under the parts: the list, Start over, or ROAD's button
    feed.probeOn = false;
    const U = () => units(feed.settings.get('units') === 'metric'), psi = (v) => (v === null ? '--' : U().text('psi', v) + ' ' + U().name('psi'));
    const choose = (i) => { part = i; y0 = 0; feed.probeOn = i === 3; };

    const drawSignals = (r, t, top, bottom) => {
        const X = [LEFT + 16, 420, 640, 900, 1190, 1390], head = ['Signal', 'Car answers', 'Raw value', 'Converted', 'Age', 'Per second'];
        head.forEach((h, i) => r.text(h, X[i], top + 22, 21, t.dim, BOLD));
        const b = feed.boost, now = steady(), live = b.value(now);
        const rows = feed.signals().map((s) => [s.name, s.answers, s.raw, s.value, age(s.age), s.rate.toFixed(1)]);
        const hp = feed.power(now);           // (the car's own, in demo mode too)
        rows.splice(3, 0, ['Horsepower', hp === null ? '--' : 'yes', 'torque x rpm', hp === null ? '--' : U().text('hp', hp) + ' ' + U().name('hp'), '', '']);
        rows.push(['Boost, engine computer', b.pid === null ? (b.on ? b.status() : 'off') : 'yes', b.raw ? hex(b.raw) : '--', psi(live), age(b.t ? now - b.t : null), b.rate(now).toFixed(1)]);
        rows.push(['Outside air pressure', b.air === null ? '--' : 'yes', b.air === null ? '--' : String(b.air) + ' kPa', b.air === null ? '--' : psi(b.air * 0.1450377), age(b.airT ? now - b.airT : null), '']);
        Object.keys(MORE).forEach((k) => { const x = b.got[k], v = b.extra(k, now), u = { load: '%', intake: '\u00b0F', volts: 'V' }[k]; rows.push([MORE[k].name, x ? 'yes' : b.no[k] >= 3 ? 'refused' : b.on ? 'looking' : 'off', x ? hex(x.raw) : '--', v === null ? '--' : (k === 'intake' ? U().text(u, v) : v.toFixed(k === 'volts' ? 1 : 0)) + ' ' + U().name(u), age(x ? now - x.t : null), '']); });
        const fuel = b.job('fuel'), use = b.now('fuel', now);
        rows.push(['Fuel use, engine computer', fuel.raw ? 'yes' : fuel.refused ? 'refused' : b.on ? 'looking' : 'off', fuel.raw ? hex(fuel.raw) : '--', use === null ? '--' : use.toFixed(1) + ' L an hour', age(fuel.raw ? now - fuel.t : null), '']);
        feed.gears().list.forEach((g) => rows.push(['Gear: ' + g.name, g.answers, g.raw, g.means + (g.used ? '  (used)' : ''), age(g.age), g.rate.toFixed(1)]));
        const H = 40, y1 = top + 36;
        most = Math.max(0, rows.length - Math.floor((bottom - y1) / H)) * H;
        y0 = Math.max(0, Math.min(most, y0));
        const from = Math.round(y0 / H) * H;                 // whole rows only: nothing is cut off at the edges
        rows.forEach((c, i) => {
            const y = y1 + i * H - from;
            if (y < y1 - 1 || y + H > bottom + 1) return;
            r.fillRect(LEFT, y, RIGHT - LEFT, 1.5, t.line);
            c.forEach((v, k) => {
                const w = (X[k + 1] || RIGHT) - X[k] - 16, s = String(v), bad = k === 1 && s !== 'yes';
                r.text(s, X[k], y + 28, fit(r, s, 24, w), bad || s === '--' ? t.dim : t.text);
            });
        });
        if (most > 0) {
            const h = bottom - y1, bh = h * h / (h + most);
            r.roundRect(W - 24, y1 + (h - bh) * (y0 / most), 6, bh, 3, withAlpha(ink(t), hand && focus === BELOW ? 0.8 : 0.3));
        }
    };

    const drawBoost = (r, t, top, bottom, targets) => {
        const b = feed.boost, now = steady(), v = b.value(now), sport = feed.signals().find((s) => s.key === 'sport');
        const g = 16, w = (RIGHT - LEFT - g * 2) / 3, h = Math.min(150, (bottom - top - g * 2) / 3.1), h2 = Math.min(110, (bottom - top - h - g * 2) / 2);
        const avg = b.average();
        tile(r, t, LEFT, top, w, h, 'Boost from the engine computer', psi(v), { size: 50 });
        tile(r, t, LEFT + w + g, top, w, h, 'Car\'s sport display, raw number', sport.raw, { size: 50 });
        r.text('scale not known', LEFT + (w + g) * 2 - g - 16, top + h - 20, 24, t.dim, { align: 'right' });
        tile(r, t, LEFT + (w + g) * 2, top, w, h, 'Sport display: how old, how often', age(sport.age) + '  \u00b7  ' + sport.rate.toFixed(1) + ' a second', { size: 36 });
        const small = [['In use', b.pid === null ? b.status() : PID(b.pid)], ['Readings a second', b.rate(now).toFixed(1)], ['Average answer time', avg === null ? '--' : Math.round(avg) + ' ms'],
            ['Slowest answer', b.slow ? Math.round(b.slow) + ' ms' : '--'], ['Missed answers', b.missed + ' of ' + b.sent], ['Refused', String(b.errors)],
            ['Measured pressure', b.kpa === null ? '--' : b.kpa.toFixed(1) + ' kPa'], ['Outside air', b.air === null ? '--' : b.air + ' kPa']];
        const cols = 5, w2 = (RIGHT - LEFT - g * (cols - 1)) / cols;
        small.forEach((s, i) => tile(r, t, LEFT + (i % cols) * (w2 + g), top + h + g + Math.floor(i / cols) * (h2 + g), w2, h2, s[0], s[1], { size: 32 }));
        const bx = LEFT + 4 * (w2 + g), by = top + h + g + h2 + g;
        pill(r, t, bx, by + h2 / 2 - 28, w2, 56, 'Start over', hand && focus === BELOW);
        targets.push({ x: bx, y: by, w: w2, h: h2, act: () => { b.reset(); return null; } });
        most = 0;
    };

    const drawGears = (r, t, top, bottom) => {
        const x = feed.gears(), g = 16, n = x.list.length, w = (RIGHT - LEFT - g * (n - 1)) / n, h = bottom - top - 98;
        x.list.forEach((s, i) => {
            const X = LEFT + i * (w + g), cx = X + w / 2;
            // the one in use: lighter, with the theme's line over it, as the page shown in the bar
            r.fillRect(X, top, w, h, withAlpha(ink(t), s.used ? 0.1 : 0.04));
            if (s.used) r.fillRect(X, top, w, 4, t.sel);
            const C = { align: 'center', font: 'bold' };
            r.text(s.name, cx, top + 34, 25, t.text, C);
            r.text('raw value', cx, top + 62, 19, t.dim, { align: 'center' });
            // a source with two parts: one under the other
            const parts = String(s.raw).split(' / '), two = parts.length > 1, size = two ? 34 : 60;
            parts.forEach((p, k) => r.text(p, cx, top + (two ? 96 + k * 35 : 120), fit(r, p, size, w - 28, BOLD), p === '--' ? t.dim : t.text, C));
            r.text('reads as', cx - 4, top + h - 42, 19, t.dim, { align: 'right' });
            r.text(s.means, cx + 12, top + h - 40, 34, s.means === '--' ? t.dim : t.text, { font: 'bold' });
            r.text(s.answers === 'yes' ? s.rate.toFixed(1) + ' a second' : s.answers, cx, top + h - 14, 19, t.dim, { align: 'center' });
        });
        const u = x.used, from = x.list.find((s) => s.used);
        const s = 'Display data, sent:  ' + feed.display.sent + '   \u00b7   asked:  ' + feed.display.asked; r.text(s, LEFT + 4, bottom - 66, fit(r, s, 19, RIGHT - LEFT - 8), t.dim);
        r.text('The main pages show:  ' + (u.text === null ? '--' : u.text) + (from ? '   (from ' + from.name + ')' : ''), LEFT + 4, bottom - 24, 30, t.text, BOLD);
        r.text('Clutch down, parked: go through N, 1 to 6 and R, a photo of each.', RIGHT, bottom - 25, 21, t.dim, { align: 'right' });
        most = 0;
    };

    const drawMMode = (r, t, top, bottom, targets) => {
        const m = info.mmode;
        m.poll();
        const rows = mmodeRows(m, U().metric);
        const H = 33, foot = 70, y1 = top, height = bottom - foot - y1;
        most = Math.max(0, rows.length - Math.floor(height / H)) * H;
        y0 = Math.max(0, Math.min(most, y0));
        const from = Math.round(y0 / H);
        rows.slice(from, from + Math.floor(height / H)).forEach((c, i) => {
            const y = y1 + i * H;
            r.fillRect(LEFT, y, RIGHT - LEFT, 1.5, t.line);
            if (c[0]) r.text(c[0], LEFT + 8, y + 25, 21, t.dim, BOLD);
            r.text(c[1], c[0] ? 260 : LEFT + 8, y + 25, fit(r, c[1], 22, RIGHT - (c[0] ? 260 : LEFT) - 16), t.text);
        });
        const by = bottom - 58, button = (label, x, w, mode, at) => {
            pill(r, t, x, by, w, 56, label, hand && focus === at);
            targets.push({ x, y: by - 6, w, h: 68, act: () => { m.press(mode); return null; } });
        };
        button('Switch to SPORT now', LEFT, 380, 'sport', BELOW);
        button('Switch to ROAD now', LEFT + 400, 380, 'road', BELOW + 1);
        const said = m.state && m.state.button ? m.state.button.to + ': ' + m.state.button.text : '';
        r.text(said, LEFT + 810, by + 36, fit(r, said, 24, RIGHT - LEFT - 820), t.text, BOLD);
    };

    const drawValues = (r, t, top, bottom) => {
        const n = Math.ceil(RAW_LIST.length / 2), W2 = (RIGHT - LEFT - 40) / 2, H = Math.min(40, Math.floor((bottom - top - 32) / n));
        RAW_LIST.forEach((x, i) => {
            const X = LEFT + Math.floor(i / n) * (W2 + 40), y = top + 32 + (i % n) * H, cell = (s, at, w, dim) => r.text(s, X + at, y + H - 10, fit(r, s, 23, w), dim || s === '--' ? t.dim : t.text);
            if (i % n === 0) ['Value', 'Car sends', 'Reads as'].forEach((h, k) => r.text(h, X + [0, 270, 510][k], top + 22, 21, t.dim, BOLD));
            const c = answer(x, feed.boost.probed[x.id], U());
            r.fillRect(X, y, W2, 1.5, t.line);
            cell((x.name || about(x.k).name) + '  ' + x.id, 0, 255);
            cell(c[0], 270, c[1] ? 225 : W2 - 270, !/^[0-9A-F]{2}/.test(c[0]));
            if (c[1]) cell(c[1], 510, W2 - 510);
        });
        most = 0;
    };

    return {
        title: 'Check page',
        draw(r, t) {
            drawnT = steady();
            r.clear(t.bg);
            const targets = [], bottom = 512 + (r.extra || 0);
            let x = LEFT - 12;
            PARTS.forEach((p, i) => {
                // the parts as the bar's pages: bright, with a thin line, the one shown
                const w = Math.round(r.textWidth(p, 26, BOLD)) + 44, on = i === part;
                if (hand && focus === i) r.roundRect(x, TOP + 6, w, 50, 6, withAlpha(ink(t), 0.12));
                r.text(p, x + w / 2, TOP + 40, 26, on ? t.text : t.dim, { font: 'bold', align: 'center' });
                if (on) r.fillRect(x + 12, TOP + 54, w - 24, 4, t.sel);
                targets.push({ x: x - 8, y: TOP - 4, w: w + 16, h: 66, act: () => { choose(i); focus = i; return null; } });
                x += w + 8;
            });
            if (hand && focus === -1) r.strokeRoundRect(W - 40 - 150 - 5, TOP + 3, 160, 56, 8, 2.5, ink(t));
            const n = feed.now(), eight = info.id8();
            const line = ['iDrive ' + (eight ? '8' : '7'), n.name + ' (' + feed.carFrom + ')', 'Transmission: ' + box[feed.gearbox()] + ' (' + feed.gearboxFrom() + ')', 'M Power ' + info.version].join('   \u00b7   ');
            r.text(line, LEFT + 4, TOP + 92, fit(r, line, 25, W - 100, BOLD), t.text, BOLD);
            const top = TOP + 112;
            if (part === 0) drawSignals(r, t, top, bottom); else if (part === 1) drawBoost(r, t, top, bottom, targets); else if (part === 2) drawGears(r, t, top, bottom); else if (part === 3) drawValues(r, t, top, bottom); else drawMMode(r, t, top, bottom, targets);
            return targets;
        },
        scroll(dy) { y0 = Math.max(0, Math.min(most, y0 + dy)); },
        release() {},
        /** the knob: Back, the parts, then what is below them (the list, Start over, or M Mode's two buttons and its list) */
        move(d) {
            hand = true;
            if (part === 0 && focus === BELOW && !(d < 0 && y0 <= 0)) { this.scroll(d * 60); return; }
            // M Mode: past ROAD's button the knob scrolls the list
            if (part === 4 && focus === BELOW + 1 && (d > 0 || y0 > 0)) { this.scroll(d * 66); return; }
            const last = part === 4 ? BELOW + 1 : part >= 2 ? BELOW - 1 : BELOW;
            focus = Math.max(-1, Math.min(last, focus + (d > 0 ? 1 : -1)));
        },
        press() {
            hand = true;
            if (focus === -1) return 'close';
            if (focus < BELOW) choose(focus); else if (part === 1) feed.boost.reset(); else if (part === 4) info.mmode.press(focus === BELOW ? 'sport' : 'road');
            return null;
        },
        back() { return 'close'; },
        top() { return focus === -1; },
        end() { return part === 0 ? focus === BELOW && y0 >= most : part === 4 ? focus === BELOW + 1 && y0 >= most : focus === (part === 1 ? BELOW : BELOW - 1); },
    };
}

module.exports = { checkSheet, checking, mmodeRows };
