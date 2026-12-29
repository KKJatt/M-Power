'use strict';
/**
 * numpad.js - the ends of the horsepower and torque dials (one page) and the price of gas, typed on a number pad (Settings), and what is saved of them.
 *
 * Saved: 'auto' (the car's own, cars.js), '300' (hp or lb-ft) or 'm300' (PS or Nm), so the number is exactly the one typed
 * in the units it was typed in; in the other units it is that converted, to the nearest ten.
 */
const { withAlpha } = require('./kit/canvas');
const { pill, TOP } = require('./kit/sheet');

const LEAST = 100, MOST = 1500;
const PER = { hpmax: 1.01387, tqmax: 1.355818 };              // PS a hp, Nm a lb-ft
const ink = (t) => t.ink || '#ffffff';
const BOLD = { font: 'bold' };

/** What is saved -> { v, metric } or null for automatic (and for anything it does not know) */
function parse(s) {
    const m = /^(m?)(\d{3,4})$/.exec(String(s)), v = m ? Number(m[2]) : 0;
    return v >= LEAST && v <= MOST ? { v, metric: !!m[1] } : null;
}
/** The dial's end in the units asked for, or null (automatic). key: 'hpmax' or 'tqmax' */
function dialEnd(s, key, metric) {
    const x = parse(s);
    if (!x) return null;
    return x.metric === !!metric ? x.v : Math.round(x.v * (metric ? PER[key] : 1 / PER[key]) / 10) * 10;
}

/** The gas price saved: 'auto' (none), '389' (cents a gallon) or 'm103' (cents a liter) -> $ a gallon, or null */
const GALLON = 3.785411784, CENTS = [30, 1500];
const cents = (s) => { const m = /^(m?)(\d{2,4})$/.exec(String(s)), v = m ? Number(m[2]) : 0; return v >= CENTS[0] && v <= CENTS[1] ? { v, metric: !!m[1] } : null; };
const perGallon = (s) => { const x = cents(s); return x ? x.v / 100 * (x.metric ? GALLON : 1) : null; };
/** ... in cents, for the units shown */
const priceIn = (s, metric) => { const x = cents(s); return x ? (x.metric === !!metric ? x.v : Math.round(x.v * (metric ? 1 / GALLON : GALLON))) : null; };

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', '0', 'Set'];
const X = 800, COLS = 3, KW = 236, KH = 82, GAP = 14, Y = TOP + 88;

/** The price of gas, in cents. o: { settings } */
function priceSheet(o) {
    const { settings } = o, metric = () => settings.get('units') === 'metric';
    return pad({
        settings, key: 'price', least: CENTS[0], most: CENTS[1], unit: () => (metric() ? 'a liter' : 'a gallon'), metric, start: () => '',
        now: () => priceIn(settings.get('price'), metric()), money: true,
        set: 'Your trips are counted with this.', none: 'Not set: trips show no cost.', note: 'Type it in cents: 389 is $3.89.', automatic: () => 'No price',
    });
}
const dollars = (c) => ('00' + c).slice(-Math.max(3, String(c).length)).replace(/(..)$/, '.$1');

/** A number being typed: o { key, least, most, money, start(): what Delete starts from, now(): what is saved, in the units shown } */
function entry(o) {
    const me = { typed: '', fresh: true, said: '' };
    me.clear = () => { me.fresh = true; me.typed = ''; me.said = ''; };
    me.type = (k) => {
        me.said = '';
        if (k === 'Delete') { if (me.fresh) me.typed = String(o.now() || o.start()); me.typed = me.typed.slice(0, -1); me.fresh = false; return; }
        if (me.fresh) { me.typed = ''; me.fresh = false; }
        if (me.typed.length < 4 && !(k === '0' && !me.typed)) me.typed += k;
    };
    /** Set can keep it; else it says why not */
    me.good = () => {
        const v = Number(me.typed);
        if (me.fresh || (v >= o.least && v <= o.most)) return true;
        me.said = o.money ? 'From $' + dollars(o.least) + ' to $' + dollars(o.most) : 'From ' + o.least + ' to ' + o.most;
        return false;
    };
    me.keep = (settings, metric) => { if (!me.fresh) settings.set(o.key, (metric ? 'm' : '') + Number(me.typed), 'user'); };
    me.shown = () => { const v = me.fresh ? o.now() || o.start() : me.typed || '0'; return !o.money ? String(v) : v === '' ? '--' : dollars(v); };
    return me;
}

