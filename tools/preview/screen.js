/* Draws the app's recorded frames (kit/record.js) on a browser canvas, in the place of the car's graphics renderer. */
var Screen = (function () {
    'use strict';
    const css = (v) => 'rgba(' + (v >>> 24) + ',' + ((v >>> 16) & 255) + ',' + ((v >>> 8) & 255) + ',' + ((v & 255) / 255) + ')';
    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
    const R = Math.PI / 180;

    /** rec: the app's own kit/record.js. */
    function player(rec) {
        const OP = rec.OP, glyphs = new Map(), pictures = new Map();
        const glyph = (f, x, y, w, h, colour) => {
            const key = f.family + f.size + (f.cacheKey || '') + '/' + x + '/' + y + '/' + (colour >>> 8);
            let c = glyphs.get(key);
            if (c) return c;
            if (glyphs.size > 3000) glyphs.clear();
            c = canvas(w + 2, h + 2);
            const g = c.getContext('2d'), im = g.createImageData(c.width, c.height), a = f.alpha;
            for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const o = ((i + 1) * c.width + j + 1) * 4; im.data[o] = colour >>> 24; im.data[o + 1] = (colour >>> 16) & 255; im.data[o + 2] = (colour >>> 8) & 255; im.data[o + 3] = a[(y + i) * f.atlasW + x + j]; }
            g.putImageData(im, 0, 0); glyphs.set(key, c);
            return c;
        };
        const picture = (id) => {
            const im = rec.imageById.get(id), have = pictures.get(id);
            if (!im || !im.data) return null;
            if (have && have.ver === im.ver) return have.c;
            const c = canvas(im.w, im.h), g = c.getContext('2d'), d = g.createImageData(im.w, im.h), s = im.data, o = d.data;
            for (let i = 0; i < o.length; i += 4) { const a = s[i + 3], k = a ? 255 / a : 0; o[i] = s[i] * k; o[i + 1] = s[i + 1] * k; o[i + 2] = s[i + 2] * k; o[i + 3] = a; }
            g.putImageData(d, 0, 0); pictures.set(id, { ver: im.ver, c });
            return c;
        };
        return function play(g, words, S, OX, OY) {
            const u = words, f = new Float32Array(u.buffer, u.byteOffset, u.length), n = u.length;
            let alpha = 1, s = S, ox = OX, oy = OY, i = 0;
            const place = () => { g.setTransform(s, 0, 0, s, ox, oy); g.globalAlpha = alpha; };
            const poly = (p, c) => { g.beginPath(); for (let k = 0; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]); g.closePath(); g.fillStyle = c; g.fill(); };
            const round = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
            const colours = (l) => (t, k) => { l.forEach((c, j) => t.addColorStop(k ? k(j / (l.length - 1)) : j / (l.length - 1), typeof c === 'string' ? c : css(rec.pack(c)))); return t; };
            g.save(); g.save(); place();
            while (i < n) {
                const op = u[i++];
                switch (op) {
                case OP.CLEAR: g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); if (u[i] & 255) { g.fillStyle = css(u[i]); g.fillRect(0, 0, g.canvas.width, g.canvas.height); } g.restore(); i += 1; break;
                case OP.RECT: g.fillStyle = css(u[i + 4]); g.fillRect(f[i], f[i + 1], f[i + 2], f[i + 3]); i += 5; break;
                case OP.GRAD: case OP.CARD: {
                    const card = op === OP.CARD, x = f[i], y = f[i + 1], w = f[i + 2], h = f[i + 3], r = card ? f[i + 4] : 0, k = u[i + (card ? 5 : 4)];
                    i += card ? 6 : 5;
                    const l = g.createLinearGradient(0, y, 0, y + h);
                    for (let j = 0; j < k; j++) l.addColorStop(Math.max(0, Math.min(1, f[i + j * 2])), css(u[i + j * 2 + 1]));
                    i += k * 2; g.fillStyle = l;
                    if (r) { round(x, y, w, h, r); g.fill(); } else g.fillRect(x, y, w, h);
                    break;
                }
                case OP.RRECT: round(f[i], f[i + 1], f[i + 2], f[i + 3], f[i + 4]); g.fillStyle = css(u[i + 5]); g.fill(); i += 6; break;
                case OP.RSTROKE: { const q = f[i + 5]; round(f[i] + q / 2, f[i + 1] + q / 2, f[i + 2] - q, f[i + 3] - q, f[i + 4] - q / 2); g.lineWidth = q; g.strokeStyle = css(u[i + 6]); g.stroke(); i += 7; break; }
                case OP.RAMPRECT: { round(f[i], f[i + 1], f[i + 2], f[i + 3], f[i + 4]); g.fillStyle = colours(rec.rampList[u[i + 5]] || ['#fff', '#fff'])(g.createLinearGradient(f[i + 6], 0, f[i + 6] + f[i + 7], 0)); g.fill(); i += 8; break; }
                case OP.ARC: {
                    const x = f[i], y = f[i + 1], r0 = f[i + 2], r1 = f[i + 3], a0 = Math.min(f[i + 4], f[i + 5]), a1 = Math.max(f[i + 4], f[i + 5]), fl = u[i + 7];
                    g.beginPath();
                    if (a1 - a0 >= 360) { g.arc(x, y, r1, 0, 2 * Math.PI); if (r0 > 0) { g.closePath(); g.moveTo(x + r0, y); g.arc(x, y, r0, 0, 2 * Math.PI, true); } } else { g.arc(x, y, r1, (a0 - 90) * R, (a1 - 90) * R); g.arc(x, y, r0, (a1 - 90) * R, (a0 - 90) * R, true); }
                    g.closePath();
                    let c = css(u[i + 6]);
                    if (fl & 2) { const from = f[i + 9], to = f[i + 10], l = rec.rampList[u[i + 8]] || ['#fff', '#fff']; c = colours(l)(g.createConicGradient((Math.min(from, to) - 90) * R, x, y), (q) => Math.min(1, (from < to ? q : 1 - q) * Math.abs(to - from) / 360)); }
                    g.fillStyle = c; g.fill();
                    if (fl & 1 && a1 - a0 < 360) [a0, a1].forEach((a) => { const m = (r0 + r1) / 2; g.beginPath(); g.arc(x + Math.sin(a * R) * m, y - Math.cos(a * R) * m, (r1 - r0) / 2, 0, 2 * Math.PI); g.fill(); });
                    i += 11; break;
                }
                case OP.LINE: g.beginPath(); g.moveTo(f[i], f[i + 1]); g.lineTo(f[i + 2], f[i + 3]); g.lineWidth = f[i + 4]; g.strokeStyle = css(u[i + 5]); g.stroke(); i += 6; break;
                case OP.QUAD: poly(f.subarray(i, i + 8), css(u[i + 8])); i += 9; break;
                case OP.TRIS: {
                    const k = u[i++];
                    g.beginPath(); g.fillStyle = css(u[i + 2]);
                    for (let t = 0; t < k; t++) { const b = i + t * 9; g.moveTo(f[b], f[b + 1]); g.lineTo(f[b + 3], f[b + 4]); g.lineTo(f[b + 6], f[b + 7]); g.closePath(); }
                    g.fill(); i += k * 9; break;
                }
                case OP.GLYPHS: {
                    const fo = rec.atlasById(u[i]), c = u[i + 1], k = u[i + 2]; i += 3;
                    g.globalAlpha = alpha * (c & 255) / 255;
                    if (fo) for (let q = 0; q < k; q++) {
                        const b = i + q * 8, w = f[b + 6] - f[b + 4], h = f[b + 7] - f[b + 5], kx = f[b + 2] / w, ky = f[b + 3] / h;
                        g.drawImage(glyph(fo, f[b + 4], f[b + 5], w, h, c), f[b] - kx, f[b + 1] - ky, (w + 2) * kx, (h + 2) * ky);
                    }
                    g.globalAlpha = alpha; i += k * 8; break;
                }
                case OP.LAYER: { const L = rec.layerById.get(u[i]); if (L) { play(g, L.words, s, ox + f[i + 1] * s, oy + f[i + 2] * s); place(); } i += 3; break; }
                case OP.IMAGE: { const c = picture(u[i + 5]), r = f[i + 4]; if (c) { if (r) { g.save(); round(f[i], f[i + 1], f[i + 2], f[i + 3], r); g.clip(); } g.drawImage(c, f[i], f[i + 1], f[i + 2], f[i + 3]); if (r) g.restore(); } i += 6; break; }
                case OP.CLIP: g.restore(); g.save(); place(); g.beginPath(); g.rect(f[i], f[i + 1], f[i + 2], f[i + 3]); g.clip(); i += 4; break;
                case OP.NOCLIP: g.restore(); g.save(); place(); break;
                case OP.ALPHA: alpha = f[i]; g.globalAlpha = alpha; i += 1; break;
                case OP.XF: if (f[i] > 0) { s = f[i]; ox = f[i + 1]; oy = f[i + 2]; } else { s = S; ox = OX; oy = OY; } place(); i += 3; break;
                default: i = n;
                }
            }
            g.restore(); g.restore();
        };
    }
    return { player, canvas };
}());
