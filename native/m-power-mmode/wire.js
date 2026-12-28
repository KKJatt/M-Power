'use strict';
/**
 * wire.js - BMW's own layout of a value (someip-interfaces.json, as the head unit's generator gives it), read byte
 * by byte: build the M Mode button's press from it, and read the bytes of what the car sends.
 */
const safeName = (n) => typeof n === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(n) && ['constructor', 'prototype'].indexOf(n.toLowerCase()) < 0;
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/** The width in bytes of a single value, 0 when it is not a plain number of a known size. */
function widthOf(f) {
    if (!f) return 0;
    let w = 0;
    if (f.t === 'Enum') w = [1, 2, 4].indexOf(f.w || 4) >= 0 ? f.w || 4 : 0;
    else if (f.t === 'Bool' || f.t === 'Boolean') w = 1;
    else { const m = /^U?Int(8|16|32)$/.exec(f.t); w = m ? Number(m[1]) / 8 : 0; }
    return w && (f.bw === undefined || Number(f.bw) === w * 8) ? w : 0;
}

/**
 * The single values of a layout in wire order: [{ path, field, width, offset }], or an Error. partial: what comes
 * before a field that is not understood, instead of the Error (enough to read the bytes ahead of it).
 */
function leaves(schema, partial) {
    const out = [];
    let offset = 0;
    const all = (function walk(f, path, depth) {
        if (!f || depth > 6 || out.length > 64) throw new Error('layout not understood');
        if (f.t === 'Struct' && Array.isArray(f.e) && f.e.length) {
            const seen = {};
            f.e.forEach((m) => {
                if (!m || !safeName(m.n) || has(seen, m.n)) throw new Error('a field without a usable name');
                seen[m.n] = true;
                walk(m, path.concat(m.n), depth + 1);
            });
        } else if (f.t === 'ArrayF' && Number.isInteger(f.l) && f.l > 0 && f.l <= 32) {
            for (let i = 0; i < f.l; i++) walk(f.e, path.concat(i), depth + 1);
        } else {
            const width = widthOf(f);
            if (!width) throw new Error('a field of unknown size (' + String(f.t).slice(0, 20) + ')');
            out.push({ path, field: f, width, offset });
            offset += width;
        }
    });
    try { all(schema, [], 0); } catch (e) { if (!partial || !out.length) throw e; }
    return out;
}

/** The press values the car's button takes: 3, twelve zeros, then 0 (released), 1 (ROAD) or 2 (SPORT). */
const PRESS = { release: 0, road: 1, sport: 2 };
function pressArguments(schema) {
    if (!schema || schema.t !== 'Struct') throw new Error('the command is not a structure');
    const list = leaves(schema);
    if (list.length !== 14 || list.some((l) => l.width !== 1)) throw new Error('not 14 one-byte fields (' + list.length + ' fields)');
    const build = (code) => {
        let next = 0;
        return (function walk(f) {
            if (f.t === 'Struct') { const o = {}; f.e.forEach((m) => { o[m.n] = walk(m); }); return o; }
            if (f.t === 'ArrayF') return Array.from({ length: f.l }, () => walk(f.e));
            const i = next++, raw = i === 0 ? 3 : i === 13 ? code : 0;
            if (f.t === 'Enum') {
                const name = Object.keys(f.e || {}).filter((k) => f.e[k] === raw)[0];
                if (!name) throw new Error('field ' + (i + 1) + ' has no name for the value ' + raw);
                return name;
            }
            if (f.t === 'Bool' || f.t === 'Boolean') { if (raw > 1) throw new Error('field ' + (i + 1) + ' is on / off only'); return raw === 1; }
            return raw;
        })(schema);
    };
    return { release: build(PRESS.release), road: build(PRESS.road), sport: build(PRESS.sport) };
}

/** The number of one field of a value the car sent (an enum comes as its name or its number), or null. */
function numberAt(leaf, value) {
    const dig = (v) => leaf.path.reduce((r, k) => (r === null || r === undefined ? r : r[k]), v);
    let x = dig(value);
    if (x === undefined && has(value, 'value')) x = dig(value.value);
    if (x && typeof x === 'object' && has(x, 'value')) x = x.value;
    if (typeof x === 'string' && leaf.field.t === 'Enum' && has(leaf.field.e, x)) x = leaf.field.e[x];
    if (typeof x === 'boolean') x = x ? 1 : 0;
    return Number.isInteger(x) ? x : null;
}

/** A reader of a layout: at(value, offset) -> the one-byte field there or null; hex(value) -> all its bytes. */
function reader(schema) {
    const list = leaves(schema, true);
    return {
        name: (offset) => { const l = list.filter((x) => x.offset === offset)[0]; return l ? String(l.path[l.path.length - 1]) : null; },
        at(value, offset) {
            const l = list.filter((x) => x.offset === offset && x.width === 1)[0];
            if (!l) return null;
            const n = numberAt(l, value);
            return n !== null && n >= 0 && n <= 255 ? n : null;
        },
        hex(value) {
            return list.map((l) => {
                const n = numberAt(l, value);
                return n === null || n < 0 ? Array(l.width + 1).join('??') : ('0000000' + n.toString(16).toUpperCase()).slice(-l.width * 2);
            }).join(' ');
        },
    };
}

module.exports = { pressArguments, reader, leaves, numberAt };