/** The keys, on the right. focus: the controller's key (its index), or none; press(k, i) */
function keys(r, t, typing, focus, press) {
    return KEYS.map((k, i) => {
        const x = X + (i % COLS) * (KW + GAP), y = Y + Math.floor(i / COLS) * (KH + GAP), set = k === 'Set', word = k.length > 1;
        r.roundRect(x, y, KW, KH, 6, set && typing ? t.sel || t.accent : withAlpha(ink(t), 0.09));
        r.text(k, x + KW / 2, y + KH / 2 + (word ? 10 : 15), word ? 28 : 42, set && typing ? t.selText || ink(t) : t.text, { align: 'center', font: word ? 'bold' : 'num' });
        if (focus === i) r.strokeRoundRect(x - 5, y - 5, KW + 10, KH + 10, 9, 2.5, ink(t));
        return { x: x - GAP / 2, y: y - GAP / 2, w: KW + GAP, h: KH + GAP, act: () => press(k, i) };
    });
}

/** A page to type a number on */
function pad(o) {
    const { settings, key, metric, now } = o, item = settings.item(key), typing = entry(o);
    const press = (k) => {
        if (k !== 'Set') { typing.type(k); return null; }
        if (!typing.good()) return null;
        typing.keep(settings, metric());
        return 'close';
    };
    const automatic = () => { settings.set(key, 'auto', 'user'); typing.clear(); return null; };
    const N = KEYS.length;                      // the controller: Back, Automatic, then the keys
    return {
        title: item.label, focus: 1, hand: false,
        draw(r, t) {
            r.clear(t.bg);
            r.text(item.label, 44, TOP + 40, 32, t.text, BOLD);
            const own = now(), fresh = typing.fresh, c = fresh ? t.text : t.sel || t.accent;
            const shown = typing.shown(), at = o.money && shown !== '--' ? 58 : 0;
            if (at) r.text('$', 44, Y + 126, 84, c, { font: 'label' });
            const w = at + r.text(shown, 44 + at, Y + 128, 150, c, { font: 'num' });
            r.text(o.unit(), 44 + w + 22, Y + 128, 44, t.dim, { font: 'label' });
            r.text(typing.said || (fresh ? (own ? o.set : o.none) : 'Press Set to keep it.'), 44, Y + 190, 27, typing.said ? t.text : t.dim);
            r.text(o.note, 44, Y + 230, 25, t.dim);
            const f = this.hand && this.focus === 0, ay = Y + 270;
            pill(r, t, 44, ay, 420, 64, o.automatic(), fresh && !own);
            if (f) r.strokeRoundRect(44 - 5, ay - 5, 430, 74, 9, 2.5, ink(t));
            const out = [{ x: 34, y: ay - 12, w: 440, h: 88, act: () => { this.focus = 0; return automatic(); } }];
            return out.concat(keys(r, t, !fresh, this.hand ? this.focus - 1 : -1, (k, i) => { this.focus = i + 1; return press(k); }));
        },
        move(d) { this.hand = true; this.focus = Math.max(-1, Math.min(N, this.focus + d)); },
        press() { this.hand = true; return this.focus < 0 ? 'close' : this.focus === 0 ? automatic() : press(KEYS[this.focus - 1]); },
        back: () => 'close',
        top() { return this.focus < 0; },
        end() { return this.focus >= N; },
    };
}

const DIALS = [['hpmax', 'hp', 'hp', 'Horsepower'], ['tqmax', 'torque', 'lb-ft', 'Torque']];
const CARD_W = 720, CARD_H = 180, CARD_GAP = 10;

/**
 * The ends of both dials on one page: a card each on the left, and one number pad for the card picked. Set keeps what was
 * typed on either. o: { settings, unit('hp'): its name in the units shown, auto('hp'): the car's own end }
 */
