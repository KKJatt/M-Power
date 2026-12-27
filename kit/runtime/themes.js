'use strict';
/**
 * themes.js - the app's four colour themes (the "theme" setting); an unknown id is Fiona, the default.
 *
 *   ink       what is written and drawn in the theme's plain light colour (sheets, focus rings): white, but red at night
 *   bg0, bg1  a page's background, top to bottom        light, lightA   the soft light behind the car, and how strong
 *   panel     a page panel's fill       edge  its edge line        stitch  the seam along the edges (Fiona only)
 *   face, rim, ring, tick, num          a dial: its face, outer rim, the empty scale, its ticks, its scale's numbers
 *   needle, arc, glow, glowA            its needle, the filled scale, the glow round it, and how strong
 *   high      what the glow turns to near the top       peak  the peak marker       tint  the car picture dimmed to one colour
 * The rest are the kit's own (sheet.js, display.js, gauges.js).
 */
const THEMES = {
    // matte black and dark graphite, Fiona Red, a little purple as in the headlights
    fiona: {
        name: 'Fiona', ink: '#ffffff', bg: '#0b0b0d', bg0: '#1b1c20', bg1: '#08080a', light: '#b9bdc9', lightA: 0.34,
        panel: '#ffffff08', edge: '#ffffff1c', stitch: '#d3222e', rule: '#d3222e',
        face: '#101114', rim: '#3a3c43', ring: '#26272c', tick: '#c9ccd3', num: '#d5d8de',
        needle: '#ff3340', arc: '#d3222e', glow: '#d3222e', glowA: 0.5, high: '#8b3dff', peak: '#b07bff', lights: 1,
        text: '#f7f7f9', dim: '#a9adb6', accent: '#d3222e', accent2: '#8b3dff', sel: '#d3222e', selText: '#ffffff',
        panelTop: '#17181c', panelBottom: '#0d0d10', panelEdge: '#2a2b31', barTop: '#1c1d21', barBottom: '#0c0c0e', line: '#ffffff1f',
        ok: '#2fc971', warn: '#ffb31a', crit: '#ff3340', cold: '#7f9cff', tab: '#e6e6e6', track: '#222329', marker: '#ffffff',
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
    // deep red on black, dim, for driving in the dark
    night: {
        name: 'Night', ink: '#d2402e', bg: '#000000', bg0: '#070101', bg1: '#000000', light: '#7a1a10', lightA: 0.3,
        panel: '#d2402e06', edge: '#d2402e22', stitch: null, rule: '#7a2118',
        face: '#040000', rim: '#3a100b', ring: '#1f0806', tick: '#8f2c1f', num: '#b03a2a',
        needle: '#dd4431', arc: '#8a2417', glow: '#8a1a10', glowA: 0.25, high: '#b52a4a', peak: '#d2402e', tint: [0.62, 0.15, 0.1], lights: 0.6,
        text: '#dd4a37', dim: '#b03c2c', accent: '#a02c1d', accent2: '#a02c1d', sel: '#8a2417', selText: '#ffab9b',
        panelTop: '#0c0302', panelBottom: '#050101', panelEdge: '#2c0c08', barTop: '#0a0202', barBottom: '#000000', line: '#d2402e30',
        ok: '#b03c2c', warn: '#dd4a37', crit: '#ff5a44', cold: '#b03c2c', tab: '#b03c2c', track: '#1f0806', marker: '#dd4a37',
    },
};
Object.keys(THEMES).forEach((k) => {
    const t = THEMES[k];
    t.stripes = [t.accent]; t.oil = t.accent; t.bar = t.arc; t.ramp = [t.ring, t.arc, t.accent]; t.hotRamp = [t.arc, t.accent, t.needle];
});

function theme(id) { return THEMES[id] || THEMES.fiona; }
const ids = () => Object.keys(THEMES);

module.exports = { THEMES, theme, ids };
