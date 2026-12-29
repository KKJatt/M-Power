'use strict';
/**
 * health_data.js - service items from the cluster, packed per-unit fault descriptions,
 * safe fault history storage, and read-only fault scan coordination.
 */
const fs = require('fs');
const path = require('path');
const { ECU } = require('./kit/ecus');
const { hex } = require('./kit/diag');
const fonts = require('./kit/fonts');
const pack = require('./kit/pack');
const { steady } = require('./kit/steady');
const { isNum } = require('./common');
const { FaultReader, isUnit } = require('./fault_read');

const KOMBI2 = 'de.bmw.infotainment.KombiInterface_2';
const VITAL_ECUS = Object.freeze([0x12, 0x01, 0x29, 0x30]);
const VITAL_SHORT = { 0x12: 'engine', 0x01: 'airbags', 0x29: 'brakes', 0x30: 'steering' };
const MAX_HIST_BYTES = 512 * 1024;
const SERVICE_WAIT_MS = 15000;
const NO_SYNC = ['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EISDIR'];

let faultPack = null;
function getFaultPack() {
    if (!faultPack) faultPack = pack.open(path.join(__dirname, 'faults'));
    return faultPack;
}

function describeFault(addr, rawCode) {
    if (!isUnit(addr)) return null;
    const code = String(rawCode || '').trim().toUpperCase().replace(/^0X/, '').padStart(6, '0');
    if (!/^[0-9A-F]{6}$/.test(code)) return null;
    const hit = getFaultPack().get(hex(addr) + '.json', code);
    if (Array.isArray(hit) && typeof hit[0] === 'string' && hit[0].trim()) {
        return {
            short: hit[0].trim().slice(0, 80),
            detail: typeof hit[1] === 'string' && hit[1].trim() ? hit[1].trim().slice(0, 320) : hit[0].trim().slice(0, 80),
        };
    }
    return null;
}

const ecuTitle = (addr) => (ECU[addr] ? ECU[addr] + ' (0x' + hex(addr) + ')' : 'ECU 0x' + hex(addr));
const ecuShort = (addr) => ECU[addr] || ('ECU 0x' + hex(addr));

function faultState(statusByte) {
    const b = Number(statusByte) || 0;
    if ((b & 0x01) || (b & 0x80)) return { state: 'active', label: 'Active', rank: 0, tone: 'crit' };
    if (b & 0x04) return { state: 'pending', label: 'Pending', rank: 1, tone: 'warn' };
    return { state: 'stored', label: 'Stored', rank: 2, tone: 'dim' };
}

function writeSafe(file, text) {
    const tmp = file + '.' + process.pid + '.tmp';
    const body = Buffer.from(text, 'utf8');
    try { fs.unlinkSync(tmp); } catch (e) {}
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
        let at = 0;
        while (at < body.length) at += fs.writeSync(fd, body, at, body.length - at);
        fs.fsyncSync(fd);
    } catch (e) {
        try { fs.closeSync(fd); } catch (x) {}
        try { fs.unlinkSync(tmp); } catch (x) {}
        throw e;
    }
    fs.closeSync(fd);
    fs.renameSync(tmp, file);
    let dir = null;
    try {
        dir = fs.openSync(path.dirname(file), 'r');
        fs.fsyncSync(dir);
    } catch (e) {
        if (dir !== null && NO_SYNC.indexOf(e && e.code) < 0) throw e;
    } finally {
        if (dir !== null) try { fs.closeSync(dir); } catch (x) {}
    }
}

function readSafeJson(file, maxBytes) {
    let fd = null;
    try {
        const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
        fd = fs.openSync(file, flags);
        const st = fs.fstatSync(fd);
        if (!st.isFile() || st.size < 2 || st.size > maxBytes) return null;
        const buf = Buffer.alloc(st.size);
        let at = 0;
        while (at < buf.length) {
            const n = fs.readSync(fd, buf, at, buf.length - at, at);
            if (!n) break;
            at += n;
        }
        return JSON.parse(buf.slice(0, at).toString('utf8'));
    } catch (e) {
        return null;
    } finally {
        if (fd !== null) try { fs.closeSync(fd); } catch (e) {}
    }
}

