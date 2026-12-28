'use strict';
/**
 * gear.js - the car's own gear, never a guess.
 *
 * On an automatic: VehicleInformation.statusGearboxDrive, then DataPowerTrain2. On a manual, in this order: reverse from
 * DataPowerTrain2 (it says R while reverse is in, and nothing otherwise), then whichever told a new gear last of
 * DisplayDataServer2 (gear, sent many times a second: the only one a 2024 G80 M3 sends, 2 reverse, 3 neutral and
 * 100 to 105 as 1st to 6th), the cluster's display data (currentGear) and the cluster's gear (Powertrain.dataDisplayGearboxSecure),
 * and last the engine computer's own gear (boost.js, asked for only while none of the others tells one). A number not
 * in the kit's tables shows as "--", with the raw number on the check page.
 */
const Car = require('./kit/car');

const letter = (g, stage, top) => {
    if (g === -1 || stage === 'R') return 'R';
    if (g >= 1 && g <= top) return String(g);
    if (stage === 'P' || stage === 'N') return stage;
    return null;
};
const STAGE = { P: 'P', R: 'R', N: 'N', D: 'D', 1: 'P', 2: 'R', 3: 'N', 4: 'D' };

/** What each source's value means: { text ('P', 'R', 'N', '1' ...) or null, auto (only an automatic says this) } */
const READ = {
    box: (v) => {
        const g = v ? Car.gearOf(v.statusActualGearDrive) : undefined, s = v ? STAGE[v.statusActualStageDrive] : undefined;
        return { text: letter(g, s, 10), auto: s === 'P' || s === 'D' };
    },
    select: (v) => {
        const x = v ? Car.selectionOf(v.statusGearSelectionDrive) : undefined;
        return { text: x ? letter(x.gear, x.stage, 9) : null, auto: !!x && (x.stage === 'P' || x.stage === 'D') };
    },
    data: (v) => { const x = v ? Car.dataGearOf(v.currentGear) : undefined; return { text: x ? letter(x.gear, x.stage, 9) : null, auto: false }; },
    cluster: (v) => { const x = v ? Car.displayGearOf(v) : undefined; return { text: x ? letter(x.gear, x.stage, 9) : null, auto: !!x && (x.stage === 'P' || x.stage === 'D') }; },
    // on an automatic 20 was 1st and each gear one more: shown on the check page, used nowhere
    engine: (v) => ({ text: v && v.gear >= 1 && v.gear <= 8 ? String(v.gear) : null, auto: false }),
    data2: (v) => { const x = v ? (Number(v.gear) === 2 ? { gear: -1 } : Car.dataGearOf(v.gear)) : undefined; return { text: x ? letter(x.gear, x.stage, 9) : null, auto: false }; },   // data's numbers, and 2 for reverse
};
/** The raw value of a source, for the check page. */
const RAW = {
    box: (v) => [v.statusActualGearDrive, v.statusActualStageDrive].map(String).join(' / '),
    select: (v) => String(v.statusGearSelectionDrive),
    data: (v) => String(v.currentGear),
    cluster: (v) => [v.dummy1 !== undefined ? v.dummy1 : v.displayGear, v.dummy4 !== undefined ? v.dummy4 : v.displayPositionGearbox].map(String).join(' / '),
    engine: (v) => [v.gear, v.inner].map((x) => (x === null || x === undefined ? '--' : String(x))).join(' / '),
    data2: (v) => String(v.gear),
};
const SOURCES = ['box', 'select', 'data', 'cluster', 'data2'];             // (the car's signals; 'engine' is asked for)
// the signals that tell a manual's forward gear, and how long after a new one another may not contradict it: it may
// only be late, still on the gear or the neutral before
const FORWARD = ['data2', 'data', 'cluster'], SETTLE_MS = 600;
const NAMES = { box: 'Gearbox', select: 'Gear selection', data: 'Display data', cluster: 'Cluster gear', engine: 'Engine computer', data2: 'Display data 2' };

class Gear {
    constructor() {
        this.known = {}; this.autoSeen = false; this.manualSeen = false;
        this.told = {}; this.lead = null; this.leadT = -1e9;         // what each of FORWARD told last, and which was first with a new gear
    }

    /** A source's value came, at t (ms, steady). */
    note(src, v, t) {
        const x = READ[src](v);
        if (FORWARD.indexOf(src) >= 0) this._order(src, x.text, t);
        if (x.text !== null) this.known[src] = true;
        if (x.auto) this.autoSeen = true;
        if ((src === 'data' || src === 'data2') && /^[1-7]$/.test(x.text || '')) this.manualSeen = true;
    }
    /** Only a change in what a signal says can make it the one shown: not its first word, nor one it goes on repeating. */
    _order(src, text, t) {
        const was = this.told[src];
        if (text === was) return;
        this.told[src] = text;                                  // (null: it says it knows none)
        if (text === null) return;
        const lead = this.lead, shown = lead ? this.told[lead] : null;
        if (lead && lead !== src && shown !== null) {
            // its first word, the same as the one shown, or too soon after that one: it may only be late
            if (was === undefined || shown === text || t - this.leadT < SETTLE_MS) return;
        }
        this.lead = src; this.leadT = t;
    }

    /** The gearbox the signals show, where the model code does not say: 'A', 'M' or ''. */
    seen() { return this.autoSeen ? 'A' : this.manualSeen ? 'M' : ''; }

    /**
     * get(src): that source's value while it is current, else null. box: 'M', 'A' or '' (not known yet).
     * -> { text: 'N' ... or null, from: the source used or null }
     */
    now(get, box) {
        const use = (src) => { const v = get(src); return v === null || v === undefined ? null : READ[src](v); };
        const pick = (src, x) => ({ text: x.text, from: src });
        if (box === 'A') {
            const b = use('box'); if (b && (b.text !== null || this.known.box)) return pick('box', b);
            const s = use('select'); if (s && s.text !== null) return pick('select', s);
            return { text: null, from: null };
        }
        const s = use('select'), d = use('data'), c = use('cluster'), d2 = use('data2');
        if (box === '' && !d && !c && !(d2 && d2.text !== null)) {
            const b = use('box'); if (b && b.text !== null) return pick('box', b);
        }
        // the newest word of those that tell a gear now; one that says something unknown does not hide another's
        const read = { data2: d2, data: d, cluster: c }, says = FORWARD.filter((k) => read[k] && read[k].text !== null);
        const from = says.indexOf(this.lead) >= 0 ? this.lead : says[0], best = from ? read[from] : null;
        // reverse: nothing else tells it on a manual (display data in a forward gear is the newer word then)
        if (s && s.text === 'R' && ![d2, d].some((x) => x && /^[1-9]$/.test(x.text || ''))) return pick('select', s);
        if (best) return pick(from, best);
        const e = use('engine');
        if (e && e.text !== null) return pick('engine', e);
        // (a source that has told a gear before and says something unknown now is still the one named: "--")
        const was = FORWARD.find((k) => read[k] && this.known[k]);
        return was ? pick(was, read[was]) : { text: null, from: null };
    }
}

module.exports = { Gear, READ, RAW, SOURCES, NAMES };
