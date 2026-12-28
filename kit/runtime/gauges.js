'use strict';
/**
 * gauges.js - what the kit draws around an app's page: the page tabs, the full-screen header and the button bar. It draws
 * onto a frame surface (ctx.canvas(), a record.js Recorder) with a theme from themes.js. (The dials and other widgets of
 * the kit this one comes from are not here: M Power draws its own.)
 *
 *   frame      the page tabs (G20 style): on the full-screen layout they move up into the
 *              header in the HMI's title strip, otherwise a slim tab bar along the top
 *   header     full-screen header: app name, page tabs, badges (drawn by the display)
 *   menuBar    the button bar: 'slim' (full-screen layout, 48 px) or 'standard' (HMI size)
 *   layer      a static part recorded once and drawn by the renderer from its texture after that
 */
const { withAlpha } = require('./canvas');
const { makeLayer, dropLayer } = require('./record');
const { getLanguage, t: localizeLabel } = require('./i18n');
/** Tabs, buttons, choices and picks show their labels as written, a size up from the capitals they replace. */
const labelText = (value) => localizeLabel(String(value));
const LABEL = { font: 'bold', spacing: 0.3 };
// abbreviations that stay in capitals besides those of up to three letters without a vowel (RPM, DSC)
const KEEP = new Set('AC ABS ACC AFR AGM ASD ATF AUX AWD BDC BEV BMS CBS DA DCT DDE DID DME DPF DSC DTC ECU EFB EGS EGT EPS EUR EV GPS HUD HV HVAC IAT IBS ID ISTA LED LIN LPG MHEV MSD NVLD OAT OBD OEM OK PDC PHEV RDC RON SAE SIM SOC SOH TPMS UDS UI USB VANOS VIN VIP ZF'.split(' '));
/** A label written in capitals as a name: the first letter capital, the rest small but abbreviations (RPM, DSC, 12V,
 * N63) and units (km/h, mph); a label with small letters is kept as written. */
