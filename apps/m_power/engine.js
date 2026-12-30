'use strict';
/**
 * engine.js - more of what the engine computer can be asked, for the Fuel & Air and Details pages: which request, where the
 * number stands in the answer, its scale, and what is a possible reading. Only read (services 01 and 22). boost.js asks for them, one at a time.
 *
 * A car whose engine computer does not have one refuses it, and the page shows "--". Everything here is in US units.
 */
const F = (c) => c * 1.8 + 32, PSI = 14.50377, NM = 0.737562, KM = 0.621371, GAL = 0.264172;
const SIZE = { u8: 1, s8: 1, u16: 2, s16: 2, u32: 4 };

/** A way to ask: did('4300', 's16', 0.1, -273.14, { at: byte it starts at, bad: the raw number that says "none", valid: the byte that is 1 when the rest counts }) */
const did = (id, t, k, o, x) => Object.assign({ sid: 0x22, data: [parseInt(id.slice(0, 2), 16), parseInt(id.slice(2), 16)], t, k: k === undefined ? 1 : k, o: o || 0, at: 0 }, x);
const pid = (id, t, k, o, x) => Object.assign({ sid: 0x01, data: [id], t, k: k === undefined ? 1 : k, o: o || 0, at: 0 }, x);

/** The number in the bytes after the identifier, or null. */
function decode(way, d) {
    const n = SIZE[way.t];
    if (!d || d.length < way.at + n) return null;
    if (way.valid !== undefined && d[way.valid] !== 1) return null;
    let r = 0;
    for (let i = 0; i < n; i++) r = r * 256 + d[way.at + i];
    if (way.bad === r || (way.has && !(d[0] & way.has))) return null;
    if (way.t[0] === 's' && r >= Math.pow(2, 8 * n - 1)) r -= Math.pow(2, 8 * n);
    if (way.pick) return way.pick(r);
    return r * way.k + way.o;
}

/** v(name, unit, decimals, ways, [least, most] in that unit, conversion from the ways' unit, more) */
const v = (name, u, d, ways, lim, conv, x) => Object.assign({ name, u, d, ways, lim, conv: conv || ((n) => n) }, x);
const DEG = '\u00b0F', HOT = [-60, 2200], psi = (bar) => bar * PSI, hPa = (n) => n / 1000 * PSI, kmh = (n) => n * KM;

