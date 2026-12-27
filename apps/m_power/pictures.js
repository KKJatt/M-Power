'use strict';
/**
 * pictures.js - the app's pictures, read once and handed to the kit (record.js setImage): the car, its lit headlights,
 * and the soft light behind the car (worked out here, not a file).
 * To use another car picture see tools/make_car.py.
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const BADGE = require('./badge');

/** An 8 bit RGBA PNG (as tools/make_car.py writes them) -> { w, h, data: premultiplied RGBA }. */
function readPng(buf) {
    if (buf.readUInt32BE(0) !== 0x89504E47) throw new Error('not a PNG');
    let at = 8, w = 0, h = 0;
    const parts = [];
    while (at + 8 <= buf.length) {
        const n = buf.readUInt32BE(at), type = buf.toString('latin1', at + 4, at + 8), d = at + 8;
        if (type === 'IHDR') {
            w = buf.readUInt32BE(d); h = buf.readUInt32BE(d + 4);
            if (buf[d + 8] !== 8 || buf[d + 9] !== 6 || buf[d + 12] !== 0) throw new Error('PNG: only 8 bit RGBA, not interlaced');
        } else if (type === 'IDAT') parts.push(buf.slice(d, d + n));
        else if (type === 'IEND') break;
        at = d + n + 4;
    }
    const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * 4, out = new Uint8Array(row * h);
    for (let y = 0; y < h; y++) {
        const f = raw[y * (row + 1)], s = y * (row + 1) + 1, o = y * row, up = o - row;
        for (let i = 0; i < row; i++) {
            const a = i >= 4 ? out[o + i - 4] : 0, b = y ? out[up + i] : 0, c = y && i >= 4 ? out[up + i - 4] : 0;
            let p = 0;
            if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1; else if (f === 4) {
                const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
                p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            out[o + i] = raw[s + i] + p;
        }
    }
    for (let i = 0; i < out.length; i += 4) {
        const al = out[i + 3];
        if (al === 255) continue;
        out[i] = Math.round(out[i] * al / 255); out[i + 1] = Math.round(out[i + 1] * al / 255); out[i + 2] = Math.round(out[i + 2] * al / 255);
    }
    return { w, h, data: out };
}

/** A round soft light of colour [r, g, b]: strongest in the middle, nothing at the edge, grained a little so no rings show. */
function softLight(size, rgb, power) {
    const out = new Uint8Array(size * size * 4), m = (size - 1) / 2;
    let seed = 7;
    const grain = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let y = 0, i = 0; y < size; y++) {
        for (let x = 0; x < size; x++, i += 4) {
            const d = Math.min(1, Math.sqrt((x - m) * (x - m) + (y - m) * (y - m)) / m), a = Math.pow(1 - d * d, power || 2);
            const v = Math.max(0, Math.min(255, a * 255 + (a > 0 ? grain() - 0.5 : 0)));
            for (let k = 0; k < 3; k++) out[i + k] = Math.min(Math.floor(v), Math.floor(rgb[k] * v / 255 + grain()));
            out[i + 3] = Math.floor(v);
        }
    }
    return out;
}

/** One pixel of Fiona Red leather (red well over green and blue alike, so the purple headlights are left alone) in another colour, as light as it was. */
function reseat(d, i, c) {
    const r = d[i], g = d[i + 1], b = d[i + 2], over = r - Math.max(g, b);
    if (over < 14 || b > r * 0.6) return;
    const w = Math.min(1, (over - 14) / 14), v = Math.min(1, r * 1.12 / 255) * 255 / c[0];
    d[i] = r + (Math.min(255, c[0] * v) - r) * w; d[i + 1] = g + (Math.max(g, c[1] * v) - g) * w; d[i + 2] = b + (Math.min(b, c[2] * v) - b) * w;
}

/** Is pixel n of a picture w wide in this box [x, y, width, height]: the seat's badge, whose red stripe is not leather. */
function inside(b, n, w) {
    if (!b) return false;
    const x = n % w - b[0], y = Math.floor(n / w) - b[1];
    return x >= 0 && x < b[2] && y >= 0 && y < b[3];
}

const FILE = { car8: 'car8', full8: 'car8full', car7: 'car7' };       // (BADGE has them by the file's name)
const ID = { car8: 1, lights8: 2, full8: 3, car7: 4, lights7: 5, light: 6 };
const LIGHT = 160;

class Pictures {
    constructor(setImage, log) { this.set = setImage; this.log = log; this.has = {}; this.lit = ''; this.src = {}; this.tinted = ''; }
    /** Loads the pictures of this iDrive (8 or 7) once, full screen's when it is first used; a missing one is left out. */
    load(id8, full) {
        const want = id8 ? Object.assign({ car8: 'car8.png', lights8: 'lights8.png' }, full ? { full8: 'car8full.png' } : null) : { car7: 'car7.png', lights7: 'lights7.png' };
        Object.keys(want).forEach((k) => {
            if (this.has[k] !== undefined) return;
            this.has[k] = null;
            try {
                const p = readPng(fs.readFileSync(path.join(__dirname, want[k])));
                this.src[k] = p; this.tinted = null;
                this.has[k] = { id: ID[k], w: p.w, h: p.h };
            } catch (e) { this.log.warn('picture ' + want[k] + ': ' + (e && e.message || e)); }
        });
    }
    /** The car's pictures in the theme's light (t.bright: how much of it they keep) and with its seats (t.seats: their colour, else as they are). */
    tint(t) {
        const f = t.bright || 1, seats = t.seats || null, key = f + (seats ? seats.join() : '');
        if (key === this.tinted) return;
        this.tinted = key;
        Object.keys(this.src).forEach((k) => {
            const p = this.src[k], b = BADGE[FILE[k]];
            let d = p.data;
            if (f !== 1 || seats) {
                d = new Uint8Array(p.data);
                for (let i = 0; i < d.length; i += 4) {
                    if (seats && !inside(b, i >> 2, p.w)) reseat(d, i, seats);
                    if (f !== 1) { d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; }
                }
            }
            this.set(ID[k], p.w, p.h, d);
        });
    }
    /** The soft light in the theme's colour. */
    lights(t) {
        if (t.light === this.lit) return;
        this.lit = t.light;
        const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16));
        this.set(ID.light, LIGHT, LIGHT, softLight(LIGHT, rgb(t.light), 2.2));
    }
}

module.exports = { Pictures, readPng, softLight, ID };