const hasLetter = (s) => s.toLowerCase() !== s.toUpperCase();      // (Node 8: no \p{L})
function nameCase(value) {
    const s = String(value == null ? '' : value);
    if (s !== s.toLocaleUpperCase() || s === s.toLocaleLowerCase()) return s;
    let first = true;
    return s.replace(/[^\s!-&(-\-:-@[-`{-~\u00a0-\u00bf\u00d7\u00f7\u2000-\u2bff]+/g, (w) => {
        const bare = w.replace(/[.']+$/, ''), up = bare.toUpperCase();
        let out;
        if (up === 'KM/H' || up === 'MPH' || up === 'KM' || up === 'KWH' || up === 'KW') { first = false; return w.toLowerCase().replace('kwh', 'kWh').replace(/^kw$/, 'kW'); }
        else if (/\d/.test(w) || KEEP.has(up) || (bare.length <= 3 && !/[AEIOUY]/.test(up) && Array.from(bare).every(hasLetter))) out = w;
        else if (bare.length === 1 && up !== 'A') out = w;
        else out = w.toLocaleLowerCase();
        if (first && hasLetter(out)) { out = out.charAt(0).toLocaleUpperCase() + out.slice(1); first = false; }
        else if (first) first = false;
        return out;
    });
}
/** The selected tab: a thin line under its name. */
function tabLit(cv, S, x, y, w, h, lw, lh, ly) {
    void y; void h;
    cv.fillRect(x + w / 2 - lw / 2, ly, lw, lh, S);
}

/* ---------------- layer cache ---------------- */
/*
 * Static parts of a widget (card, dial track / ticks / numbers) are recorded once as a layer;
 * the renderer draws a layer into a texture once and then reuses it every frame. Least
 * recently used layers are dropped beyond 120.
 */
const layers = new Map();
let layerDrop = null;                 // set by the display: tell the renderer a layer is gone
function layer(key, w, h, draw, textScale) {
    key = key + '|' + (textScale || 1) + '|' + getLanguage();
    let L = layers.get(key);
    if (L) { layers.delete(key); layers.set(key, L); return L; }
    L = makeLayer(w, h, draw, textScale || 1);
    layers.set(key, L);
    while (layers.size > 120) {
        const k = layers.keys().next().value, old = layers.get(k);
        layers.delete(k); dropLayer(old);
        if (layerDrop) layerDrop(old.layerId);
    }
    return L;
}
function onLayerDrop(fn) { layerDrop = fn; }

/* ---------------- frame / header / menu bar ---------------- */
/*
 * Page tabs; badges = [{ text, color }].
 * On the full-screen layout (GPU renderer) the frame surface carries a `chrome` object: the
 * tabs go there and the display draws them in the header up in the HMI's title strip, so the
 * page content gets the whole screen below it. Otherwise a slim tab bar (BAR_H) along the top.
 * Each drawn tab is left in cv.tabRects ({ i, x, y, w, h }), so a touch on it can open that page.
 */
const BAR_H = 36;
/**
 * Tab widths: each name's width plus `pad`, at least `min`; when that doesn't fit in `room` the
 * padding shrinks (down to `pad0`) and the minimum goes, so many tabs still show side by side.
 */
function tabWidths(cv, names, size, opt, min, pad, room, pad0) {
    const tw = names.map((n) => cv.textWidth(n, size, opt));
    const wide = tw.map((w) => Math.max(min, w + pad));
    if (wide.reduce((a, b) => a + b, 0) <= room) return wide;
    const p = Math.max(pad0, Math.min(pad, (room - tw.reduce((a, b) => a + b, 0)) / Math.max(1, names.length)));
    return tw.map((w) => w + p);
}
function frame(cv, t, tabs, sel, badges) {
    badges = (badges || []).filter(Boolean).map((b) => Object.assign({}, b, { text: nameCase(b.text) }));
    if (cv.chrome) { cv.chrome.tabs = { tabs: tabs || [], sel, badges }; return; }
    const W = cv.w, S = t.sel || t.accent;
    cv.fillRect(0, 0, W, BAR_H, t.bg);
    cv.fillRect(0, 0, W, BAR_H, withAlpha('#ffffff', 0.07));
    cv.fillRect(0, BAR_H - 1, W, 1, withAlpha('#ffffff', 0.18));
    const opt = Object.assign({ align: 'center' }, LABEL);
    const live = badges;
    const labels = (tabs || []).map((n) => labelText(n));
    const badgesW = live.reduce((a, b) => a + Math.max(24 * 3.5, cv.textWidth(b.text, 18, opt) + 24) + 24 * 0.4, 0);
    const widths = tabWidths(cv, labels, 22, opt, 150, 48, W - 32 - badgesW, 20);
    let x = 16;
    cv.tabRects = [];
    labels.forEach((label, i) => {
        const tw = widths[i], on = i === sel;
        cv.tabRects.push({ i, x, y: 0, w: tw, h: BAR_H });
        if (on) tabLit(cv, S, x, 0, tw, BAR_H, 32, 3, BAR_H - 7);
        cv.text(label, x + tw / 2, 25, 22, on ? t.text : t.dim, opt);
        if (i < tabs.length - 1) cv.fillRect(x + tw, 9, 1, BAR_H - 18, withAlpha('#ffffff', 0.12));
        x += tw;
    });
    badgeRow(cv, t, W - 16, 6, 24, 18, badges);
}

/** Badges right-aligned at xr (right edge), top y, height h, text size. Returns the left edge. */
function badgeRow(cv, t, xr, y, h, size, badges) {
    const opt = Object.assign({ align: 'center' }, LABEL);
    let bx = xr;
    badges.forEach((b) => {
        const bw = Math.max(h * 3.5, cv.textWidth(b.text, size, opt) + h), c = t[b.color] || b.color || t.warn;
        cv.roundRect(bx - bw, y, bw, h, Math.min(6, h * 0.2), withAlpha(c, 0.2));
        cv.text(b.text, bx - bw / 2, y + h / 2 + size * 0.36, size, c, opt);
        bx -= bw + h * 0.4;
    });
    return bx;
}

/**
 * Full-screen header in screen pixels (x, y, w, h): the app's name, its page tabs (selected
 * one lit, with an underline) and badges on the right. Tabs that don't fit drop the name.
 * flat: no sheen (plain t.bg).
 * compact: smaller text, badges right after the tabs and only as wide as that content, so the
 * HMI's own status strip (radio station, phone signal, icons) can show to the right of it.
 * Returns the x where the header's content ends.
 */
function header(cv, t, x, y, w, h, title, tabs, sel, badges, flat, compact) {
    if (compact) return headerCompact(cv, t, x, y, w, h, title, tabs, sel, badges);
    const S = t.sel || t.accent, opt = Object.assign({ align: 'center' }, LABEL);
    cv.fillRect(x, y, w, h, t.bg);
    // flat: plain, to match the HMI's own black strip next to it
    if (!flat) cv.gradientRect(x, y, w, h, [[0, withAlpha('#ffffff', 0.02)], [1, withAlpha('#ffffff', 0.08)]]);
    cv.fillRect(x, y + h - 2, w, 2, withAlpha('#ffffff', 0.22));
    const right = badgeRow(cv, t, x + w - 16, y + (h - 30) / 2, 30, 18, badges || []);
    const names = (tabs || []).map((n) => labelText(n));
    const tw = tabWidths(cv, names, 23, opt, 170, 64, right - x - 20, 24);
    const tabsW = tw.reduce((a, b) => a + b, 0);
    let tx = x + 20;
    const tsize = 38, titleW = title ? cv.textWidth(title, tsize) : 0;
    if (title && tx + titleW + 40 + tabsW <= right) {
        cv.text(title, tx, y + h / 2 + tsize * 0.36, tsize, t.text);
        tx += titleW + 40;
    }
    cv.tabRects = [];
    names.forEach((n, i) => {
        const on = i === sel, bw = tw[i];
        if (tx + bw > right) return;
        cv.tabRects.push({ i, x: tx, y, w: bw, h });
        if (on) tabLit(cv, S, tx, y, bw, h, 36, 4, y + h - 10);
        cv.text(n, tx + bw / 2, y + h / 2 + 8, 23, on ? t.text : t.dim, opt);
        if (i < names.length - 1) cv.fillRect(tx + bw, y + h * 0.28, 1, h * 0.44, withAlpha('#ffffff', 0.14));
        tx += bw;
    });
}

function headerCompact(cv, t, x, y, w, h, title, tabs, sel, badges) {
    const S = t.sel || t.accent, opt = Object.assign({ align: 'center' }, LABEL);
    const bopt = opt;
    const names = (tabs || []).map((n) => labelText(n));
    const bh = 30, bsize = 17;
    const bws = (badges || []).map((b) => Math.max(bh * 3.5, cv.textWidth(b.text, bsize, bopt) + bh));
    const badgesW = bws.reduce((a, b) => a + b + bh * 0.4, 0);
    const tsize = 32, titleW = title ? cv.textWidth(title, tsize) : 0;
    const room = w - 20 - (badgesW ? badgesW + 12 : 0);
    const tw = tabWidths(cv, names, 21, opt, 132, 44, room - 20, 20);
    const tabsW = tw.reduce((a, b) => a + b, 0);
    // the tabs start 20 px in: the name shows only where every tab still fits after it (else the last tab, Settings, drops)
    const showTitle = title && 20 + titleW + 32 + tabsW <= room;
    // only as wide as the content: the rest of the strip stays the HMI's
    let end = x + 20 + (showTitle ? titleW + 32 : 0);
    names.forEach((n, i) => { if (end + tw[i] <= x + room) end += tw[i]; });
    end = Math.min(x + w, end + (badgesW ? 12 + badgesW : 0) + 16);
    cv.fillRect(x, y, end - x, h, t.bg);
    cv.fillRect(x, y + h - 2, end - x, 2, withAlpha('#ffffff', 0.22));
    let tx = x + 20;
    if (showTitle) {
        cv.text(title, tx, y + h / 2 + tsize * 0.36, tsize, t.text);
        tx += titleW + 32;
    }
    cv.tabRects = [];
    names.forEach((n, i) => {
        const on = i === sel, bw = tw[i];
        if (tx + bw > x + room) return;
        cv.tabRects.push({ i, x: tx, y, w: bw, h });
        if (on) tabLit(cv, S, tx, y, bw, h, 32, 3, y + h - 9);
        cv.text(n, tx + bw / 2, y + h / 2 + 7, 21, on ? t.text : t.dim, opt);
        if (i < names.length - 1) cv.fillRect(tx + bw, y + h * 0.3, 1, h * 0.4, withAlpha('#ffffff', 0.14));
        tx += bw;
    });
    if (badgesW) badgeRow(cv, t, tx + 12 + badgesW, y + (h - bh) / 2, bh, bsize, badges);
    return end;
}

/**
 * Button bar: buttons = [{ label, x, w }] (x, w of each button), focus = index of the button
 * the iDrive controller is on (-1: none), flash = index of a just-pressed one.
 * variant: 'slim' (the full-screen layout's bar, any height, e.g. 48) or 'standard' (120).
 */
function menuBar(cv, t, x, y, w, h, buttons, focus, variant, flash) {
    const std = variant === 'standard', u = h / (std ? 120 : 48);
    const sel = t.sel || t.accent;
    cv.fillRect(x, y, w, h, t.bg);
    cv.gradientRect(x, y, w, h, [[0, withAlpha('#ffffff', 0.09)], [1, withAlpha('#ffffff', 0.03)]]);
    cv.fillRect(x, y, w, Math.max(1, 2 * u), withAlpha('#ffffff', 0.2));
    const size = (std ? 30 : 22) * u;
    buttons.forEach((b, i) => {
        const on = i === focus, hit = i === flash;
        if (on || hit) {
            cv.gradientRect(b.x, y, b.w, h, [[0, withAlpha(sel, hit ? 0.5 : 0.08)], [1, withAlpha(sel, hit ? 0.7 : 0.4)]]);
            cv.fillRect(b.x, y + h - 4 * u, b.w, 4 * u, sel);
        }
        const label = std ? String(b.label) : labelText(b.label);
        cv.text(label, b.x + b.w / 2, y + h / 2 + size * 0.36, size, on || hit ? t.selText || '#ffffff' : std ? t.text : t.dim,
            { align: 'center', font: std ? 'label' : 'bold', spacing: std ? 0 : 0.3 * u });
        if (i < buttons.length - 1) cv.fillRect(b.x + b.w, y + h * 0.25, Math.max(1, u), h * 0.5, withAlpha('#ffffff', 0.13));
    });
}

module.exports = { frame, header, layer, onLayerDrop, menuBar, withAlpha };