const VALUES = {
    rpm: v('Engine speed', 'rpm', 0, [did('4807', 's16', 0.5), pid(0x0C, 'u16', 0.25)], [0, 9500], null, { round: 10 }),
    pedal: v('Gas pedal', '%', 0, [did('5814', 's16', 0.01220703), did('480B', 's16', 0.01220703), pid(0x49, 'u8', 100 / 255)], [-5, 110]),
    throttle: v('Throttle', '%', 0, [did('4600', 's16', 0.0078125), did('5858', 's16', 0.0078125), pid(0x11, 'u8', 100 / 255)], [-5, 110]),
    load: v('Engine load', '%', 0, [pid(0x04, 'u8', 100 / 255)], [0, 100]),
    torque: v('Torque', 'lb-ft', 0, [did('5891', 's16', 0.5), did('5717', 's16', 0.1)], [-500, 1300], (n) => n * NM),
    since: v('Time since start', 'min', 0, [pid(0x1F, 'u16', 1 / 60)], [0, 1100]),
    hours: v('Engine hours', 'h', 0, [did('583D', 'u16', 0.1, 0, { bad: 65535 })], [0, 6600]),
    lamp: v('Check engine light', '', 0, [pid(0x01, 'u8', 1, 0, { pick: (r) => r >> 7 })], [0, 1], null, { words: ['Off', 'On'] }),
    faults: v('Stored faults', '', 0, [pid(0x01, 'u8', 1, 0, { pick: (r) => r & 127 })], [0, 127]),

    coolant: v('Coolant', DEG, 0, [did('4300', 's16', 0.1, -273.14), did('5805', 's16', 0.1, -273.14), pid(0x05, 'u8', 1, -40)], [-55, 320], F),
    radiator: v('Radiator outlet', DEG, 0, [did('5890', 'u8', 0.75, -48)], [-50, 320], F),
    oil: v('Engine oil', DEG, 0, [did('4402', 'u16', 0.75, -48), did('5822', 'u8', 1, -60), pid(0x5C, 'u8', 1, -40)], [-50, 400], F),
    pan: v('Oil pan', DEG, 0, [did('4425', 's16', 0.1), did('4408', 's16', 0.1, -273.14)], [-50, 400], F),
    intake: v('Intake air', DEG, 0, [did('580F', 'u8', 0.75, -48), pid(0x0F, 'u8', 1, -40)], [-50, 300], F),
    charge: v('Charge air', DEG, 0, [did('59D4', 'u16', 0.0234375, -273.15)], [-50, 450], F),
    outside: v('Outside', DEG, 0, [did('5817', 's16', 0.1, -273.14), did('5512', 'u8', 0.5, -40), pid(0x46, 'u8', 1, -40)], [-60, 150], F),
    fuelT: v('Fuel', DEG, 0, [did('4AD5', 'u8', 0.75, -48)], [-50, 250], F),
    unit: v('Engine computer', DEG, 0, [did('5821', 'u8', 0.75, -48)], [-50, 280], F),
    exhaust: v('Exhaust after cat', DEG, 0, [did('5896', 's16', 0.1, -273.14), did('582F', 's16', 0.1, -273.14)], HOT, F),

    ambient: v('Outside air pressure', 'psi', 1, [did('4201', 'u16', 0.0390625), pid(0x33, 'u8', 10)], [7, 17], hPa),
    oilP: v('Oil pressure', 'psi oil', 0, [did('4436', 'u16'), did('586F', 's16')], [5, 200], hPa, { minus: 'ambient' }),
    // (from 253 on it is taken for no amount: an M3 said 253 once and 255 since, and 2.7 quarts above the minimum is more than there can be)
    oilL: v('Oil above minimum', 'qt', 1, [did('5811', 'u8', 0.01, 0, { bad: 255 }), did('442F', 'u8', 0.01, 0, { bad: 255 })], [0, 2.67], (n) => n * 1.056688),
    // 411A as BMW's description of the DME8 has it (DME8FF_R, OELZUSTAND; the MIT-licensed idrive7-apps reads it the same way):
    // two shares of oil life in 1/512 of a percent, then the time on this oil in seconds
    lifeH: v('Oil life by hours', '%', 0, [did('411A', 'u16', 1 / 512)], [0, 101]),
    lifeF: v('Oil life by fuel', '%', 0, [did('411A', 'u16', 1 / 512, 0, { at: 2 })], [0, 101]),
    oilH: v('Hours on this oil', 'h', 0, [did('411A', 'u32', 1 / 3600, 0, { at: 4 })], [0, 5000]),
    oilM: v('Distance on this oil', 'mi', 0, [did('4404', 'u16', 10, 0, { bad: 65535 })], [0, 50000], kmh),
    pump: v('Oil pump', '%', 0, [did('4AAA', 's16', 0.01220703)], [0, 101]),

    tank: v('Tank', 'gal', 1, [did('583B', 'u8', 1, 0, { bad: 255 })], [0, 40], (n) => n * GAL),
    tankL: v('Tank, left side', 'gal', 1, [did('5949', 'u8', 0.5, 0, { bad: 255 })], [0, 30], (n) => n * GAL),
    tankR: v('Tank, right side', 'gal', 1, [did('594A', 'u8', 0.5, 0, { bad: 255 })], [0, 30], (n) => n * GAL),
    rail: v('High pressure fuel', 'psi fuel', 0, [did('58EF', 'u16', 0.005), did('5658', 'u16', 0.02), pid(0x23, 'u16', 0.1)], [0, 7300], psi, { round: 10 }),
    railTo: v('High pressure target', 'psi fuel', 0, [did('5837', 'u16', 0.005), did('56C1', 'u16', 0.02)], [0, 7300], psi, { round: 10 }),
    low: v('Low pressure fuel', 'psi oil', 0, [did('58F3', 'u16', 0.001), did('5463', 's16', 0.001)], [0, 220], psi),
    quality: v('Fuel quality', 'RON', 0, [did('5776', 'u8', -7 * 0.00390625, 98)], [90, 98.1]),

    target: v('Boost target', 'psi', 1, [did('4AB0', 'u16', 0.0390625), pid(0x70, 'u16', 0.3125, 0, { at: 1, has: 1 })], [3, 80], hPa),
    manifold: v('Manifold, absolute', 'psi', 1, [did('4A2D', 'u16', 0.078125), pid(0x0B, 'u8', 10, 0, { bad: 255 })], [0, 80], hPa),
    mass: v('Air flow', 'lb/min', 1, [did('5511', 's16', 0.1, 0, { bad: 0 }), did('4ABC', 'u16', 0.1, 0, { bad: 0 }), did('56BA', 'u16', 0.03125, 0, { bad: 0 }), pid(0x10, 'u16', 0.036, 0, { bad: 0 })], [0, 160], (n) => n * 0.0367437),
    fill: v('Air charge', '%', 0, [did('5813', 'u8', 0.75), pid(0x43, 'u16', 100 / 255)], [0, 400]),
    gate: v('Wastegate open', '%', 0, [did('5927', 'u8', 0.390625)], [0, 100]),
    gateD: v('Wastegate drive', '%', 0, [did('4AAB', 'u16', 0.001525878906)], [0, 100.1]),

    timing: v('Ignition timing', '\u00b0', 1, [did('59FA', 's8', 0.75), pid(0x0E, 'u8', 0.5, -64)], [-64, 80]),
    retard: v('Knock pull-back', '\u00b0', 1, [did('554C', 's8', 0.375)], [-48, 48]),
    adapt: v('Knock learned', '\u00b0', 1, [did('554A', 's16', 0.1)], [-60, 60]),
    knock: v('Knock right now', '', 0, [did('4A36', 'u8')], [0, 1], null, { words: ['No', 'Yes'] }),

    inIs: v('Intake cam', '\u00b0', 1, [did('452E', 's16', 0.1)], [-250, 250]),
    inTo: v('Intake cam target', '\u00b0', 1, [did('452B', 's16', 0.1)], [-250, 250]),
    exIs: v('Exhaust cam', '\u00b0', 1, [did('452C', 's16', 0.1)], [-250, 250]),
    exTo: v('Exhaust cam target', '\u00b0', 1, [did('452A', 's16', 0.1)], [-250, 250]),
    lift: v('Intake valve lift', 'mm', 2, [did('4602', 'u16', 0.001)], [0, 15]),
    liftTo: v('Valve lift target', 'mm', 2, [did('4603', 'u16', 0.001)], [0, 15]),
    lambda: v('Mixture', 'lambda', 2, [did('5889', 'u16', 0.000244140625, 0, { bad: 65535 }), did('5640', 'u16', 0.00024414, 0, { bad: 65535 }), pid(0x34, 'u16', 2 / 65536, 0, { bad: 65535 })], [0.4, 15.9]),
    lambdaTo: v('Mixture target', 'lambda', 2, [did('5816', 'u16', 0.000244140625, 0, { bad: 65535 }), pid(0x44, 'u16', 2 / 65536, 0, { bad: 65535 })], [0.4, 15.9]),
    trimS: v('Fuel trim, short', '%', 1, [pid(0x06, 'u8', 100 / 128, -100)], [-100, 100]),
    trimL: v('Fuel trim, long', '%', 1, [pid(0x07, 'u8', 100 / 128, -100)], [-100, 100]),

    volts: v('Battery', 'V', 1, [did('5853', 'u16', 0.001), pid(0x42, 'u16', 0.001)], [4, 20]),
    // (40C6 is the battery sensor itself: volts, amps, degrees, valid. An M3 answers it; plus is what the battery gives, minus is charging.
    // The other ways of these three: the same quantity under another identifier in BMW's description of the DME8, for an
    // M3 that refuses the first ones. bad 0: nothing filled in, which would read -200 A)
    amps: v('Battery current', 'A', 0, [did('40C6', 's16', 0.05, 0, { at: 2, valid: 5 }), did('5852', 'u16', 0.02, -200), did('597F', 'u16', 0.08, -200, { bad: 0 }), did('4606', 'u16', 0.08, -200, { bad: 0 })], [-200, 400]),
    batT: v('Battery temperature', DEG, 0, [did('40C6', 's8', 1, 0, { at: 4, valid: 5 }), did('5854', 'u8', 0.75, -48), did('589F', 'u8', 0.75, -48)], [-50, 220], F),
    soc: v('Battery charge', '%', 0, [did('56F0', 's8', 1, 0, { bad: 0 })], [0, 100]),
    soh: v('Battery health', '%', 0, [did('59AA', 's8', 1, 0, { bad: 0 })], [0, 100]),
    alt: v('Alternator', 'A', 0, [did('4604', 's16', 0.125), did('598A', 's16', 0.125, 0, { bad: 65535 })], [-50, 400]),
    plugs: v('Spark plugs, left', 'mi', 0, [did('4163', 's16', 100, 0, { at: 4, bad: 0 }), did('5489', 's16', 100, 0, { bad: 0 })], [0, 100000], kmh),
    plugsM: v('Spark plugs, used', 'mi', 0, [did('4163', 'u32', 1, 0, { at: 6 })], [0, 200000], kmh),
};
// each cylinder's own. (own: an engine with two engine computers, a V8, has only its first four in this one)
const CYL = (key, name, u, d, ids, t, k, lim, own) => ids.map((id, i) => { VALUES[key + (i + 1)] = v(name + ' ' + (i + 1), u, d, [did(id, t, k)], lim, null, own && i > 3 ? { six: true } : null); return key + (i + 1); });
const SPARK = CYL('spark', 'Timing, cylinder', '\u00b0', 1, ['4A49', '4A4A', '4A4C', '4A4D', '4A4E', '4A4F'], 's16', 0.1, [-64, 80], true);
const MISS = CYL('miss', 'Misfires, cylinder', '', 0, ['4B23', '4B24', '4B25', '4B30', '4B31', '4B32'], 'u16', 1, [0, 65534]);
const ROUGH = CYL('rough', 'Roughness, cylinder', '', 1, ['4A30', '4A31', '4A32', '4A33', '4A34', '4A35'], 's16', 0.0625, [-2048, 2048]);

