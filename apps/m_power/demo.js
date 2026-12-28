'use strict';
/**
 * demo.js - a made-up drive, for the Demo setting, the preview and the tests. Always the same: 40 seconds, over again.
 * What the engine computer would say, and some trips, go with it.
 * A manual: neutral, first to sixth flat out, braking, reverse. An automatic: P, R, N, then all its gears.
 */
const { steady } = require('./kit/steady');
const LOOP = 44000;
const RATIO = { M: [0, 40, 66, 96, 126, 156, 190], A: [0, 34, 53, 76, 102, 127, 152, 172, 194] };     // mph at 7200 rpm

class DemoDrive {
    constructor() { this.restart(); }
    restart(t) { this.t0 = t || steady(); }

    at(t, dials, box) {
        const auto = box === 'A', ratios = RATIO[auto ? 'A' : 'M'], top = ratios.length - 1;
        const s = (((t - this.t0) % LOOP) + LOOP) % LOOP / 1000;
        const hpTop = (dials ? dials.hp : 600) * 0.97, tqTop = (dials ? dials.torque : 600) * 0.8;
        let gear = 'N', rpm = 780, mph = 0, load = 0;
        const idle = 4, pull = 24, brake = 7;
        if (s < idle) {
            gear = auto ? (s < 1.6 ? 'P' : s < 2.8 ? 'R' : 'N') : 'N';
            if (!auto && s > 2) { const b = Math.max(0, Math.sin((s - 2) * 3.1)); rpm = 780 + 2600 * b; load = 0.1 * b; }
        } else if (s < idle + pull) {
            // each gear a little longer than the last, a short lift between two
            const p = (s - idle) / pull, w = [];
            for (let g = 1; g <= top; g++) w.push(0.55 + g * 0.16);
            const sum = w.reduce((a, b) => a + b, 0);
            let a = p * sum, g = 0;
            while (g < top - 1 && a > w[g]) { a -= w[g]; g++; }
            const q = a / w[g], from = g ? 7000 * ratios[g] / ratios[g + 1] : 1100;
            rpm = from + (7000 - from) * Math.min(1, Math.pow(q, 0.8) / 0.94);
            const lift = q > 0.95 && g < top - 1;
            if (lift) rpm = 7000 - (q - 0.95) * 20000;
            load = lift ? 0 : Math.min(1, q * 9) * (g ? 1 : 0.85);
            gear = String(g + 1); mph = rpm / 7200 * ratios[g + 1];
        } else if (s < idle + pull + brake) {
            const p = (s - idle - pull) / brake, v = ratios[top] * 0.97 * Math.pow(1 - p, 1.2);
            let g = top; while (g > 1 && v < ratios[g] * 0.3) g--;
            mph = v; gear = String(g); rpm = Math.max(800, Math.min(6500, v / ratios[g] * 7200));
        } else if (s < idle + pull + brake + 5) {
            const p = (s - idle - pull - brake) / 5;
            gear = p < 0.12 || p > 0.88 ? 'N' : 'R'; mph = gear === 'R' ? 4 * Math.sin(p * Math.PI) : 0; rpm = 900 + 300 * Math.sin(p * Math.PI); load = gear === 'R' ? 0.06 : 0;
        } else gear = auto ? 'P' : 'N';
        const r = rpm / 1000;
        // a flat torque curve that falls off above 5500, and hp from it
        const shape = r < 2.6 ? 0.45 + 0.55 * Math.max(0, r - 1) / 1.6 : r < 5.6 ? 1 : 1 - (r - 5.6) * 0.17;
        const torque = Math.min(tqTop * load * shape, hpTop * 5252 / rpm);
        const boost = load > 0.15 ? Math.min(24, 23.5 * load * Math.min(1, Math.max(0, r - 1.4) / 1.6)) + 0.4 * Math.sin(t / 90) : -9.5 + 2.5 * (rpm > 1200 ? -0.6 : 0.4);
        // the tires let go for a moment in first and second
        const slip = s > idle && s < idle + pull && (gear === '1' || gear === '2') && rpm > 3200 && rpm < 6200 && load > 0.5 ? 0.22 : 0;
        const trip = (t - this.t0) / 1000;
        // braking and pulling, and a bend now and then
        const g = load > 0.15 ? 0.85 * load * shape * (1 - 0.13 * Number(gear)) : s > idle + pull && s < idle + pull + brake ? -0.75 : 0;
        const warm = Math.min(1, trip / 300);
        return {
            speed: mph, oil: 212 + 6 * Math.sin(trip / 30), fuel: Math.max(2, (dials && dials.tank || 14) * 0.68 - trip * 0.0004), range: Math.max(20, 231 - trip * 0.012), odo: 15447 + trip * 0.012,
            torque, rpm, hp: torque * rpm / 5252, boost, gear, gearFrom: 'demo',
            coolant: 201 + 3 * Math.sin(trip / 41), intake: 88 + 14 * load, outside: 72, air: 14.4, load: load > 0 ? 25 + 70 * load : 18, volts: 14.1 + 0.1 * Math.sin(trip / 9),
            gLong: g, gLat: mph > 20 ? 0.35 * Math.sin(trip * 0.9) : 0, avg: 19.4, slip, instant: mph < 2 ? 0 : load > 0.15 ? 60 / (3 + 12 * load) : s < idle + pull ? 24 : 99.9, time: 24 + Math.floor(trip / 60),
            tires: [{ p: 36, t: 95 + 6 * warm }, { p: 36, t: 96 + 6 * warm }, { p: 38, t: 102 + 9 * warm }, { p: 38, t: 103 + 9 * warm }],
        };
    }

