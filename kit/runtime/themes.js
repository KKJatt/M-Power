'use strict';
/**
 * themes.js - the app's five colour themes (the "theme" setting); an unknown id is Fiona, the default.
 *
 * One look for all: flat, neutral black and graphite, and one colour that is only in the scales, the bars and the line at
 * the page shown. A theme says which colour, and Stealth and Night how dark.
 *
 *   ink       what is written and drawn in the theme's plain light colour (sheets, focus rings): white, dimmer at night
 *   bg0, bg1  a page's background, top to bottom        light, lightA   the soft light behind the car, and how strong
 *   edge      the thin lines between things
 *   ring, tick, num     a scale: empty, its ticks, its numbers (tick is the fuel bar's colour too)
 *   arc       a filled scale or bar     peak  the mark at its highest reading        needle  the dot in the g circle
 *   bright    how much of its light the car picture keeps       seats  the car's seats (colors.js SEATS), where they are not Fiona Red
 * The rest are the kit's own (sheet.js, display.js, gauges.js).
 */
const BLACK = {
    ink: '#ffffff', bg: '#0a0a0b', bg0: '#17181a', bg1: '#0a0a0b', light: '#b9bdc9', lightA: 0.34, lights: 1,
    edge: '#ffffff24', ring: '#303238', tick: '#c9ccd3', num: '#d5d8de', text: '#f7f7f9', dim: '#b0b4bd', selText: '#ffffff',
    panelTop: '#17181b', panelBottom: '#0d0d0f', panelEdge: '#2a2b30', line: '#ffffff24',
    ok: '#2fc971', warn: '#ffb31a', crit: '#ff3340', cold: '#7f9cff', tab: '#e6e6e6', track: '#303238', marker: '#ffffff',
};
const make = (o) => Object.assign({}, BLACK, o);
const THEMES = {
    // Fiona Red, as the seats, and a little purple as in the headlights
    fiona: make({ name: 'Fiona', arc: '#dc2632', needle: '#ff3340', peak: '#b98cff', accent: '#dc2632', accent2: '#8b3dff', sel: '#dc2632' }),
    // the same car with BMW's Kyalami Orange seats
    kyalami: make({ name: 'Kyalami', arc: '#e8661f', needle: '#ff7a33', peak: '#ffe0c4', accent: '#e8661f', accent2: '#ffb070', sel: '#e8661f', seats: 'kyalami' }),
    m_blue: make({ name: 'M Blue', arc: '#2f8cff', needle: '#5ba6ff', peak: '#ffffff', accent: '#2f8cff', accent2: '#5ba6ff', sel: '#2f8cff' }),
    // almost all black and grey, white numbers, one thin red line (the page shown, in the bar)
    stealth: make({
        name: 'Stealth', bg: '#050506', bg0: '#0d0d0f', bg1: '#050506', light: '#a7a7ad', lightA: 0.3,
        edge: '#ffffff1c', ring: '#28282b', tick: '#a4a4aa', num: '#c8c8ce', text: '#ffffff', dim: '#a6a6ad', line: '#ffffff1c',
        arc: '#9a9aa1', needle: '#ffffff', peak: '#ffffff', accent: '#9a9aa1', accent2: '#ffffff', sel: '#d3222e',
        panelTop: '#121214', panelBottom: '#0a0a0b', panelEdge: '#232327', ok: '#c2c2c8', warn: '#e8e8ec', crit: '#ff4a52', cold: '#c2c2c8', track: '#28282b',
    }),
    // black and dim warm gray, one quiet red, for driving in the dark: nothing on the screen is bright
    night: make({
        name: 'Night', ink: '#a8a39c', bg: '#000000', bg0: '#050505', bg1: '#000000', light: '#5c5a57', lightA: 0.26, bright: 0.42, lights: 0.4,
        edge: '#ffffff14', ring: '#1d1b1a', tick: '#6f6b66', num: '#8d8882', text: '#aeaaa3', dim: '#85817a', selText: '#d8d3cb', line: '#ffffff18',
        arc: '#8a2b25', needle: '#b5372f', peak: '#a8a39c', accent: '#8a2b25', accent2: '#8a2b25', sel: '#8a2b25',
        panelTop: '#0a0a0a', panelBottom: '#050505', panelEdge: '#1d1c1b', ok: '#7f7b75', warn: '#b08a3c', crit: '#c8453c', cold: '#7f7b75', tab: '#8d8882', track: '#1d1b1a', marker: '#aeaaa3',
    }),
};
Object.keys(THEMES).forEach((k) => {
    const t = THEMES[k];
    t.stripes = [t.accent]; t.oil = t.accent; t.bar = t.arc; t.ramp = [t.ring, t.arc, t.accent]; t.hotRamp = [t.arc, t.accent, t.needle];
});

function theme(id) { return THEMES[id] || THEMES.fiona; }
const ids = () => Object.keys(THEMES);

module.exports = { THEMES, theme, ids };
