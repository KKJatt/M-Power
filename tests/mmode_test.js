'use strict';
/**
 * mmode_test.js - Stay in M Sport: the rules (logic.js, on a clock of its own) and the tool from end to end
 * (car.js, service.js on a made-up head unit, in real time).
 *   node tests/mmode_test.js [name]
 */
const assert = require('assert'), fs = require('fs'), net = require('net'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), tool = path.join(root, 'native', 'm-power-mmode');
const { createLogic } = require(path.join(tool, 'logic'));
const { plan, DRIVE } = require(path.join(tool, 'car'));
const { pressArguments, reader } = require(path.join(tool, 'wire'));
const service = require(path.join(tool, 'service'));
const { FakeHeadUnit, pressSchema } = require('./fakemdrive');

const tests = [], test = (name, fn) => tests.push([name, fn]);
const flush = () => new Promise((r) => setImmediate(r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- the rules ---------------- */
/** takes: 'ok' the car switches, 'ignore' it does nothing, 'fail' the press is not answered */
function world(o) {
    o = o || {};
    const w = { t: 1000, sent: [], takes: o.takes || 'ok', blocked: null, car: o.mode || 'road', saved: o.saved };
    w.logic = createLogic({
        saved: o.saved, now: () => w.t, wall: () => 1798000000000 + w.t, save: (x) => { w.saved = JSON.parse(JSON.stringify(x)); },
        send: (mode) => {
            w.sent.push(mode);
            if (w.takes === 'ok') setImmediate(() => { w.car = mode; w.logic.mode(mode); });
            return w.takes === 'fail' ? Promise.reject(new Error('timed out')) : Promise.resolve();
        },
        blocked: () => w.blocked, raw: () => w.car, after: () => {},
        reread: () => { if (w.answers !== false) setImmediate(() => w.logic.mode(w.car)); },
    });
    w.run = async (ms) => { for (let i = 0; i < ms; i += 250) { w.t += 250; w.logic.tick(); await flush(); await flush(); } };
    w.mode = async (m) => { w.car = m; w.logic.mode(m); await flush(); };
    w.m = (n) => w.logic.setup('state', n);
    w.view = () => w.logic.view();
    return w;
}
/** A car in ROAD, parked, the setting on; then it is started. */
async function started(o) {
    const w = world(o);
    if (!(o && o.off)) w.logic.set(true);
    w.logic.condition(1); w.m(0); w.logic.mode((o && o.mode) || 'road'); w.logic.condition(10);
    await w.run(5000);
    return w;
}

test('a start in ROAD: SPORT, once', async () => {
    const w = await started(); assert.deepStrictEqual(w.sent, ['sport']); assert.strictEqual(w.view().now, 'keeping SPORT'); assert.strictEqual(w.view().start.result, 'SPORT'); assert.strictEqual(w.view().start.tries, 1);
});
test('already SPORT: nothing is sent', async () => {
    const w = await started({ mode: 'sport' }); assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().start.result, 'already SPORT');
});
test('the last drive\'s SPORT repeated at the start, then ROAD: still switched', async () => {
    const w = world(); w.logic.set(true); w.logic.mode('sport'); w.logic.condition(10); await w.run(500); await w.mode('road'); await w.run(4000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('the mode reported late: waits for it', async () => {
    const w = world(); w.logic.set(true); w.logic.condition(10); await w.run(30000); assert.deepStrictEqual(w.sent, []); await w.mode('road'); await w.run(3000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('the car ignores the press: three tries over 20 seconds, then it stops', async () => {
    const w = await started({ takes: 'ignore' }); assert.strictEqual(w.sent.length, 1); await w.run(7000); assert.strictEqual(w.sent.length, 2); await w.run(10000); assert.strictEqual(w.sent.length, 3);
    await w.run(60000); assert.strictEqual(w.sent.length, 3); assert.strictEqual(w.view().now, 'stopped, the car did not switch');
});
test('a press that fails is tried again, and says why', async () => {
    const w = await started({ takes: 'fail' }); await w.run(30000); assert.strictEqual(w.sent.length, 3); assert.strictEqual(w.view().start.result, 'the car did not switch');
});
test('M1 on, M1 to M2, M2 off, all in SPORT: nothing is sent', async () => {
    const w = await started(); w.sent = []; for (const n of [1, 2, 0, 1, 0]) { w.m(n); await w.run(4000); } assert.deepStrictEqual(w.sent, []);
});
test('ROAD right after an M change, or just before its signal: back to SPORT', async () => {
    const w = await started(); w.sent = []; w.m(1); await w.run(1000); await w.mode('road'); await w.run(1000); assert.deepStrictEqual(w.sent, ['sport']);
    await w.run(10000); w.sent = []; await w.mode('road'); await w.run(2500); assert.deepStrictEqual(w.sent, [], 'undecided'); w.m(0); await w.run(1000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('ROAD by the button: stays, through M1 and M2; the next drive starts in SPORT', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); await w.run(10000); assert.strictEqual(w.view().now, 'ROAD, your choice');
    for (const n of [1, 2, 0]) { w.m(n); await w.run(1000); await w.mode('sport'); await w.run(500); await w.mode('road'); await w.run(4000); }
    assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().now, 'ROAD, your choice');
    w.logic.condition(8); w.logic.condition(10); await w.run(3000); assert.deepStrictEqual(w.sent, [], 'an engine stop is not a new drive');
    w.logic.condition(12); w.logic.condition(1); await w.run(2000); w.m(0); w.logic.condition(10); await w.run(4000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('ROAD, then SPORT by the button: kept in SPORT again', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); await w.run(5000); await w.mode('sport'); await w.run(5000); assert.strictEqual(w.view().now, 'keeping SPORT');
    w.m(1); await w.run(500); await w.mode('road'); await w.run(1000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('ROAD keeps coming back: stops at the third', async () => {
    const w = await started(); w.sent = [];
    for (let i = 0; i < 4; i++) { w.m(i % 2 ? 0 : 1); await w.run(250); await w.mode('road'); await w.run(5000); }
    assert.deepStrictEqual(w.sent, ['sport', 'sport']); assert.strictEqual(w.view().now, 'stopped, the car kept going back to ROAD');
});
test('switching off the car: its ROAD is not the driver\'s, and nothing is sent', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); w.logic.condition(12); await w.run(5000); w.logic.condition(1); await w.run(5000); assert.deepStrictEqual(w.sent, []); assert.notStrictEqual(w.view().now, 'ROAD, your choice');
});
test('the setting off sends nothing; turned on while ready, it switches', async () => {
    const w = await started({ off: true }); w.m(1); await w.mode('sport'); await w.mode('road'); await w.run(30000); assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().now, 'off');
    w.logic.set(true); await w.run(3000); assert.deepStrictEqual(w.sent, ['sport']); w.logic.set(true); await w.run(3000); assert.deepStrictEqual(w.sent, ['sport']);
});
test('turned off during the tries: no more', async () => {
    const w = await started({ takes: 'ignore' }); w.logic.set(false); await w.run(30000); assert.strictEqual(w.sent.length, 1);
});
test('nothing is sent while the command is not usable, the car not ready, or in TRACK', async () => {
    let w = world(); w.blocked = 'no command with id 4'; w.logic.set(true); w.logic.mode('road'); w.logic.condition(10); await w.run(30000); assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().now, 'waiting: no command with id 4');
    w.logic.press('sport'); assert.strictEqual(w.view().button.text, 'not sent: no command with id 4');
    for (const c of [undefined, 1, 2, 3, 5, 7, 8, 12]) { w = world(); w.logic.set(true); w.logic.mode('road'); if (c !== undefined) w.logic.condition(c); w.logic.press('sport'); await w.run(30000); assert.deepStrictEqual(w.sent, [], 'state ' + c); }
    w = await started({ mode: 'track' }); w.logic.press('sport'); await w.run(30000); assert.deepStrictEqual(w.sent, []);
});
test('a restart of the tool keeps your ROAD; sleep starts a new drive', async () => {
    let w = await started(); await w.mode('road'); await w.run(5000);
    const again = world({ saved: w.saved }); again.logic.mode('road'); again.logic.condition(10); await again.run(10000); assert.deepStrictEqual(again.sent, []); assert.strictEqual(again.view().now, 'ROAD, your choice');
    again.logic.slept(); again.logic.mode('road'); again.logic.condition(10); await again.run(4000); assert.deepStrictEqual(again.sent, ['sport']);
});
test('the service going away and back mid-drive sends nothing', async () => {
    const w = await started(); w.sent = []; w.logic.lost(); w.m(0); await w.mode('road'); w.logic.condition(10); await w.run(10000); assert.deepStrictEqual(w.sent, []);
});
test('the two buttons work with the setting off; ROAD counts as your choice', async () => {
    let w = await started({ off: true }); w.logic.press('sport'); await w.run(3000); assert.deepStrictEqual(w.sent, ['sport']); assert.strictEqual(w.view().button.text, 'sent, car switched');
    w.logic.press('sport'); assert.strictEqual(w.view().button.text, 'not sent: already SPORT');
    w = await started(); w.sent = []; w.logic.press('road'); await w.run(8000); w.m(1); await w.run(4000); assert.deepStrictEqual(w.sent, ['road']); assert.strictEqual(w.view().now, 'ROAD, your choice');
    w = await started({ off: true }); w.takes = 'ignore'; w.logic.press('sport'); await w.run(4000); assert.strictEqual(w.view().button.text, 'sent, car did not switch');
});
test('M1 / M2 from the panel and from the button pulses', async () => {
    for (const [source, idle, on] of [['panel', 0, 5], ['pulse', [0, 1], [1, 1]]]) {
        const w = world({ mode: 'sport' }); w.logic.set(true); w.logic.setup(source, idle, true); w.logic.mode('sport'); w.logic.condition(10); await w.run(4000);
        w.logic.setup(source, on, false); await w.mode('road'); await w.run(1000); assert.deepStrictEqual(w.sent, ['sport'], source);
    }
    // the car's own pulses (byte 1 not 1) are no button press
    const w = world({ mode: 'sport' }); w.logic.set(true); w.logic.mode('sport'); w.logic.condition(10); await w.run(4000); w.logic.setup('pulse', [1, 0], false); await w.mode('road'); await w.run(5000); assert.deepStrictEqual(w.sent, []);
});
test('the last 20 changes are kept, with what was decided', async () => {
    const w = await started(); for (let i = 0; i < 15; i++) { await w.mode('road'); await w.run(4000); await w.mode('sport'); await w.run(4000); }
    const c = w.view().changes; assert.strictEqual(c.length, 20); assert(c[19].did && c[19].from === 'ROAD' && c[19].to === 'SPORT'); assert(/your choice/.test(c[18].did), c[18].did);
});

test('interruptions during the tries do not give more tries', async () => {
    for (const cut of [(w) => { w.logic.condition(8); w.logic.condition(10); }, (w) => { w.logic.lost('drive'); w.logic.mode('road'); }]) {
        const w = await started({ takes: 'ignore' });
        for (let i = 0; i < 20; i++) { cut(w); await w.run(12000); }
        assert.strictEqual(w.sent.length, 3); assert.strictEqual(w.view().now, 'stopped, the car did not switch');
    }
});
test('one stray "parked" reading does not end the drive', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); await w.run(5000); w.logic.condition(1); w.logic.condition(10); await w.run(5000); assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().now, 'ROAD, your choice');
});
test('ROAD then an interruption before it is decided: your choice', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); await w.run(500); w.logic.condition(8); w.logic.condition(10); w.m(1); await w.run(5000); assert.deepStrictEqual(w.sent, []);
});
test('the panel shown again, or the other setup said off, is no M change', async () => {
    const w = world(); w.logic.set(true); w.logic.mode('sport'); w.car = 'sport'; w.logic.condition(10); await w.run(4000);
    w.logic.setup('panel', 5, false); await w.run(5000); w.logic.setup('panel', 0, false); w.logic.setup('panel', 8, false); w.logic.setup('panel', 5, false); await w.mode('road'); await w.run(5000);
    assert.deepStrictEqual(w.sent, []); assert.strictEqual(w.view().now, 'ROAD, your choice');
});
test('a slow ROAD at a new drive after a drive in SPORT: still switched; a mode first known a minute in: left alone', async () => {
    let w = await started(); w.logic.condition(1); await w.run(2000); w.sent = []; w.answers = false; w.logic.condition(10); await w.run(2500); await w.mode('road'); await w.run(4000); assert.deepStrictEqual(w.sent, ['sport']);
    w = world(); w.logic.set(true); w.logic.condition(10); await w.run(90000); await w.mode('road'); await w.run(10000); assert.deepStrictEqual(w.sent, []); assert(/within a minute/.test(w.view().start.result));
});
test('a restart of the tool in the middle of the tries goes on with them', async () => {
    const w = await started({ takes: 'ignore' }); const again = world({ saved: w.saved, takes: 'ignore' }); again.t = w.t; again.logic.mode('road'); again.logic.condition(10); await again.run(60000);
    assert.strictEqual(again.sent.length, 2); assert.strictEqual(again.view().now, 'stopped, the car did not switch');
});

test('a try, then a long gap: no more tries', async () => {
    const w = await started({ takes: 'ignore' }); w.logic.lost('drive'); await w.run(1200000); w.logic.mode('road'); await w.run(30000); assert.strictEqual(w.sent.length, 1);
});
test('a fresh ROAD is kept through an MDrive blip and a restart of the tool', async () => {
    let w = await started(); w.sent = []; await w.mode('road'); await w.run(500); w.logic.lost('drive'); w.logic.mode('road'); w.m(0); w.m(1); await w.run(5000); assert.deepStrictEqual(w.sent, []);
    w = await started(); await w.mode('road'); await w.run(500); const again = world({ saved: w.saved }); again.t = w.t; again.logic.mode('road'); again.logic.condition(10); again.m(0); again.m(1); await again.run(5000); assert.deepStrictEqual(again.sent, []);
});
test('M1\'s SPORT interrupted leaves your ROAD as it was', async () => {
    const w = await started(); w.sent = []; await w.mode('road'); await w.run(5000); await w.mode('sport'); w.logic.condition(8); w.logic.condition(10); w.m(1); await w.run(5000); w.m(0); await w.mode('road'); await w.run(5000); assert.deepStrictEqual(w.sent, []);
});
test('after a restart mid-drive, a first panel saying "off" is where things stand', async () => {
    const w = await started(); const again = world({ saved: w.saved, mode: 'sport' }); again.t = w.t; again.logic.mode('sport'); again.logic.condition(10); again.logic.setup('panel', 6, false); await again.mode('road'); await again.run(5000); assert.deepStrictEqual(again.sent, []);
});

/* ---------------- the car's list and layout ---------------- */
const database = () => new FakeHeadUnit().database();
test('the command is found by id 4, exactly one', () => {
    assert.strictEqual(plan(database(), DRIVE).command.name, 'mDriveThree');
    let d = database(); delete d.interfaces[DRIVE].fields.mDriveThree; assert.strictEqual(plan(d, DRIVE).commandReason, 'no command with id 4');
    d = database(); d.interfaces[DRIVE].methods = { other: { id: 4 } }; assert.strictEqual(plan(d, DRIVE).commandReason, 'more than one command with id 4'); assert.strictEqual(plan(d, DRIVE).command, null);
    d = database(); d.interfaces[DRIVE].version.major = 2; assert(plan(d, DRIVE).reason);
    d = database(); d.interfaces[DRIVE].serviceId = 1; assert(plan(d, DRIVE).reason);
});
test('the press is 3, twelve zeros and the mode, or nothing', () => {
    const p = pressArguments(pressSchema()), bytes = (x) => reader(pressSchema()).hex(x);
    assert.strictEqual(bytes(p.sport), '03 00 00 00 00 00 00 00 00 00 00 00 00 02'); assert.strictEqual(bytes(p.road), '03 00 00 00 00 00 00 00 00 00 00 00 00 01'); assert.strictEqual(bytes(p.release), '03 00 00 00 00 00 00 00 00 00 00 00 00 00');
    const bad = (change) => { const s = pressSchema(); change(s); assert.throws(() => pressArguments(s)); };
    bad((s) => s.e.pop()); bad((s) => s.e.push({ n: 'x', t: 'UInt8' })); bad((s) => { s.e[3].t = 'UInt16'; }); bad((s) => { delete s.e[13].e.SPORT; }); bad((s) => { s.e[0].t = 'Bool'; }); bad((s) => { s.e[2].t = 'Utf8D'; });
});

/* ---------------- from end to end ---------------- */
function ask(socket, message) {
    return new Promise((resolve, reject) => {
        const c = net.createConnection(socket); let text = '';
        c.on('error', reject); c.on('connect', () => c.write((typeof message === 'string' ? message : JSON.stringify(message)) + '\n'));
        c.on('data', (d) => { text += d; }); c.on('close', () => resolve(text ? JSON.parse(text) : null));
    });
}
async function unit(o) {
    o = o || {};
    const hu = new FakeHeadUnit(o), dir = o.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'mmode-'));
    const file = (name, value) => { const f = path.join(dir, name); fs.writeFileSync(f, value); return f; };
    const registry = path.join(dir, 'm_power.json');
    if (o.installed !== false) file('m_power.json', JSON.stringify({ appId: 'm_power', userId: o.userId || 12300 }));
    const s = await service.run({
        database: file('db.json', JSON.stringify(o.database || hu.database())), native: hu.native(), generate: hu.generate, registry,
        data: path.join(dir, 'data'), runtime: path.join(dir, 'run'), state: path.join(dir, 'state.json'), uptime: file('uptime', '100 0\n'), tickMs: 50, onSlept: o.onSlept, ownerMs: o.ownerMs, goneMs: o.goneMs,
    });
    await wait(200);
    return { hu, s, dir, ask: (m) => ask(s.socket, m), stop: () => new Promise((r) => s.close(r)) };
}
test('end to end: the press, the release, and only the two commands', async () => {
    const u = await unit();
    await u.ask({ op: 'set', on: true }); await wait(3200);
    assert.deepStrictEqual(u.hu.presses, [2, 0]); assert(u.hu.times[1] - u.hu.times[0] >= 490, 'released after ' + (u.hu.times[1] - u.hu.times[0]));
    const st = await u.ask({ op: 'status' }); assert.strictEqual(st.now, 'keeping SPORT'); assert.strictEqual(st.mode, 'SPORT'); assert.strictEqual(st.car.command, 'mDriveThree'); assert.strictEqual(st.car.layout, 'OK'); assert(/8005: /.test(st.car.raw), st.car.raw);
    assert(u.hu.used.every((n) => ['mDriveThree'].indexOf(n) >= 0), 'only the button is written');
    for (const bad of [{ op: 'press', value: 3 }, { op: 'sport', extra: 1 }, { op: 'set', on: 'yes' }, 'x', { op: 'status', a: 1 }, 'y'.repeat(400)]) assert.strictEqual(await u.ask(bad), null, JSON.stringify(bad));
    assert.strictEqual(u.hu.presses.length, 2);
    assert.strictEqual(fs.statSync(u.s.socket).mode & 0o777, 0o600);
    await u.stop();
});
test('end to end: the press times out, the release is still sent', async () => {
    const u = await unit({ timeout: true }); await u.ask({ op: 'sport' }); await wait(1500); assert.deepStrictEqual(u.hu.presses, [2, 0]); await u.stop();
});
test('end to end: stopped in the middle of a press, it is let go first', async () => {
    const u = await unit(); await u.ask({ op: 'sport' }); await wait(100); await u.stop(); assert.deepStrictEqual(u.hu.presses, [2, 0]);
});
test('end to end: a release left over from a killed process is sent at the start', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmode-')); fs.writeFileSync(path.join(dir, 'state.json'), '{"release":true}');
    const u = await unit({ dir }); await wait(300); assert.deepStrictEqual(u.hu.presses, [0]); await u.stop();
});
test('end to end: wrong layout, no command, M Power not installed: nothing is sent', async () => {
    let u = await unit({ short: true }); await u.ask({ op: 'set', on: true }); await u.ask({ op: 'sport' }); await wait(2500);
    let st = await u.ask({ op: 'status' }); assert.deepStrictEqual(u.hu.presses, []); assert(/not 14/.test(st.car.layout), st.car.layout); assert(/^not sent: .*14/.test(st.button.text), st.button.text); await u.stop();
    const d = new FakeHeadUnit().database(); delete d.interfaces[DRIVE].fields.mDriveThree;
    u = await unit({ database: d }); await u.ask({ op: 'sport' }); await wait(500); st = await u.ask({ op: 'status' }); assert.deepStrictEqual(u.hu.presses, []); assert.strictEqual(st.car.found, false); assert.strictEqual(st.button.text, 'not sent: no command with id 4'); await u.stop();
    u = await unit({ installed: false }); await wait(300); assert.strictEqual(await u.ask({ op: 'status' }).catch(() => null), null); assert.deepStrictEqual(u.hu.presses, []); await u.stop();
});
test('end to end: the head unit sleeps: the process starts afresh', async () => {
    const u = await unit(); let gone = false;
    await u.stop();
    const hu = new FakeHeadUnit(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmode-')), up = path.join(dir, 'uptime');
    fs.writeFileSync(up, '100 0\n'); fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(hu.database()));
    await service.run({ database: path.join(dir, 'db.json'), native: hu.native(), generate: hu.generate, registry: path.join(dir, 'none'), data: path.join(dir, 'data'), runtime: path.join(dir, 'run'), state: path.join(dir, 'state.json'), uptime: up, tickMs: 50, onSlept: () => { gone = true; } });
    await wait(200); assert(!gone); fs.writeFileSync(up, '400 0\n'); await wait(300); assert(gone);
});