const CBS_COLORS = { DEFAULT: 0, RED: 1, YELLOW: 2, GREEN: 3, ORANGE: 4 };
const CBS_FALLBACK_NAMES = {
    0x01: 'Engine oil', 0x02: 'Front brakes', 0x03: 'Brake fluid', 0x06: 'Rear brakes',
    0x07: 'Particulate filter', 0x0A: 'Spark plugs', 0x11: 'Vehicle check',
    0x20: 'Statutory inspection', 0x21: 'Emissions inspection', 0x64: 'Vehicle check',
};
const HMI_ASCII = {
    'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'Ä': 'Ae', 'Ö': 'Oe', 'Ü': 'Ue', 'ß': 'ss',
    'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n',
    'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z',
    'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N',
    'Ó': 'O', 'Ś': 'S', 'Ź': 'Z', 'Ż': 'Z',
    '\u00a0': ' ', '\u202f': ' ',
};

function findMember(v, key) {
    if (!v || typeof v !== 'object') return null;
    if (key in v) return v;
    const ks = Object.keys(v);
    for (let i = 0; i < ks.length; i++) {
        const r = findMember(v[ks[i]], key);
        if (r) return r;
    }
    return null;
}

function cleanText(s) {
    return String(s === undefined || s === null ? '' : s).normalize('NFC')
        .replace(/[^ -~]/g, (ch) => HMI_ASCII[ch] || ch)
        .replace(/[\x00-\x1f\x7f]/g, '').trim();
}

function drawable(s) {
    const f = fonts.get('bold', 30, s);
    return !!f && Array.from(s).every((ch) => f.glyphs[ch.codePointAt(0)]);
}

const usable = (s) => !!s && drawable(s) && !/[?\ufffd]/.test(s);

function cleanCbsValue(s) {
    if (!s || drawable(s)) return s;
    const ym = s.match(/(\d{4})\D+(\d{1,2})(?!\d)/), my = s.match(/(?:^|\D)(\d{1,2})\D+(\d{4})/);
    if (ym) return ym[2].padStart(2, '0') + '/' + ym[1];
    if (my) return my[1].padStart(2, '0') + '/' + my[2];
    return Array.from(s).filter((ch) => drawable(ch)).join('').replace(/\s+/g, ' ').trim();
}

function cbsUrgency(colour) {
    if (colour === 1) return { rank: 0, status: 'Due now', tone: 'crit' };
    if (colour === 2 || colour === 4) return { rank: 1, status: 'Due soon', tone: 'warn' };
    if (colour === 3) return { rank: 2, status: 'OK', tone: 'ok' };
    return { rank: 3, status: 'OK', tone: 'dim' };
}

function parseDueOrder(dateStr) {
    const s = String(dateStr || '').trim();
    let m;
    if ((m = /^(\d{1,2})[./-](\d{4})$/.exec(s))) return (+m[2]) * 12 + (+m[1]);
    if ((m = /^(\d{4})[./-](\d{1,2})$/.exec(s))) return (+m[1]) * 12 + (+m[2]);
    if ((m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s))) return (+m[3]) * 12 + (+m[2]);
    return 999999;
}

function parseServiceList(v) {
    const arr = Array.isArray(v) ? v : (v && (v.cbsDataServiceList || v.value)) || [];
    const items = arr.map((e, idx) => {
        const s = findMember(e, 'cBSIdentifier') || {};
        const id = s.cBSIdentifier;
        const rawName = cleanText(s.cBSServcieName !== undefined ? s.cBSServcieName : s.cBSServiceName);
        if (id === undefined || !rawName) return null;
        const cNum = typeof s.cBSColor === 'number' ? s.cBSColor : (CBS_COLORS[String(s.cBSColor)] || 0);
        const urg = cbsUrgency(cNum);
        const name = usable(rawName) ? rawName : (CBS_FALLBACK_NAMES[id] || ('Service item ' + id));
        const way = cleanCbsValue(cleanText(s.cBSServiceWay));
        const date = cleanCbsValue(cleanText(s.cBSServiceDate));
        return {
            id, idx, colour: cNum,
            rank: urg.rank, status: urg.status, tone: urg.tone,
            name,
            way: way || '--',
            date: date || '--',
            dueSort: parseDueOrder(date),
        };
    }).filter(Boolean);

    items.sort((a, b) => a.rank - b.rank || a.dueSort - b.dueSort || a.idx - b.idx);
    return items;
}