// 'boost' is the pressure boost.js works out, 'flow' the fuel use it asks for: both have ways of their own
// (gearbox: only from an automatic's own computer, warmup.js. The engine computer's 22 4650 went along with the coolant on a manual.)
const OWN = { gearbox: { name: 'Transmission', u: DEG, d: 0 }, boost: { name: 'Boost', u: 'psi', d: 1 }, flow: { name: 'Fuel use now', u: 'gal/h', d: 1 } };

/** The Details page: its groups, and one table for what each cylinder has of its own. No value stands there twice. */
const GROUPS = [
    { key: 'engine', name: 'Engine', list: ['rpm', 'pedal', 'throttle', 'load', 'torque', 'since', 'hours', 'lamp', 'faults'] },
    { key: 'service', name: 'Service', list: ['volts', 'amps', 'batT', 'soc', 'soh', 'alt', 'plugs', 'plugsM'] },
    { key: 'temps', name: 'Temperatures', list: ['oil', 'pan', 'coolant', 'radiator', 'intake', 'charge', 'outside', 'gearbox', 'fuelT', 'unit', 'exhaust'] },
    { key: 'oil', name: 'Oil', list: ['oilP', 'oilL', 'lifeH', 'lifeF', 'oilM', 'oilH', 'pump'] },
    { key: 'valves', name: 'Valves', list: ['inIs', 'inTo', 'exIs', 'exTo', 'lift', 'liftTo'] },
    { key: 'fuel', name: 'Fuel', list: ['tank', 'tankL', 'tankR', 'rail', 'railTo', 'low', 'flow', 'quality', 'lambda', 'lambdaTo', 'trimS', 'trimL'] },
    { key: 'boost', name: 'Boost', list: ['boost', 'target', 'manifold', 'ambient', 'mass', 'fill', 'gate', 'gateD'] },
    { key: 'spark', name: 'Ignition', list: ['timing', 'retard', 'adapt', 'knock'] },
];
const CYLINDERS = [['Timing', SPARK], ['Misfires', MISS], ['Roughness', ROUGH]];
/** The Fuel & Air page's eight, in their order; span: the least its line's scale spans (in the value's unit). */
const TILES = [['boost', 8], ['target', 8], ['intake', 20], ['charge', 20], ['rail', 600], ['low', 15], ['timing', 10], ['exhaust', 100]];

