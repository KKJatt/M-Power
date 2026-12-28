'use strict';
/**
 * fault_read.js - read-only fault memory reader, strictly locked to UDS 19 02 0C.
 *
 * Allowed requests (checked byte-for-byte before sending; anything else throws):
 *   1. 19 02 0C to all units (functional 0xDF)
 *   2. 19 02 0C to one physical unit (0x00 .. 0xDE) that missed the functional broadcast
 */
const { Diag, parseDtcReply, hex, ALL } = require('./kit/diag');
const { steady } = require('./kit/steady');

const SID_DTC = 0x19;
const SUB_BY_MASK = 0x02;
const MASK_CURRENT = 0x0C;
const PARAMS = Object.freeze([SUB_BY_MASK, MASK_CURRENT]);

const LINKS = new WeakMap();

const isByte = (b) => Number.isInteger(b) && b >= 0 && b <= 0xFF;
const isUnit = (a) => Number.isInteger(a) && a >= 0 && a < ALL;

function checkFaultRead(target, sid, data, functional) {
    if (!Array.isArray(data) || !data.every(isByte)) {
        throw new Error('fault-read-only: invalid request bytes');
    }
    if (!isByte(target) || (!isUnit(target) && target !== ALL)) {
        throw new Error('fault-read-only: invalid target address ' + String(target));
    }
    if (Boolean(functional) !== (target === ALL)) {
        throw new Error('fault-read-only: 0xDF must be functional and physical units must not');
    }
    if (sid !== SID_DTC || data.length !== 2 || data[0] !== SUB_BY_MASK || data[1] !== MASK_CURRENT) {
        const s = isByte(sid) ? hex(sid) : String(sid);
        const b = data.map((x) => hex(x)).join(' ');
        throw new Error('fault-read-only: blocked ' + hex(target) + ' ' + s + (b ? ' ' + b : '') + ' (only 19 02 0C is permitted)');
    }
    return true;
}

class FaultReader {
    constructor(signals, log) {
        const diag = new Diag(signals, log);
        diag.quiet = false;
        diag.busyLog = false;
        LINKS.set(this, diag);
        this.log = log;
    }

    async init() {
        await LINKS.get(this).init();
        return this;
    }

    get ready() { return !!LINKS.get(this).p; }
    get error() { return LINKS.get(this).error; }
    get parked() { return LINKS.get(this).parked(); }

    async readAll(opts) {
        const d = PARAMS.slice();
        checkFaultRead(ALL, SID_DTC, d, true);
        const diag = LINKS.get(this);
        if (diag.parked()) return { parked: true, map: new Map() };
        let heard = steady(), timer = null;
        const all = diag.functional(SID_DTC, d, {
            idleMs: (opts && opts.idleMs) || 3500,
            maxMs: (opts && opts.maxMs) || 20000,
            onReply: (ecu, n) => { heard = steady(); if (opts && opts.onReply) opts.onReply(ecu, n); },
        });
        // given up (the page was left): the units still answering get a second of quiet, then others may ask again
        const left = new Promise((resolve) => { timer = setInterval(() => { if (opts && opts.stop && opts.stop() && steady() - heard > 1000) resolve(null); }, 100); });
        let raw;
        try { raw = await Promise.race([all, left]); } finally { clearInterval(timer); }
        if (!raw) return { parked: false, stopped: true, map: new Map() };
        const out = new Map();
        raw.forEach((uds, addr) => {
            if (!isUnit(addr)) return;
            out.set(addr, parseDtcReply(uds, PARAMS));
        });
        return { parked: false, map: out };
    }

    async readOne(addr, timeoutMs) {
        const d = PARAMS.slice();
        checkFaultRead(addr, SID_DTC, d, false);
        const diag = LINKS.get(this);
        if (diag.parked()) return { parked: true, reply: null };
        const accept = (u) => (u[0] === 0x59 && u[1] === SUB_BY_MASK) || (u[0] === 0x7F && u[1] === SID_DTC);
        const uds = await diag.physical(addr, SID_DTC, d, timeoutMs || 2500, accept);
        return { parked: false, reply: uds ? parseDtcReply(uds, PARAMS) : null };
    }
}

module.exports = { FaultReader, checkFaultRead, PARAMS, SID_DTC, SUB_BY_MASK, MASK_CURRENT, isUnit };