const DEMO_SERVICE = [
    { id: 3, idx: 0, colour: 1, rank: 0, status: 'Due now', tone: 'crit', name: 'Brake fluid', way: '--', date: '11/2026', dueSort: 24323 },
    { id: 1, idx: 1, colour: 2, rank: 1, status: 'Due soon', tone: 'warn', name: 'Engine oil', mi: 1200, date: '03/2027', dueSort: 24327 },
    { id: 17, idx: 2, colour: 3, rank: 2, status: 'OK', tone: 'ok', name: 'Vehicle check', mi: 9800, date: '11/2027', dueSort: 24335 },
    { id: 2, idx: 3, colour: 3, rank: 2, status: 'OK', tone: 'ok', name: 'Front brakes', mi: 18000, date: '--', dueSort: 999999 },
    { id: 6, idx: 4, colour: 3, rank: 2, status: 'OK', tone: 'ok', name: 'Rear brakes', mi: 24000, date: '--', dueSort: 999999 },
    { id: 32, idx: 5, colour: 3, rank: 2, status: 'OK', tone: 'ok', name: 'Statutory inspection', way: '--', date: '05/2028', dueSort: 24341 },
];

/** A fault as the page shows it; f: as it is kept */
function row(key, f, stateLabel, notRead, demo) {
    const desc = describeFault(f.addr, f.code), st = faultState(f.statusByte), gone = !f.present;
    return {
        key, addr: f.addr, code: f.code, unitName: ecuTitle(f.addr), unitShort: ecuShort(f.addr),
        short: desc ? desc.short : 'No description', detail: desc ? desc.detail : 'No description', hasDesc: !!desc,
        present: f.present, notRead, demo, stateLabel, state: gone ? 'gone' : st.state, rank: gone ? 3 : st.rank, tone: gone ? 'ok' : st.tone,
        firstAt: f.firstAt, firstOdoMi: f.firstOdoMi, lastAt: f.lastAt, lastOdoMi: f.lastOdoMi, goneAt: f.goneAt, goneOdoMi: f.goneOdoMi,
    };
}
const byRank = (a, b) => a.rank - b.rank || a.addr - b.addr || (a.code < b.code ? -1 : 1);

function demoScanData(nowWall, odoMi) {
    const D = 86400000;
    const mi = isNum(odoMi) ? Math.round(odoMi) : 15447;
    const mk = (addr, code, statusByte, firstAgo, firstOff) => row(hex(addr) + ':' + code, {
        addr, code, statusByte, present: true, firstAt: nowWall - firstAgo, firstOdoMi: Math.max(0, mi - firstOff), lastAt: nowWall, lastOdoMi: mi, goneAt: null, goneOdoMi: null,
    }, faultState(statusByte).label, false, true);
    const list = [
        mk(0x12, '120308', 0x09, 5 * D, 210),
        mk(0x29, '480A12', 0x04, 2 * D, 65),
        mk(0x40, '80402F', 0x08, 14 * D, 640),
        mk(0x63, 'FFFFFF', 0x08, 9 * D, 380),
    ];
    list.sort(byRank);
    return {
        at: nowWall,
        demo: true,
        answered: 28,
        missingVital: [],
        notReadUnits: [],
        complete: true,
        summary: '1 active, 1 pending, 2 stored, 28 units answered',
        faults: list,
    };
}

class HealthSession {
    constructor(opts) {
        this.signals = opts.signals;
        this.dataDir = opts.dataDir;
        this.log = opts.log;
        this.getDemo = opts.demo || (() => false);
        this.getOdoMi = opts.odoMi || (() => null);
        this.isCarOff = opts.carOff || (() => false);
        this.pauseEngine = opts.pauseEngine || (() => {});       // (true) resolves once nothing else is waiting for an answer
        this.onChange = opts.onChange || (() => {});

        this.histFile = this.dataDir ? path.join(this.dataDir, 'health_history.json') : null;
        this.hist = this._loadHistory();

        this.pageOpen = false;
        this.kombiSub = null;
        this.serviceItems = null;
        this.askedT = null;             // when the car was first asked for its service list

        this.reader = null;
        this.readerInit = null;
        this.scanning = false;
        this.scanReplies = 0;
        this.scanError = null;
        this.gate = null;               // scanError is only why it could not start: gone once that is
        this.lastScan = null;
        this.demoScan = null;
        this.shows = 0;                 // counts forget(): a read begun before the last one shows nothing
        this.ver = 0;
    }