test('end to end: a press that never answers is still released, and the process starts afresh', async () => {
    let gone = false; const u = await unit({ hang: true, onSlept: () => { gone = true; } }); await u.ask({ op: 'sport' }); await wait(3000); assert.deepStrictEqual(u.hu.presses, [2, 0, 0]); assert(u.hu.times[1] - u.hu.times[0] < 700); assert(gone);
});
test('end to end: an error answered to the release is not taken as released', async () => {
    const u = await unit({ errorRelease: 2 }); await u.ask({ op: 'sport' }); await wait(2000); assert.deepStrictEqual(u.hu.presses, [2, 0, 0, 0]); await u.stop();
});
test('end to end: a release left over does not wait for the car\'s state', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmode-')); fs.writeFileSync(path.join(dir, 'state.json'), '{"release":true}');
    const u = await unit({ dir, noState: true }); await wait(300); assert.deepStrictEqual(u.hu.presses, [0]); await u.stop();
});
test('end to end: M Drive going and coming does not lose the car\'s state (no getter for it)', async () => {
    const u = await unit({ noStateGetter: true }); await u.ask({ op: 'set', on: true }); u.hu.available[DRIVE](false); u.hu.available[DRIVE](true); await wait(3200);
    assert.deepStrictEqual(u.hu.presses, [2, 0]); await u.stop();
});
test('end to end: a car not ready for it at boot is tried again', async () => {
    const u = await unit({ refuseInit: 2 }); await wait(10500); await u.ask({ op: 'sport' }); await wait(1000); assert.deepStrictEqual(u.hu.presses, [2, 0]); await u.stop();
});
test('end to end: a method that is not id 4 in the built configuration is never called', async () => {
    const d = new FakeHeadUnit().database(); d.interfaces[DRIVE].methods = { mDriveThree: { id: 4 } }; delete d.interfaces[DRIVE].fields.mDriveThree;
    const u = await unit({ database: d, methodId: 7 }); await u.ask({ op: 'sport' }); await wait(500); assert.deepStrictEqual(u.hu.presses, []); assert(/not id 4/.test((await u.ask({ op: 'status' })).car.layout)); await u.stop();
});
test('end to end: M Power installed anew: the setting is off', async () => {
    const u = await unit(); await u.ask({ op: 'set', on: true }); await u.stop();
    const again = await unit({ dir: u.dir, userId: 12301 }); assert.strictEqual((await again.ask({ op: 'status' })).enabled, false); await again.stop();
});
test('end to end: M Power uninstalled for a while: the setting is off', async () => {
    const u = await unit({ ownerMs: 50, goneMs: 200 }); await u.ask({ op: 'set', on: true }); fs.unlinkSync(path.join(u.dir, 'm_power.json')); await wait(600);
    assert.strictEqual(u.s.status().enabled, false); await u.stop();
});
test('two signals during a press: the button is still let go (main.js and the unit)', async () => {
    const src = fs.readFileSync(path.join(tool, 'service.js'), 'utf8'); assert(/process\.on\('SIGTERM'/.test(src) && !/process\.once\('SIGTERM'/.test(src));
    assert(/^KillMode=mixed$/m.test(fs.readFileSync(path.join(tool, 'm-power-mmode.service'), 'utf8')));
});

test('end to end: a press answered late is not taken for a hang', async () => {
    let gone = false; const u = await unit({ late: 505, onSlept: () => { gone = true; } }); await u.ask({ op: 'sport' }); await wait(1500); assert.deepStrictEqual(u.hu.presses, [2, 0, 0]); assert(!gone); await u.stop();
});
test('end to end: a press answered after the release gets a second one', async () => {
    const u = await unit({ late: 900 }); await u.ask({ op: 'sport' }); await wait(2000); assert.deepStrictEqual(u.hu.presses, [2, 0, 0]); await u.stop();
});
test('end to end: a release that hangs asks for a fresh process, also with nothing but the release to send', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmode-')); fs.writeFileSync(path.join(dir, 'state.json'), '{"release":true}');
    let gone = false; await unit({ dir, hangRelease: true, onSlept: () => { gone = true; } }); await wait(9000); assert(gone); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))).release, true);
});

(async () => {
    let failed = 0, ran = 0;
    for (const [name, fn] of tests) {
        if (process.argv[2] && name.indexOf(process.argv[2]) < 0) continue;
        ran++;
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
    }
    console.log(ran - failed + ' of ' + ran + ' passed');
    process.exit(failed ? 1 : 0);
})();
