'use strict';
/**
 * logic.js - when to ask the car for SPORT. No car, no timers: events come in, tick() runs the clock, send() goes out.
 * Times are monotonic milliseconds (o.now); o.wall is only for what the Check page shows.
 */
const READY = 10, PARKED = [1, 2, 3, 5];
const M_WINDOW = 3000;              // ROAD this close to an M1 / M2 change is the car's doing
const SETTLE = 300;                 // before going back after an M change
const START_STABLE = 2000;          // at a start the car may still repeat the last drive's mode: it must hold this long
const TRIES_AT = [0, 8000, 18000];  // three tries over about 20 seconds
const CHECK = 2000;                 // how long the car has to show the new mode
const OURS = 3000;                  // a change this soon after our press is ours
const FIGHT_MS = 60000, FIGHT_N = 3, CHANGES = 20;
const PARKED_FOR = 1500;            // one stray "parked" reading does not end a drive
const FRESH_WAIT = 5000;            // at a new drive the mode is read again; the last known one counts only after this
const START_LIMIT = 60000;          // a start not done by now is left alone: that ROAD may be yours
const TRY_GAP = 5000;               // two tries are never closer than this
const NAME = { road: 'ROAD', sport: 'SPORT', track: 'TRACK' };

function createLogic(o) {
    const saved = o.saved || {};
    let enabled = saved.enabled === true;
    let drive = saved.drive || null;          // { userRoad, stopped, phase: 'start' | 'run' | 'ended', start: { at, tries, result } }
    let changes = Array.isArray(saved.changes) ? saved.changes.slice(-CHANGES) : [];
    let cond, mode = null, modeSince = 0, job = null, pending = null, ours = null, button = null, sending = false, restores = [];
    let setup = null, setupFrom = null, pulseHigh = false, mAt = -Infinity, readySince = 0, parkedAt = null, last = null;
    // a start the tool's restart cut off is taken up again, with the tries already made
    if (drive && drive.phase === 'run' && drive.start.open) drive.phase = 'start';
    if (drive && drive.undecided) { drive.userRoad = true; drive.undecided = false; }

    const save = () => { if (drive) drive.undecided = !!pending && pending.to === 'road'; o.save({ enabled, drive, changes }); };
    const recentM = () => o.now() - mAt <= M_WINDOW;
    const mText = () => (setup === null ? '--' : setup === 0 ? 'none' : 'M' + setup);
    function note(did) {
        const c = changes[changes.length - 1];
        if (c) { c.did = did; c.m = mText(); }
        save();
    }
    function result(text) { if (drive && drive.start && drive.start.open) { drive.start.result = text; save(); } }
    function closeStart(text) { result(text); if (drive && drive.start) drive.start.open = false; save(); }
    function stop(why) {
        drive.stopped = why; job = null;
        closeStart(why === 'fight' ? 'stopped' : 'the car did not switch');
        save();
    }
    function begin(delay) { job = { tries: 0, at: o.now() + delay, first: 0, sentAt: 0 }; }
    function restore() {
        if (!enabled || !drive || drive.userRoad || drive.stopped) return;
        const now = o.now();
        restores = restores.filter((t) => now - t < FIGHT_MS).concat(now);
        if (restores.length >= FIGHT_N) { stop('fight'); note('stopped until the next drive: ROAD came back ' + FIGHT_N + ' times in a minute'); return; }
        begin(SETTLE);
        note('ROAD came with an M1 / M2 change: going back to SPORT');
    }
    function mChange() {
        mAt = o.now();
        if (!pending || mAt - pending.at > M_WINDOW) return;
        const was = pending.to; pending = null;
        if (drive) drive.undecided = false;
        if (was === 'road') restore(); else note('SPORT came with an M1 / M2 change: your ROAD choice stays');
    }
    function send(target) {
        ours = { to: target, until: Infinity };
        sending = true;
        const done = (error) => {
            sending = false;
            ours.until = o.now() + OURS;
            if (button && button.to === target && button.checkAt === Infinity) button.checkAt = o.now() + CHECK;
            if (error) {
                const why = String(error.message || error).slice(0, 100);
                result(why);
                if (button && button.to === target && button.open) button.error = why;
            }
        };
        o.send(target).then(() => done(), done);
    }

    /** A start that is still going is taken up again after an interruption; the tries made stay counted. */
    function hold() {
        if (job && drive && drive.start.open) drive.phase = 'start';
        job = null;
    }
    /** Interrupted before it was decided: a ROAD is taken as yours, a SPORT leaves your ROAD as it was. */
    function settle() {
        if (pending && pending.to === 'road' && drive) { drive.userRoad = true; drive.undecided = false; note('interrupted: taken as your choice'); }
        pending = null;
    }
    function newDrive() {
        drive = { userRoad: false, stopped: null, phase: 'start', readyAt: o.now(), start: { at: o.wall(), tries: 0, result: 'waiting for the car\'s M Mode', open: true } };
        restores = []; pending = null; job = null;
        if (setupFrom === 'panel') setup = 0;                   // the car starts with both off
        if (mode !== null) { last = mode; mode = null; o.reread(); }
        save();
    }

    function onCondition(n) {
        if (n === cond) return;
        cond = n;
        parkedAt = PARKED.indexOf(n) >= 0 ? (parkedAt === null ? o.now() : parkedAt) : null;
        if (n !== READY) {
            hold();
            settle();
            return;
        }
        readySince = o.now();
        if (!drive || drive.phase === 'ended') newDrive();
    }

    function onMode(next) {
        if (next === mode) return;
        const old = mode;
        mode = next; modeSince = o.now();
        if (next !== null) last = next;
        if (old === null || next === null) return;
        changes = changes.concat({ t: o.wall(), from: NAME[old], to: NAME[next], m: mText(), did: '', before: o.raw(true), after: '' }).slice(-CHANGES);
        o.after(changes[changes.length - 1]);
        const isOurs = ours && ours.to === next && o.now() <= ours.until;
        if (!drive || cond !== READY) { note('the car is not ready to drive: nothing to do'); return; }
        pending = null;
        if (next === 'track') { job = null; note('TRACK: left alone'); return; }
        if (drive.phase !== 'run') { note(isOurs ? 'the tool switched it' : 'start of the drive'); return; }
        if (next === 'sport') {
            if (job) { note(job.tries ? 'the tool switched it' : 'SPORT already: nothing sent'); job = null; closeStart('SPORT'); return; }
            if (isOurs) { note('the tool switched it'); return; }
            if (!drive.userRoad) { note('SPORT: nothing to do'); return; }
            if (recentM()) { note('SPORT came with an M1 / M2 change: your ROAD choice stays'); return; }
            pending = { to: 'sport', at: o.now() };
            note('SPORT: waiting to see if an M1 / M2 change caused it');
            return;
        }
        if (isOurs) { note('the tool switched it'); return; }
        if (!enabled) { note('the setting is off'); return; }
        if (drive.userRoad) { note('ROAD, your choice: left alone'); return; }
        if (drive.stopped) { note('stopped for this drive: left alone'); return; }
        if (recentM()) { restore(); return; }
        pending = { to: 'road', at: o.now() };
        note('ROAD: waiting to see if an M1 / M2 change caused it');    // (saved as undecided)
    }

    /** source 'state' (0 none, 1 M1, 2 M2), 'panel' (byte 5: 5-8) or 'pulse' ([byte 0, byte 1]); baseline: a first reading */
    function onSetup(source, value, baseline) {
        if (source === 'state') {
            if (value > 2) return;
            const changed = setupFrom === 'state' && value !== setup;
            setupFrom = 'state'; setup = value;
            if (changed) mChange();
        } else if (source === 'panel' && setupFrom !== 'state') {
            // 5 M1 on, 6 M1 off, 7 M2 on, 8 M2 off; the panel shows again and again, and "off" of the other one says nothing
            if (!(value >= 5 && value <= 8) || (value === 6 && setup === 2) || (value === 8 && setup === 1)) return;
            // (unknown and "off": where things stand, not a change)
            const next = value === 5 ? 1 : value === 7 ? 2 : 0, changed = next !== setup && !baseline && !(setup === null && next === 0);
            setupFrom = 'panel'; setup = next;
            if (changed) mChange();
        } else if (source === 'pulse' && setupFrom === null) {
            const high = value[0] === 1 && value[1] === 1, changed = high && !pulseHigh && !baseline;
            pulseHigh = value[0] === 1;
            if (changed) mChange();
        }
    }

    function tick() {
        const now = o.now();
        if (button && button.open && button.checkAt !== Infinity && (mode === button.to || now >= button.checkAt)) {
            button.open = false;
            button.text = mode === button.to ? 'sent, car switched' : 'sent, car did not switch' + (button.error ? ': ' + button.error : '');
        }
        if (parkedAt !== null && now - parkedAt >= PARKED_FOR && drive && drive.phase !== 'ended') { drive.phase = 'ended'; save(); }
        if (!drive || cond !== READY) return;
        if (drive.start.open && now - drive.readyAt > START_LIMIT) {
            drive.phase = 'run'; job = null;
            closeStart(drive.start.tries ? 'the car did not switch' : 'not switched: the car was not ready for it within a minute');
        }
        // (a car that does not send the mode again: the last one known)
        if (mode === null && last !== null && drive.phase === 'start' && now - drive.readyAt >= FRESH_WAIT) { mode = last; modeSince = now; }
        if (drive.phase === 'start' && mode !== null && now - Math.max(modeSince, readySince) >= START_STABLE) {
            drive.phase = 'run';
            if (!enabled) closeStart('the setting is off');
            else if (mode === 'sport') closeStart(drive.start.tries ? 'SPORT' : 'already SPORT');
            else if (mode === 'road') {
                begin(0); result('switching');
                if (drive.start.tries) { job.tries = drive.start.tries; job.first = drive.start.first; job.sentAt = drive.start.sentAt; }
            } else closeStart('the car is in TRACK: left alone');
            save();
        }
        if (pending && now - pending.at > M_WINDOW) {
            drive.userRoad = pending.to === 'road';
            note(drive.userRoad ? 'taken as your choice: ROAD until the next drive' : 'your choice: SPORT again');
            pending = null;
        }
        if (!job) return;
        if (!enabled || drive.phase !== 'run') { job = null; return; }
        if (mode === 'sport') { job = null; closeStart('SPORT'); return; }
        if (mode !== 'road') return;
        if (job.tries < TRIES_AT.length) {
            const due = job.tries ? job.first + TRIES_AT[job.tries] : job.at;
            if (now < due || sending || (job.sentAt && now - job.sentAt < TRY_GAP)) return;
            const blocked = o.blocked();
            if (blocked) { result(blocked); return; }
            if (!job.tries) job.first = now;
            job.tries++; job.sentAt = now;
            if (drive.start.open) { drive.start.tries = job.tries; drive.start.first = job.first; drive.start.sentAt = now; }
            save();
            send('sport');
        } else if (!sending && now - job.sentAt >= CHECK) { stop('failed'); }
    }

    function set(on) {
        if (on === enabled) return;
        enabled = on; job = null; pending = null; restores = [];
        if (on && drive && drive.phase !== 'ended') {
            drive.userRoad = false; drive.stopped = null; drive.phase = 'start'; drive.readyAt = o.now();
            drive.start = { at: o.wall(), tries: 0, result: 'turned on', open: true };
            readySince = o.now();
        }
        save();
    }

    /** The Check page's two buttons. */
    function press(target) {
        const why = o.blocked() || (cond !== READY ? 'the car is not ready to drive' : mode === null ? 'the car\'s M Mode is not known'
            : mode === 'track' ? 'the car is in TRACK' : sending ? 'busy' : null);
        if (drive && cond === READY) {
            // his press is his choice, whether or not anything needs sending
            drive.userRoad = target === 'road'; drive.phase = 'run'; job = null; pending = null; save();
        }
        if (why || mode === target) { button = { to: target, open: false, text: 'not sent: ' + (why || 'already ' + NAME[target]) }; return; }
        button = { to: target, open: true, checkAt: Infinity, text: 'sending' };
        send(target);
    }

    /** which service went: 'drive' (MDrive) or 'condition' (the car's state); neither: both */
    function lost(which) {
        if (which !== 'drive') onCondition(undefined);
        if (which !== 'condition') { hold(); settle(); mode = null; last = null; setup = null; setupFrom = null; pulseHigh = false; mAt = -Infinity; }
    }
    /** The head unit slept: the car was parked, whatever was seen of it. */
    function slept() { lost(); if (drive) drive.phase = 'ended'; save(); }

    function now() {
        if (!enabled) return 'off';
        if (drive && drive.phase === 'ended') return 'waiting for the next drive';
        if (drive && drive.stopped === 'fight') return 'stopped, the car kept going back to ROAD';
        if (drive && drive.stopped) return 'stopped, the car did not switch';
        if (drive && drive.userRoad) return 'ROAD, your choice';
        const blocked = o.blocked();
        if (blocked) return 'waiting: ' + blocked;
        if (cond !== READY) return 'waiting for the car to be ready to drive';
        if (mode === null) return 'waiting for the car\'s M Mode';
        if (job || (drive && drive.phase === 'start')) return mode === 'sport' ? 'keeping SPORT' : 'switching to SPORT';
        return mode === 'sport' ? 'keeping SPORT' : NAME[mode] + ', left alone';
    }

    const view = () => ({ enabled, now: now(), mode: mode ? NAME[mode] : null, setup: mText(), cond: cond === undefined ? null : cond,
        start: drive ? { at: drive.start.at, tries: drive.start.tries, result: drive.start.result } : null,
        button: button ? { to: NAME[button.to], text: button.text } : null, changes });

    return { condition: onCondition, mode: onMode, setup: onSetup, tick, set, press, lost, slept, view };
}

module.exports = { createLogic };
