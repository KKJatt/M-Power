'use strict';
/**
 * pictures.js - the app's pictures, read once and handed to the kit (record.js setImage): the car, its lit headlights,
 * and the soft light behind the car (worked out here, not a file).
 * To use another car picture see tools/make_car.py.
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const BADGE = require('./badge');
const { mask, repaint } = require('./paint');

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
    // unpacked in one piece, and unfiltered where it lies (each row goes over bytes already read): a car picture is up to
    // 3 MB, and it is read again when colours change, so no more copies than needed
    const row = w * 4, raw = zlib.inflateSync(Buffer.concat(parts), { chunkSize: (row + 1) * h + 64 });
    if (raw.length < (row + 1) * h) throw new Error('PNG: cut short');
    const out = new Uint8Array(raw.buffer, raw.byteOffset, row * h);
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

/**
 * One pixel of Fiona Red leather (red well over green and blue alike) in another colour, as light and shaded as it was.
 * c: colors.js SEATS { rgb, lift }. Leather at the edge of something else, or in deep shade, takes part of it.
 */
function reseat(d, i, c) {
    const r = d[i], g = d[i + 1], b = d[i + 2], over = r - Math.max(g, b);
    if (over < 4 || b > r * 0.75) return;
    const w = Math.min(1, (over - 3) / 5, over / r / 0.35), v = r * c.lift / Math.max(c.rgb[0], c.rgb[1], c.rgb[2]);
    for (let k = 0; k < 3; k++) d[i + k] += (Math.min(255, c.rgb[k] * v) - d[i + k]) * w;
}

/** One pixel of purple headlight (red or blue over green) in the colour c [r, g, b]; its white core stays light. */
function relight(d, i, c) {
    const g = d[i + 1], e = Math.max(d[i], d[i + 2]) - g, w = Math.min(1, (e - 4) / 10);
    if (w <= 0) return;
    for (let k = 0; k < 3; k++) d[i + k] += (g * (c[k] + 255) / 510 + e * c[k] / 255 - d[i + k]) * w;
}

/** Is pixel n of a picture w wide in one of these boxes [x, y, width, height]: the seats' badges and the wheel's marker, whose red is not leather. */
function inside(boxes, n, w) {
    const px = n % w, py = Math.floor(n / w);
    for (let k = 0; boxes && k < boxes.length; k++) {
        const b = boxes[k];
        if (px >= b[0] && px < b[0] + b[2] && py >= b[1] && py < b[1] + b[3]) return true;
    }
    return false;
}

const FILE = { car8: 'car8', full8: 'car8full', car7: 'car7' };       // (BADGE has them by the file's name)
const ID = { car8: 1, lights8: 2, full8: 3, car7: 4, lights7: 5, light: 6, hot: 7, amber: 8 };
const LIGHT = 160;
// in parts of the car picture's width and height: the cabin, and the lamps (x, y, width, height)
const CABIN = [0.2, 0.05, 0.6, 0.3], LAMPS = [[0.035, 0.41, 0.25, 0.18], [0.715, 0.41, 0.25, 0.18]];

class Pictures {
    constructor(setImage, log) { this.set = setImage; this.log = log; this.has = {}; this.lit = ''; this.src = {}; this.tinted = {}; this.masks = {}; }
    /** Loads the pictures of this iDrive (8 or 7) once, full screen's when it is first used; a missing one is left out. */
    load(id8, full) {
        const want = id8 ? Object.assign({ car8: 'car8.png', lights8: 'lights8.png' }, full ? { full8: 'car8full.png' } : null) : { car7: 'car7.png', lights7: 'lights7.png' };
        Object.keys(want).forEach((k) => {
            if (this.has[k] !== undefined) return;
            this.has[k] = null;
            try {
                const p = readPng(fs.readFileSync(path.join(__dirname, want[k])));
                p.file = want[k]; this.src[k] = p; this.tinted[k] = null;
                this.has[k] = { id: ID[k], w: p.w, h: p.h };
            } catch (e) { this.log.warn('picture ' + want[k] + ': ' + (e && e.message || e)); }
        });
    }
    /**
     * The pictures with the paint, seats and headlights chosen (look: colors.js; null: as they are). only: these pictures and no others, for a page that shows one.
     * A repainted picture's original (up to 3 MB) stays only while colours are being tried on such a page: it is read again for the next colour.
     */
    tint(look, only) {
        const seats = look && look.seats, lights = look && look.lights, paint = look && look.paint, key = [seats ? seats.rgb : '', lights || '', paint || ''].join('|');
        (only || Object.keys(this.src)).forEach((k) => {
            const p = this.src[k], b = BADGE[FILE[k]];
            if (!p) return;
            if (this.tinted[k] !== key) {
                this.tinted[k] = key;
                if (!this.original(k)) return;
                let d = p.data;
                const own = !only && p.painted !== false;        // not kept after this, and the renderer has not got it: painted where it lies
                p.painted = !!(seats || lights || (paint && FILE[k]));
                if (p.painted) {
                    d = own ? new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.length) : new Uint8ClampedArray(p.data);
                    const each = (q, fn) => {
                        const x0 = Math.round(q[0] * p.w), x1 = Math.round((q[0] + q[2]) * p.w), y1 = Math.round((q[1] + q[3]) * p.h);
                        for (let y = Math.round(q[1] * p.h); y < y1; y++) for (let x = x0, i = (y * p.w + x0) * 4; x < x1; x++, i += 4) if (d[i + 3]) fn(i);
                    };
                    if (paint && FILE[k]) {
                        const m = this.masks[k] || (this.masks[k] = mask(p.w, p.h));
                        for (let n = 0, i = 0; n < m.length; n++, i += 4) if (m[n] && d[i + 3]) repaint(d, i, paint, m[n]);
                    }
                    if (seats && FILE[k]) each(CABIN, (i) => { if (!inside(b, i >> 2, p.w)) reseat(d, i, seats); });
                    if (lights) (FILE[k] ? LAMPS : [[0, 0, 1, 1]]).forEach((q) => each(q, (i) => relight(d, i, lights)));
                    d = new Uint8Array(d.buffer, d.byteOffset, d.length);
                }
                this.set(ID[k], p.w, p.h, d);
            }
            if (!only && p.painted) { p.data = null; delete this.masks[k]; }
        });
    }
    /** The picture as in its file, read again if it was let go of. false: it can't be, and the picture stays as it is. */
    original(k) {
        const p = this.src[k];
        if (p.data) return true;
        try {
            const q = readPng(fs.readFileSync(path.join(__dirname, p.file)));
            if (q.w !== p.w || q.h !== p.h) throw new Error('another size');
            p.data = q.data;
        } catch (e) { this.log.warn('picture ' + p.file + ': ' + (e && e.message || e)); }
        return !!p.data;
    }
    /** The soft light in the theme's colour. */
    lights(t) {
        // (Power's two alarms, effects.js: the same soft light in red and in amber, once)
        if (!this.lit) { this.set(ID.hot, 128, 128, softLight(128, [255, 30, 16], 1.5)); this.set(ID.amber, 96, 96, softLight(96, [255, 170, 0], 2.4)); }
        if (t.light === this.lit) return;
        this.lit = t.light;
        const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16));
        this.set(ID.light, LIGHT, LIGHT, softLight(LIGHT, rgb(t.light), 2.2));
    }
}

module.exports = { Pictures, readPng, softLight, ID };
