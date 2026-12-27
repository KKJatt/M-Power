/* The few parts of Node the app uses, for a browser: Buffer, zlib, fs (in memory), path, events, timers that can be stopped. */
var Node = (function () {
    'use strict';
    class Buffer extends Uint8Array {
        static alloc(n) { return new Buffer(n); }
        static allocUnsafe(n) { return new Buffer(n); }
        static byteLength(s) { return typeof s === 'string' ? new TextEncoder().encode(s).length : s.byteLength; }
        static isBuffer(b) { return b instanceof Buffer; }
        static from(x, a, b) {
            if (typeof x === 'string') {
                if (a === 'base64') { const s = atob(x), o = new Buffer(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
                const u = a === 'latin1' ? Array.from(x, (c) => c.charCodeAt(0)) : new TextEncoder().encode(x);
                const o = new Buffer(u.length); o.set(u); return o;
            }
            if (x instanceof ArrayBuffer) return new Buffer(x, a || 0, b === undefined ? x.byteLength - (a || 0) : b);
            const o = new Buffer(x.length); o.set(x); return o;
        }
        static concat(list) { let n = 0; list.forEach((x) => { n += x.length; }); const o = new Buffer(n); n = 0; list.forEach((x) => { o.set(x, n); n += x.length; }); return o; }
        _v() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
        readUInt32BE(i) { return this._v().getUint32(i, false); }
        readUInt32LE(i) { return this._v().getUint32(i, true); }
        readUInt16BE(i) { return this._v().getUint16(i, false); }
        writeUInt32LE(v, i) { this._v().setUint32(i, v, true); }
        writeUInt32BE(v, i) { this._v().setUint32(i, v, false); }
        slice(a, b) { return this.subarray(a, b); }
        equals(b) { if (b.length !== this.length) return false; for (let i = 0; i < b.length; i++) if (b[i] !== this[i]) return false; return true; }
        copy(to, at, a, b) { to.set(this.subarray(a || 0, b === undefined ? this.length : b), at || 0); }
        toString(enc, a, b) {
            const p = this.subarray(a || 0, b === undefined ? this.length : b);
            if (enc === 'latin1' || enc === 'binary') { let s = ''; for (let i = 0; i < p.length; i++) s += String.fromCharCode(p[i]); return s; }
            if (enc === 'hex') return Array.from(p, (v) => (v < 16 ? '0' : '') + v.toString(16)).join('');
            return new TextDecoder().decode(p);
        }
    }

    /* RFC 1950 / 1951 */
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DX = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    function table(lens) {                    // every 15 bit look-ahead -> symbol << 4 | length
        const MAX = lens.reduce((a, b) => Math.max(a, b), 1), t = new Uint16Array(1 << MAX), count = new Array(17).fill(0), next = new Array(17).fill(0);
        lens.forEach((l) => { if (l) count[l]++; });
        for (let i = 1, c = 0; i <= 16; i++) { c = (c + (i > 1 ? count[i - 1] : 0)) << 1; next[i] = c; }
        lens.forEach((l, s) => {
            if (!l) return;
            let c = next[l]++, r = 0;
            for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
            for (let i = r; i < t.length; i += 1 << l) t[i] = (s << 4) | l;
        });
        return { t, MAX };
    }
    function inflateRaw(src, at) {
        let out = new Uint8Array(Math.max(1024, src.length * 4)), n = 0, bits = 0, have = 0;
        const need = (k) => { while (have < k) { bits |= (src[at++] || 0) << have; have += 8; } };
        const take = (k) => { if (!k) return 0; need(k); const v = bits & ((1 << k) - 1); bits >>>= k; have -= k; return v; };
        const sym = (h) => { need(h.MAX); const e = h.t[bits & ((1 << h.MAX) - 1)]; bits >>>= e & 15; have -= e & 15; return e >> 4; };
        const room = (k) => { if (n + k > out.length) { const o = new Uint8Array(Math.max(out.length * 2, n + k)); o.set(out); out = o; } };
        let last = 0, fixed = null;
        while (!last) {
            last = take(1);
            const type = take(2);
            if (type === 0) {
                bits = 0; at -= have >> 3; have = 0;
                const len = src[at] | (src[at + 1] << 8); at += 4; room(len); out.set(src.subarray(at, at + len), n); n += len; at += len; continue;
            }
            let L, D;
            if (type === 1) {
                if (!fixed) { const l = []; for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8); fixed = [table(l), table(new Array(30).fill(5))]; }
                L = fixed[0]; D = fixed[1];
            } else {
                const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, cl = new Array(19).fill(0), O = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
                for (let i = 0; i < nc; i++) cl[O[i]] = take(3);
                const C = table(cl), l = [];
                while (l.length < nl + nd) {
                    const s = sym(C);
                    if (s < 16) l.push(s);
                    else { const v = s === 16 ? l[l.length - 1] : 0; let k = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7); while (k--) l.push(v); }
                }
                L = table(l.slice(0, nl)); D = table(l.slice(nl));
            }
            for (;;) {
                const s = sym(L);
                if (s < 256) { if (n >= out.length) room(1); out[n++] = s; continue; }
                if (s === 256) break;
                const len = LB[s - 257] + take(LX[s - 257]), d = sym(D), dist = DB[d] + take(DX[d]);
                room(len);
                for (let i = 0; i < len; i++, n++) out[n] = out[n - dist];
            }
        }
        const b = new Buffer(n); b.set(out.subarray(0, n)); return b;
    }
    const zlib = {
        inflateSync: (b) => inflateRaw(b, 2),
        deflateRawSync: (b) => {              // stored, not packed: only the log page's codes use it
            const parts = [];
            for (let i = 0; i < b.length || !i; i += 65535) { const p = b.subarray(i, i + 65535), h = new Buffer(5); h[0] = i + 65535 >= b.length ? 1 : 0; h[1] = p.length & 255; h[2] = p.length >> 8; h[3] = h[1] ^ 255; h[4] = h[2] ^ 255; parts.push(h, p); }
            return Buffer.concat(parts);
        },
        constants: {},
    };

    const norm = (p) => { const out = []; p.split('/').forEach((s) => { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }); return '/' + out.join('/'); };
    const path = {
        sep: '/', join: (...a) => norm(a.join('/')), dirname: (p) => p.replace(/\/[^/]*$/, '') || '/', basename: (p) => p.split('/').pop(),
        resolve: (...a) => { let r = ''; a.forEach((x) => { r = x.charAt(0) === '/' ? x : r + '/' + x; }); return norm(r); },
    };

    /** files: { path: text or base64 (binary[path]) }; what is written stays in memory. */
    function memoryFs(files, binary) {
        const mine = {}, none = (p) => Object.assign(new Error('ENOENT: ' + p), { code: 'ENOENT' }), open = {};
        const get = (p) => {
            if (mine[p] !== undefined) return mine[p];
            if (binary[p] !== undefined) return (mine[p] = Buffer.from(binary[p], 'base64'));
            if (files[p] !== undefined) return files[p];
            throw none(p);
        };
        let fd = 10;
        const fs = {
            readFileSync: (p, enc) => { const d = get(p); return enc ? (typeof d === 'string' ? d : d.toString()) : typeof d === 'string' ? Buffer.from(d) : d; },
            writeFileSync: (p, d) => { mine[p] = d; }, appendFileSync: (p, d) => { mine[p] = (mine[p] || '') + d; },
            existsSync: (p) => { try { get(p); return true; } catch (e) { return false; } },
            renameSync: (a, b) => { mine[b] = get(a); delete mine[a]; }, unlinkSync: (p) => { delete mine[p]; },
            readdirSync: (p) => Object.keys(mine).filter((k) => k.indexOf(p + '/') === 0).map((k) => k.slice(p.length + 1)),
            statSync: (p) => ({ size: fs.readFileSync(p).length, isSocket: () => false }), mkdirSync() {}, chmodSync() {},
            openSync: (p) => { open[++fd] = fs.readFileSync(p); return fd; }, fstatSync: (f) => ({ size: open[f].length }), closeSync: (f) => { delete open[f]; },
            readSync: (f, b, at, n, pos) => { b.set(open[f].subarray(pos, pos + n), at); return n; },
        };
        return fs;
    }

    class EventEmitter {
        on(n, f) { (this._l = this._l || {}); (this._l[n] = this._l[n] || []).push(f); return this; }
        once(n, f) { const g = (...a) => { this.removeListener(n, g); f(...a); }; return this.on(n, g); }
        removeListener(n, f) { if (this._l && this._l[n]) this._l[n] = this._l[n].filter((x) => x !== f); return this; }
        removeAllListeners(n) { if (this._l) delete this._l[n]; return this; }
        emit(n, ...a) { const l = (this._l && this._l[n]) || []; l.slice().forEach((f) => f.apply(this, a)); return l.length > 0; }
    }
    EventEmitter.EventEmitter = EventEmitter;

    /** Timers that all end at once, when the app is started again as the other iDrive. */
    function timers() {
        const T = new Set(), I = new Set(), wrap = (id) => ({ id, unref() { return this; }, ref() { return this; } });
        let over = false;
        return {
            setTimeout: (f, ms, ...a) => { const w = wrap(0); if (over) return w; w.id = window.setTimeout(() => { T.delete(w); f(...a); }, ms); T.add(w); return w; },
            clearTimeout: (w) => { if (w) { window.clearTimeout(w.id); T.delete(w); } },
            setInterval: (f, ms, ...a) => { const w = wrap(0); if (over) return w; w.id = window.setInterval(f, ms, ...a); I.add(w); return w; },
            clearInterval: (w) => { if (w) { window.clearInterval(w.id); I.delete(w); } },
            setImmediate: (f, ...a) => { const w = wrap(0); if (over) return w; w.id = window.setTimeout(() => { T.delete(w); f(...a); }, 0); T.add(w); return w; },
            end: () => { over = true; T.forEach((w) => window.clearTimeout(w.id)); I.forEach((w) => window.clearInterval(w.id)); },
        };
    }
    return { Buffer, zlib, path, memoryFs, EventEmitter, timers };
}());
