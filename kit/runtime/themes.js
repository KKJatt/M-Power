'use strict';
/**
 * themes.js - the app's five colour themes (the "theme" setting); an unknown id is Fiona, the default.
 *
 *   ink       what is written and drawn in the theme's plain light colour (sheets, focus rings): white, dimmer at night
 *   bg0, bg1  a page's background, top to bottom        light, lightA   the soft light behind the car, and how strong
 *   panel     a page panel's fill       edge  its edge line        stitch  the seam along the edges (Fiona and Kyalami)
 *   face, rim, ring, tick, num          a dial: its face, outer rim, the empty scale, its ticks, its scale's numbers
 *   needle, arc, glow, glowA            its needle, the filled scale, the glow round it, and how strong
 *   high      what the glow turns to near the top       peak  the peak marker       bright  how much of its light the car picture keeps
 *   seats               the colour of the car's seats, where it is not Fiona Red
 * The rest are the kit's own (sheet.js, display.js, gauges.js).
 */
const THEMES = {
    // matte black and dark graphite; Fiona Red only in thin lines, the scales and the needles, a little purple as in the headlights
    fiona: {
        name: 'Fiona', ink: '#ffffff', bg: '#0b0b0c', bg0: '#17181a', bg1: '#070708', light: '#b9bdc9', lightA: 0.34,
        panel: '#ffffff06', edge: '#ffffff1c', stitch: '#d3222e', rule: '#d3222e',
        face: '#0d0e10', rim: '#3a3c42', ring: '#26272b', tick: '#c9ccd3', num: '#d5d8de',
        needle: '#ff3340', arc: '#d3222e', glow: '#8f949e', glowA: 0.16, high: '#8b3dff', peak: '#b07bff', lights: 1,
        text: '#f7f7f9', dim: '#a9adb6', accent: '#d3222e', accent2: '#8b3dff', sel: '#d3222e', selText: '#ffffff',
        panelTop: '#17181b', panelBottom: '#0d0d0f', panelEdge: '#2a2b30', barTop: '#1a1b1e', barBottom: '#0b0b0d', line: '#ffffff1f',
        ok: '#2fc971', warn: '#ffb31a', crit: '#ff3340', cold: '#7f9cff', tab: '#e6e6e6', track: '#222327', marker: '#ffffff',
    },
    // the same car with BMW's Kyalami Orange seats
    kyalami: {
        name: 'Kyalami', ink: '#ffffff', bg: '#0b0b0c', bg0: '#17181a', bg1: '#070708', light: '#b9bdc9', lightA: 0.34,
        panel: '#ffffff06', edge: '#ffffff1c', stitch: '#e0601f', rule: '#e0601f',
        face: '#0d0e10', rim: '#3a3c42', ring: '#26272b', tick: '#c9ccd3', num: '#d5d8de',
        needle: '#ff7a33', arc: '#e0601f', glow: '#8f949e', glowA: 0.16, high: '#ffb070', peak: '#ffd3ac', lights: 1, seats: [224, 96, 31],
        text: '#f7f7f9', dim: '#a9adb6', accent: '#e0601f', accent2: '#ffb070', sel: '#e0601f', selText: '#ffffff',
        panelTop: '#17181b', panelBottom: '#0d0d0f', panelEdge: '#2a2b30', barTop: '#1a1b1e', barBottom: '#0b0b0d', line: '#ffffff1f',
        ok: '#2fc971', warn: '#ffb31a', crit: '#ff3340', cold: '#7f9cff', tab: '#e6e6e6', track: '#222327', marker: '#ffffff',
    },
    // blue and red, as the M stripes
    m_blue: {
        name: 'M Blue', ink: '#ffffff', bg: '#050b16', bg0: '#0c1a31', bg1: '#030710', light: '#4f97ff', lightA: 0.42,
        panel: '#4f97ff10', edge: '#4f97ff40', stitch: null, rule: '#3d9bff',
        face: '#081020', rim: '#23406b', ring: '#142440', tick: '#a9c6ee', num: '#cfe0f8',
        needle: '#ff3a45', arc: '#2f8cff', glow: '#2f8cff', glowA: 0.45, high: '#ff2f3f', peak: '#ff5a64', lights: 1,
        text: '#f4f8ff', dim: '#9db1cd', accent: '#3d9bff', accent2: '#e7222e', sel: '#2f8cff', selText: '#ffffff',
        panelTop: '#0f1c31', panelBottom: '#070d18', panelEdge: '#22395c', barTop: '#0e1c33', barBottom: '#050a14', line: '#4f97ff38',
        ok: '#2fc971', warn: '#ffc247', crit: '#ff3a45', cold: '#7fd1ff', tab: '#e6e6e6', track: '#142440', marker: '#ffffff',
    },
    // almost all black and grey, white numbers, one thin red line (the page shown, in the bar)
    stealth: {
        name: 'Stealth', ink: '#ffffff', bg: '#050506', bg0: '#0d0d0f', bg1: '#030304', light: '#a7a7ad', lightA: 0.3,
        panel: '#ffffff05', edge: '#ffffff14', stitch: null, rule: '#5b5b61',
        face: '#09090a', rim: '#2a2a2e', ring: '#1a1a1c', tick: '#a4a4aa', num: '#c2c2c8',
        needle: '#ffffff', arc: '#86868d', glow: '#8d8d95', glowA: 0.22, high: '#ffffff', peak: '#ffffff', lights: 1,
        text: '#ffffff', dim: '#9b9ba2', accent: '#8d8d95', accent2: '#ffffff', sel: '#d3222e', selText: '#ffffff',
        panelTop: '#121214', panelBottom: '#0a0a0b', panelEdge: '#232327', barTop: '#101012', barBottom: '#060607', line: '#ffffff17',
        ok: '#c2c2c8', warn: '#e8e8ec', crit: '#ff4a52', cold: '#c2c2c8', tab: '#e6e6e6', track: '#1a1a1c', marker: '#ffffff',
    },
    // black and dim warm gray, one quiet red, for driving in the dark: nothing on the screen is bright
    night: {
        name: 'Night', ink: '#a8a39c', bg: '#000000', bg0: '#050505', bg1: '#000000', light: '#5c5a57', lightA: 0.26,
        panel: '#ffffff04', edge: '#ffffff10', stitch: null, rule: '#4a2320',
        face: '#030303', rim: '#1f1e1d', ring: '#151413', tick: '#6f6b66', num: '#8d8882',
        needle: '#b5372f', arc: '#7c2621', glow: '#5c5a57', glowA: 0.1, high: '#7c2621', peak: '#a8a39c', bright: 0.42, lights: 0.4,
        text: '#aeaaa3', dim: '#7f7b75', accent: '#8a2b25', accent2: '#8a2b25', sel: '#7c2621', selText: '#d8d3cb',
        panelTop: '#0a0a0a', panelBottom: '#050505', panelEdge: '#1d1c1b', barTop: '#080808', barBottom: '#000000', line: '#ffffff14',
        ok: '#7f7b75', warn: '#b08a3c', crit: '#c8453c', cold: '#7f7b75', tab: '#8d8882', track: '#151413', marker: '#aeaaa3',
    },
};
Object.keys(THEMES).forEach((k) => {
    const t = THEMES[k];
    t.stripes = [t.accent]; t.oil = t.accent; t.bar = t.arc; t.ramp = [t.ring, t.arc, t.accent]; t.hotRamp = [t.arc, t.accent, t.needle];
});

function theme(id) { return THEMES[id] || THEMES.fiona; }
const ids = () => Object.keys(THEMES);

module.exports = { THEMES, theme, ids };