    _emptyHistory() { return { v: 1, units: {}, faults: {}, lastAt: null }; }

    _loadHistory() {
        const empty = this._emptyHistory();
        if (!this.histFile || !fs.existsSync(this.histFile)) return empty;
        const raw = readSafeJson(this.histFile, MAX_HIST_BYTES * 2);
        if (!raw || typeof raw !== 'object' || raw.v !== 1) {
            try { fs.renameSync(this.histFile, this.histFile + '.bad'); } catch (e) {}
            if (this.log && this.log.warn) this.log.warn('health_history.json damaged, put aside');
            return empty;
        }
        const units = {}, faults = {};
        if (raw.units && typeof raw.units === 'object') {
            Object.keys(raw.units).slice(0, 256).forEach((k) => {
                const a = Number(k);
                if (isUnit(a) && isNum(raw.units[k])) units[a] = raw.units[k];
            });
        }
        if (raw.faults && typeof raw.faults === 'object') {
            Object.keys(raw.faults).slice(0, 1500).forEach((k) => {
                const m = /^([0-9A-F]{2}):([0-9A-F]{6})$/.exec(k);
                const f = raw.faults[k];
                if (!m || !f || typeof f !== 'object' || !isNum(f.firstAt)) return;
                const addr = parseInt(m[1], 16);
                if (!isUnit(addr)) return;
                faults[k] = {
                    addr,
                    code: m[2],
                    statusByte: isNum(f.statusByte) ? f.statusByte : 0x08,
                    present: f.present !== false,
                    notRead: !!f.notRead,
                    firstAt: f.firstAt,
                    firstOdoMi: isNum(f.firstOdoMi) ? f.firstOdoMi : null,
                    lastAt: isNum(f.lastAt) ? f.lastAt : f.firstAt,
                    lastOdoMi: isNum(f.lastOdoMi) ? f.lastOdoMi : null,
                    goneAt: isNum(f.goneAt) ? f.goneAt : null,
                    goneOdoMi: isNum(f.goneOdoMi) ? f.goneOdoMi : null,
                };
            });
        }
        return { v: 1, units, faults, lastAt: isNum(raw.lastAt) ? raw.lastAt : null };
    }

    _saveHistory() {
        if (!this.histFile || this.getDemo()) return;
        try { writeSafe(this.histFile, JSON.stringify(this.hist)); }
        catch (e) { if (this.log && this.log.warn) this.log.warn('health history save: ' + (e && e.message || e)); }
    }

    _bump() { this.ver++; this.onChange(); }

    setActive(on) {
        const want = !!on;
        if (want === this.pageOpen) return;
        this.pageOpen = want;
        this.scanError = null; this.gate = null;
        this._service();
        this._bump();
    }

    /** M Power left or the drive over: no code is shown until it is read again. (The history stays, for first and last seen.) */
    forget() {
        this.shows++;
        this.lastScan = null; this.demoScan = null;
        this.scanError = null; this.gate = null;
        this._bump();
    }

    onDemoChanged() {
        this._service();
        this.scanError = null; this.gate = null;
        this._bump();
    }

    /** The service list is asked for once a minute while its page is open. (The watch itself stays: letting go of one can end others.) */
    _service() {
        const on = this.pageOpen && !this.getDemo(), poll = () => { if (this.kombi && this.kombi.poll) this.kombi.poll(this.asking ? { cbsDataServiceList: 60000 } : {}); };
        this.asking = on;
        if (this.kombiSub || !on || !this.signals || !this.signals.watch) { poll(); return; }
        this.askedT = steady();
        this.kombiSub = Promise.resolve().then(() => this.signals.watch(KOMBI2, '1', {
            cbsDataServiceList: (v) => {
                this.serviceItems = parseServiceList(v);
                if (this.pageOpen) this._bump();
            },
        }, this.log)).then((sub) => { this.kombi = sub; poll(); }, (e) => { if (this.log && this.log.warn) this.log.warn('KombiInterface_2: ' + (e && e.message || e)); });
    }
    /** Nothing came for a while: the car does not send its list */
    serviceSilent() { return !this.serviceItems && this.askedT !== null && steady() - this.askedT > SERVICE_WAIT_MS; }