/**
 * What the Check page shows as the car answers it: the values that have stayed "--" or looked wrong in a car, each asked for by
 * one identifier alone (its first way, or the one named); the bytes are shown next to what they read as.
 */
const idOf = (way) => way.data.map((b) => ('0' + b.toString(16).toUpperCase()).slice(-2)).join('');
const RAW_LIST = ['amps', 'batT', 'alt:598A', 'soc', 'oilM', 'oilL', 'lifeH', 'lifeF', 'oilH', 'gate', 'gateD', 'tankL', 'tankR', 'timing', 'spark1']
    .map((s) => { const [k, id] = s.split(':'), way = VALUES[k].ways.find((w) => !id || idOf(w) === id); return { k, way, id: idOf(way) }; })
    // and three read only to see what comes back (see DECISIONS.md)
    .concat([['404F', 'Oil service history'], ['5451', 'Oil change odometer'], ['562D', 'Alternator, second']].map(([id, name]) => ({ k: null, id, name })));

// How often each is asked for where there is time (ms): what moves with the pedal, and what hardly changes
// (a value and its target, or what it is read against, are asked for equally often: side by side they have to be of the same moment)
const FAST = ['rpm', 'pedal', 'throttle', 'load', 'torque', 'oilP', 'rail', 'low', 'target', 'manifold', 'mass', 'fill', 'gate', 'timing', 'retard', 'knock', 'lambda', 'lambdaTo', 'inIs', 'inTo', 'exIs', 'exTo', 'lift', 'liftTo', 'railTo', 'gateD', 'intake', 'charge', 'exhaust'];
Object.keys(VALUES).forEach((k) => { VALUES[k].every = FAST.indexOf(k) >= 0 ? 2000 : 15000; });
// (Warm Up shows this one beside Fuel & Air's lines: often enough to stay when a car takes one at a time and an answer is lost)
VALUES.pan.every = 6000;
const EVERYTHING = [].concat.apply([], GROUPS.map((g) => g.list).concat(CYLINDERS.map((c) => c[1])));

const about = (k) => VALUES[k] || OWN[k];
/** The keys to ask for so that these can be shown (what is taken off another comes with it). */
function wanted(list) {
    const out = [];
    list.forEach((k) => { const x = VALUES[k]; if (!x) return; if (out.indexOf(k) < 0) out.push(k); if (x.minus && out.indexOf(x.minus) < 0) out.push(x.minus); });
    // (those that move come first when the page opens)
    return out.filter((k) => VALUES[k].every < 5000).concat(out.filter((k) => VALUES[k].every >= 5000));
}
/** What an answer says for a value: in its unit, or null when it is none or not possible. */
function read(k, way, bytes) {
    const x = VALUES[k], r = decode(way, bytes);
    if (r === null) return null;
    const n = x.conv(r);
    return n >= x.lim[0] && n <= x.lim[1] ? n : null;
}

module.exports = { VALUES, RAW_LIST, GROUPS, CYLINDERS, EVERYTHING, TILES, about, wanted, read, decode };