function dialsSheet(o) {
    const { settings } = o, metric = () => settings.get('units') === 'metric';
    const dials = DIALS.map(([key, dial, u, label]) => {
        const d = { key, label, unit: () => o.unit(u), own: () => o.auto(dial), now: () => dialEnd(settings.get(key), key, metric()) };
        d.typing = entry({ key, least: LEAST, most: MOST, start: d.own, now: d.now });
        return d;
    });
    let sel = 0;
    const press = (k) => {
        if (k !== 'Set') { dials[sel].typing.type(k); return null; }
        const bad = dials.findIndex((d) => !d.typing.good());
        if (bad >= 0) { sel = bad; return null; }
        dials.forEach((d) => d.typing.keep(settings, metric()));
        return 'close';
    };
    const pick = (i) => { sel = i; return null; };
    const automatic = (i) => { sel = i; settings.set(dials[i].key, 'auto', 'user'); dials[i].typing.clear(); return null; };
    // the controller: Back (-1), each card and its Automatic (0..3), then the keys. A card pressed goes on to the keys.
    const KEY0 = 4, LAST = KEY0 + KEYS.length - 1;
    return {
        title: 'Dials', focus: 0, hand: false,
        draw(r, t) {
            r.clear(t.bg);
            const w0 = r.text('Dials', 44, TOP + 40, 32, t.text, BOLD);
            r.text('Where each circle on Power ends. A lower number fills it sooner.', 44 + w0 + 28, TOP + 39, 22, t.dim);
            const S = t.sel || t.accent, ring = (x, y, w, h) => r.strokeRoundRect(x - 5, y - 5, w + 10, h + 10, 9, 2.5, ink(t)), out = [];
            dials.forEach((d, i) => {
                const x = 44, y = Y + i * (CARD_H + CARD_GAP), on = i === sel, own = d.now(), typing = d.typing, fresh = typing.fresh;
                r.roundRect(x, y, CARD_W, CARD_H, 6, withAlpha(ink(t), on ? 0.09 : 0.03));
                if (on) r.fillRect(x, y, 4, CARD_H, S);
                r.text(d.label, x + 24, y + 38, 28, on ? t.text : t.dim, BOLD);
                const c = fresh ? (on ? t.text : t.dim) : S, w = r.text(typing.shown(), x + 24, y + 126, 92, c, { font: 'num' });
                r.text(d.unit(), x + 24 + w + 16, y + 126, 34, t.dim, { font: 'label' });
                r.text(typing.said || (fresh ? (own ? 'The dial ends here.' : 'Automatic, for your car.') : 'Press Set to keep it.'), x + 24, y + 162, 24, typing.said ? t.text : t.dim);
                const ax = x + CARD_W - 344, ay = y + 56, aw = 320, ah = 68;
                pill(r, t, ax, ay, aw, ah, 'Automatic: ' + d.own() + ' ' + d.unit(), fresh && !own);
                if (this.hand && this.focus === i * 2) ring(x, y, CARD_W, CARD_H);
                if (this.hand && this.focus === i * 2 + 1) ring(ax, ay, aw, ah);
                out.push({ x: ax - 10, y: ay - 12, w: aw + 20, h: ah + 24, act: () => { this.focus = i * 2 + 1; return automatic(i); } });
                out.push({ x, y, w: CARD_W, h: CARD_H, act: () => { this.focus = i * 2; return pick(i); } });
            });
            return out.concat(keys(r, t, dials.some((d) => !d.typing.fresh), this.hand ? this.focus - KEY0 : -1, (k, i) => { this.focus = KEY0 + i; return press(k); }));
        },
        move(d) { this.hand = true; this.focus = Math.max(-1, Math.min(LAST, this.focus + d)); },
        press() {
            this.hand = true;
            if (this.focus < 0) return 'close';
            if (this.focus >= KEY0) return press(KEYS[this.focus - KEY0]);
            if (this.focus % 2) return automatic((this.focus - 1) / 2);
            pick(this.focus / 2); this.focus = KEY0;
            return null;
        },
        back: () => 'close',
        top() { return this.focus < 0; },
        end() { return this.focus >= LAST; },
    };
}

/** The setting's value in the list: "Automatic (600 hp)" or "475 hp". */
function dialName(settings, key, auto, unit) { const v = dialEnd(settings.get(key), key, settings.get('units') === 'metric'); return v ? v + ' ' + unit : 'Automatic (' + auto + ' ' + unit + ')'; }

/** The Dials row: both ends, as "475 hp, Automatic (600 lb-ft)" or "Automatic (600 hp, 600 lb-ft)". o as dialsSheet's */
function dialsName(o) {
    const own = DIALS.map(([, dial, u]) => o.auto(dial) + ' ' + o.unit(u));
    if (DIALS.every(([key]) => !parse(o.settings.get(key)))) return 'Automatic (' + own.join(', ') + ')';
    return DIALS.map(([key, dial, u]) => dialName(o.settings, key, o.auto(dial), o.unit(u))).join(', ');
}

/** "$3.89 a gallon" or "Not set" */
function priceName(settings) { const m = settings.get('units') === 'metric', v = priceIn(settings.get('price'), m); return v ? '$' + dollars(v) + (m ? ' a liter' : ' a gallon') : 'Not set'; }

module.exports = { dialsSheet, dialsName, priceSheet, priceName, perGallon, dialEnd, dialName, LEAST, MOST };