    serviceList() {
        return this.getDemo() ? DEMO_SERVICE : this.serviceItems;
    }

    /** What went wrong, while it still holds */
    error() { return this.gate && this.gate !== this.cannotReadReason() ? null : this.scanError; }

    cannotReadReason() {
        if (this.scanning) return 'Reading control units...';
        if (!this.pageOpen) return 'Page closed';
        if (this.getDemo()) return null;
        if (this.isCarOff()) return 'Car is switched off';
        return null;
    }

    async _ensureReader() {
        if (!this.reader) this.reader = new FaultReader(this.signals, this.log);
        if (!this.readerInit) this.readerInit = this.reader.init();
        await this.readerInit;
        const rd = this.reader;
        if (!rd.ready) { this.reader = null; this.readerInit = null; }       // (tried again at the next tap)
        return rd;
    }

    async readCodes() {
        const block = this.cannotReadReason();
        if (block) {
            if (!this.scanning) { this.scanError = block; this.gate = block; this._bump(); }
            return false;
        }
        this.gate = null;
        const shows = this.shows;
        if (this.getDemo()) {
            this.scanning = true;
            this.scanError = null;
            this.scanReplies = 0;
            this._bump();
            await new Promise((r) => setTimeout(r, 120));
            if (shows === this.shows) this.demoScan = demoScanData(Date.now(), this.getOdoMi());
            this.scanning = false;
            this._bump();
            return shows === this.shows;
        }

        this.scanning = true;
        this.scanError = null;
        this.scanReplies = 0;
        this._bump();
        const gone = () => !this.pageOpen || this.getDemo() || shows !== this.shows;

        try {
            await this.pauseEngine(true);
            const rd = await this._ensureReader();
            if (!rd.ready) { this.scanError = 'Diagnostic link not available'; return false; }
            if (rd.parked || this.isCarOff()) { this.scanError = 'Car is switched off'; return false; }

            const first = await rd.readAll({
                onReply: (ecu, count) => { this.scanReplies = count; this._bump(); },
                stop: gone,
            });
            if (gone()) return false;
            if (first.parked || this.isCarOff()) { this.scanError = 'Car switched off during read'; return false; }

            const replies = first.map;
            const expected = new Set(VITAL_ECUS);
            Object.keys(this.hist.units).forEach((a) => expected.add(Number(a)));
            Object.keys(this.hist.faults).forEach((k) => {
                const f = this.hist.faults[k];
                if (f && f.present) expected.add(f.addr);
            });

            for (const addr of expected) {
                if (gone()) return false;
                if (this.isCarOff()) { this.scanError = 'Car switched off during read'; return false; }
                // (not even the engine, the airbags, the brakes or the steering: the ignition is off, the others need not be asked)
                if (!replies.size && VITAL_ECUS.indexOf(addr) < 0) break;
                if (!replies.get(addr)) {
                    const one = await rd.readOne(addr, 2200);
                    if (one.parked) { this.scanError = 'Car switched off during read'; return false; }
                    if (one.reply) {
                        replies.set(addr, one.reply);
                        this.scanReplies = replies.size;
                        this._bump();
                    }
                }
            }

            if (gone()) return false;
            const nowAt = Date.now();
            const odoMi = this.getOdoMi();
            const answeredUnits = new Set();
            const refusedOrSilent = new Set();

            replies.forEach((rep, addr) => {
                if (rep && rep.ok) {
                    answeredUnits.add(addr);
                    this.hist.units[addr] = nowAt;
                } else {
                    refusedOrSilent.add(addr);
                }
            });
            expected.forEach((addr) => { if (!answeredUnits.has(addr)) refusedOrSilent.add(addr); });

            if (answeredUnits.size === 0) {
                this.scanError = 'No units answered — check ignition is on';
                return false;
            }

            const seenThisScan = new Set();
            answeredUnits.forEach((addr) => {
                const rep = replies.get(addr);
                (rep.dtcs || []).forEach((d) => {
                    if (!(d.status & 0x0C) && !(d.status & 0x81)) return;
                    const code = String(d.code).toUpperCase().padStart(6, '0');
                    const key = hex(addr) + ':' + code;
                    seenThisScan.add(key);
                    const prev = this.hist.faults[key];
                    if (prev) {
                        prev.statusByte = d.status;
                        prev.present = true;
                        prev.notRead = false;
                        prev.lastAt = nowAt;
                        if (isNum(odoMi)) prev.lastOdoMi = Math.round(odoMi);
                        prev.goneAt = null;
                        prev.goneOdoMi = null;
                    } else {
                        this.hist.faults[key] = {
                            addr, code,
                            statusByte: d.status,
                            present: true,
                            notRead: false,
                            firstAt: nowAt,
                            firstOdoMi: isNum(odoMi) ? Math.round(odoMi) : null,
                            lastAt: nowAt,
                            lastOdoMi: isNum(odoMi) ? Math.round(odoMi) : null,
                            goneAt: null,
                            goneOdoMi: null,
                        };
                    }
                });
            });

            Object.keys(this.hist.faults).forEach((key) => {
                const f = this.hist.faults[key];
                if (answeredUnits.has(f.addr)) {
                    f.notRead = false;
                    if (f.present && !seenThisScan.has(key)) {
                        f.present = false;
                        f.goneAt = nowAt;
                        f.goneOdoMi = isNum(odoMi) ? Math.round(odoMi) : null;
                    }
                } else if (f.present) {
                    f.notRead = true;
                }
            });

            this.hist.lastAt = nowAt;
            this._saveHistory();
            this.lastScan = this._buildScanView(nowAt, answeredUnits, refusedOrSilent);
            return true;
        } catch (e) {
            this.scanError = 'Read failed: ' + (e && e.message || e);
            if (this.log && this.log.warn) this.log.warn('health readCodes: ' + (e && e.stack || e));
            return false;
        } finally {
            this.scanning = false;
            this.pauseEngine(false);
            this._bump();
        }
    }