    /** What engine.js would read during it (US units); d: at() */
    value(k, d, t) {
        const s = (t - this.t0) / 1000, L = Math.max(0, Math.min(1, (d.load - 18) / 77)), wave = (a, b) => a * Math.sin(s / b), n = Number(k.slice(-1));
        if (/^spark/.test(k)) return 12 + 14 * (1 - L) - (n % 3) * 0.4 + wave(0.6, 2 + n);
        if (/^miss/.test(k)) return 0;
        if (/^rough/.test(k)) return wave(1.6, 1 + n * 0.3);
        const V = {
            rpm: d.rpm, pedal: L * 100, throttle: 12 + L * 86, load: d.load, torque: d.torque, since: Math.floor(s / 60) + 24, hours: 412, lamp: 0, faults: 0,
            coolant: d.coolant, radiator: d.coolant - 34, oil: d.oil, pan: d.oil + 9, intake: d.intake, charge: d.intake + 16 + 26 * L, outside: d.outside, gearbox: 176 + wave(3, 50), fuelT: 91, unit: 122, exhaust: 760 + 540 * L, filter: 720 + 420 * L,
            ambient: d.air, oilP: 24 + d.rpm / 130, oilL: 0.7, lifeH: 71, lifeF: 66, oilM: 3180, oilH: 96, pump: 38 + 30 * L,
            tank: d.fuel, tankL: d.fuel / 2 + 0.2, tankR: d.fuel / 2 - 0.2, rail: 1450 + 3500 * L + wave(30, 1), railTo: 1450 + 3500 * L, low: 72 + wave(2, 3), quality: 97, flow: d.rpm < 1000 ? 0.4 : 0.6 + d.hp * 0.09,
            boost: d.boost, target: Math.max(0, d.boost + 0.6), manifold: d.air + d.boost, mass: 0.6 + d.hp * 0.11, fill: 20 + 165 * L, gate: 70 - 55 * L, gateD: 32 + 40 * L,
            timing: 26 - 14 * L + wave(0.8, 2), retard: L > 0.6 ? -0.8 : 0, adapt: 0, knock: 0,
            inIs: 118 - 22 * L, inTo: 118 - 22 * L, exIs: 106 - 8 * L, exTo: 106 - 8 * L, lift: 1.2 + 8.2 * L, liftTo: 1.2 + 8.2 * L, lambda: 1 - 0.16 * L + wave(0.01, 0.7), lambdaTo: 1 - 0.16 * L, trimS: wave(1.6, 1.3), trimL: 0.8,
            volts: d.volts, amps: 3 + wave(4, 5), batT: 84, soc: 88, soh: 96, alt: 46 + wave(9, 6), plugs: 21400, plugsM: 15447, soot: 1.4,
        };
        return V[k] === undefined ? null : V[k];
    }
    /** Trips like those of trips.js view() */
    trips(t, price) {
        const s = (t - this.t0) / 1000, now = Date.now(), H = 3600000, D = 86400000, $ = (gal) => (price ? gal * price : null);
        const trip = (start, mi, gal, min, idle, top) => ({ start, mi, gal, mpg: mi / gal, cost: $(gal), driveMs: min * 60000, idleMs: idle * 60000, speed: mi / (min / 60), top, dark: 0 });
        const sum = (n, mi, gal) => ({ n, mi, gal, mpg: mi / gal, cost: $(gal), dark: 0 });
        const mi = 14.2 + s * 0.012, gal = 0.73 + s * 0.0006;
        return { price, car: { mi: 15447 + s * 0.012, gal: (15447 + s * 0.012) / 19.4, mpg: 19.4, worked: false }, cur: trip(now - 27 * 60000, mi, gal, 24 + s / 60, 3, 84),
            totals: [sum(3, 31.6 + s * 0.012, 1.62 + s * 0.0006), sum(12, 184.9, 9.4), sum(41, 742.3, 38.1), sum(208, 3911.7, 201.5)],
            last: [trip(now - 5 * H, 11.8, 0.61, 21, 4, 79), trip(now - 9 * H, 5.6, 0.28, 12, 2, 58), trip(now - D - 3 * H, 42.7, 1.94, 51, 5, 92), trip(now - 2 * D, 8.3, 0.49, 19, 6, 61), trip(now - 3 * D - 2 * H, 27.4, 1.35, 38, 4, 88)] };
    }
}

module.exports = { DemoDrive, LOOP };