    /** Every fault known, the pressing ones first */
    _rows() {
        return Object.keys(this.hist.faults).map((key) => {
            const f = this.hist.faults[key], missed = f.present && !!f.notRead;    // (its control unit did not answer)
            return row(key, f, f.present ? faultState(f.statusByte).label + (missed ? ' · not read' : '') : 'Gone', missed, false);
        }).sort(byRank);
    }

    _buildScanView(at, answeredUnits, refusedOrSilent) {
        const missingVital = VITAL_ECUS.filter((a) => !answeredUnits.has(a));
        const notReadUnits = Array.from(refusedOrSilent).sort((a, b) => a - b);
        const complete = missingVital.length === 0 && notReadUnits.length === 0;

        const rows = this._rows();
        const presentRows = rows.filter((r) => r.present);
        const nAct = presentRows.filter((r) => r.state === 'active').length;
        const nPend = presentRows.filter((r) => r.state === 'pending').length;
        const nStor = presentRows.filter((r) => r.state === 'stored').length;

        const parts = [];
        if (presentRows.length === 0) {
            parts.push(complete ? 'No faults' : '0 faults in units read');
        } else {
            if (nAct) parts.push(nAct + ' active');
            if (nPend) parts.push(nPend + ' pending');
            if (nStor) parts.push(nStor + ' stored');
        }
        parts.push(answeredUnits.size + ' ' + (answeredUnits.size === 1 ? 'unit' : 'units') + ' answered');

        let vitalWarn = '';
        if (missingVital.length) {
            vitalWarn = 'Not read: ' + missingVital.map((a) => VITAL_SHORT[a] + ' (0x' + hex(a) + ')').join(', ');
        } else if (notReadUnits.length) {
            vitalWarn = 'Not read: ' + notReadUnits.slice(0, 4).map((a) => ecuShort(a)).join(', ') + (notReadUnits.length > 4 ? ' +' + (notReadUnits.length - 4) : '');
        }

        return {
            at, demo: false, answered: answeredUnits.size,
            missingVital, notReadUnits, complete,
            summary: parts.join(', '), vitalWarn, faults: rows,
        };
    }

    /** What the last read found, until forget(); null before a read */
    faultView() {
        return this.getDemo() ? this.demoScan : this.lastScan;
    }
}

module.exports = {
    KOMBI2, VITAL_ECUS, describeFault, ecuTitle, ecuShort, faultState,
    parseServiceList, writeSafe, readSafeJson, HealthSession,
};
