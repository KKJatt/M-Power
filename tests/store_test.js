'use strict';
/**
 * store_test.js - this project as the MGU Store takes it, with the Store's own code: read as a source, built in a copy
 * that holds only the files its entry names, and the package installed by the Store's deploy tool on its own fake
 * iDrive 7 and iDrive 8 head units (as root, on Linux).
 *   node tests/store_test.js <a copy of the mgu-store repository, written to> [node 8 for the head unit's side]
 */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..'), store = path.resolve(process.argv[2]), node8 = process.argv[3];
const S = require(path.join(store, 'native/mgu-updater/js/sources.js'));
const git = cp.execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root }).toString().trim().split('\n').filter((f) => fs.existsSync(path.join(root, f)));
const missing = (p) => Object.assign(new Error(p + ' is missing'), { missing: true });
const read = (p) => (git.indexOf(p) >= 0 ? Promise.resolve(fs.readFileSync(path.join(root, p))) : Promise.reject(missing(p)));
const list = (p) => Promise.resolve(Array.from(new Set(git.filter((f) => f.startsWith(p + '/') && f.slice(p.length + 1).indexOf('/') > 0).map((f) => f.slice(p.length + 1).split('/')[0]))));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mpstore-'));

S.repoCatalog(read, 'a'.repeat(40), 'aaaaaaa', list, () => Promise.resolve(null)).then((r) => {
    assert.deepStrictEqual(r.skipped || [], []);
    assert.strictEqual(r.components.length, 2, 'the app and the Stay in M Sport tool');
    const app = r.components.find((c) => c.kind === 'app'), tool = r.components.find((c) => c.kind === 'tool');
    // the tool is for iDrive 8 and on its own: the app must install without it, on iDrive 7 too
    assert(tool.id === 'm-power-mmode' && tool.mguHmi.join() === 'ID8' && tool.optional === true && tool.uninstallable === true, JSON.stringify(tool));
    assert(!(app.requires || {})['m-power-mmode']);
    console.log('ok   the Store reads the tool: ' + tool.id + ' ' + tool.version + ' "' + tool.title + '" for ' + tool.mguHmi.join());
    const kit = path.join(tmp, 'tool');
    cp.execFileSync(path.join(store, 'deploy', 'hu'), ['artifact', path.join(root, 'native', 'm-power-mmode'), '--out', kit], { stdio: 'pipe' });
    const toolFile = path.join(kit, tool.id + '@' + tool.version + '.tgz');
    assert(fs.existsSync(toolFile), toolFile);
    assert(app.id === 'm_power' && app.kind === 'app' && app.mguHmi.join() === 'ID7,ID8', JSON.stringify(app));
    console.log('ok   the Store reads it: ' + app.id + ' ' + app.version + ' "' + app.title + '" for ' + app.mguHmi.join(' and ') + ', requires ' + JSON.stringify(app.requires || {}) + ', needs ' + JSON.stringify(app.mguNeeds));
    assert(app.requires['mgu-render'] && app.mguNeeds.join() === 'renderer');
    // the build, in a copy with nothing but what the entry names, the SDK beside it, and no network
    const copy = path.join(tmp, 'copy'), paths = S.buildPaths(app);
    git.filter((f) => paths.some((p) => f === p || f.startsWith(p + '/'))).forEach((f) => { const to = path.join(copy, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(root, f), to); });
    fs.mkdirSync(path.join(copy, 'oap-sdk'), { recursive: true });
    fs.writeFileSync(path.join(copy, 'oap-sdk', 'index.js'), 'module.exports={}'); fs.writeFileSync(path.join(copy, 'oap-sdk', 'package.json'), '{"name":"oap-sdk","version":"24.10.0"}');
    const build = (env, note) => {
        const out = cp.execFileSync('python3', [app.buildSpec.python, 'm_power'], { cwd: copy, env: Object.assign({}, process.env, env) }).toString();
        const file = path.join(copy, app.buildSpec.output.replace(/\{id\}/g, app.id).replace(/\{version\}/g, app.version));
        assert(fs.existsSync(file), file);
        console.log('ok   built ' + note + ': ' + (fs.statSync(file).size / 1048576).toFixed(1) + ' MB' + (/built without/.test(out) ? ', without ' + (out.split('built without').length - 1) + ' signals or fields' : ''));
        return file;
    };
    // a head unit that knows few of the signals, and none of the gears': the app is built without them
    const lacking = path.join(tmp, 'catalog.json');
    fs.writeFileSync(lacking, JSON.stringify({ interfaces: { 'de.bmw.infotainment.vehicle.CDS': { fields: { statusEngineSpeed2: { r: true, s: true } } } }, instanceIDs: { 'de.bmw.infotainment.vehicle.CDS': { 1: 1 } } }));
    build({ MGU_SOMEIP_CATALOG: lacking }, 'for a head unit without most signals');
    const file = build({ MGU_SOMEIP_CATALOG: '/nonexistent' }, 'with every signal');
    const names = cp.execFileSync('tar', ['tzf', file]).toString();
    ['package/javascript/app.js', 'package/javascript/car8.png', 'package/javascript/car7.png', 'package/javascript/models.json', 'package/javascript/LICENSE', 'package/javascript/NOTICE', 'package/rhmiData/uiDescriptions/ID7/application.xml', 'package/rhmiData/uiDescriptions/ID8/application.xml'].forEach((x) => assert(names.split('\n').indexOf(x) >= 0, x));
    // installed by the Store's deploy tool on its fake head units
    const suite = path.join(store, 'deploy', 'test', 'm_power_run.js'), run = fs.readFileSync(path.join(store, 'deploy', 'test', 'run.js'), 'utf8');
    const at = run.indexOf('if (process.getuid() !== 0) {'); assert(at > 0);
    fs.writeFileSync(suite, run.slice(0, at) + `
SUITES.push(function testMPower() {
    const art = ${JSON.stringify(file)};
    const r7 = fakeRoot({});
    const a = r7.run(['install', '--artifact', art, '--yes']);
    check('iDrive 7: installs', a.status === 0, a.out);
    check('iDrive 7: the status lists it', JSON.stringify(r7.status()).includes('m_power'), JSON.stringify(r7.status()).slice(0, 2000));
    const r8 = id8Root();
    const b = r8.run(['install', '--artifact', art, '--yes']);
    check('iDrive 8: installs', b.status === 0, b.out);
    r8.noManager(); const c = r8.run(['apply-pending']);
    check('iDrive 8: applied at the next start', c.status === 0 && fs.existsSync(r8.pre21('m_power', ${JSON.stringify(app.version)})), c.out);
    const tool = ${JSON.stringify(toolFile)};
    const d7 = fakeRoot({}).run(['install', '--artifact', tool, '--yes']);
    check('iDrive 7: the tool is refused', d7.status !== 0 && /iDrive 8/.test(d7.out), d7.out);
    const t8 = id8Root();
    const e = t8.run(['install', '--artifact', tool, '--yes']);
    check('iDrive 8: the tool installs', e.status === 0, e.out);
    const f = t8.run(['uninstall', 'm-power-mmode', '--yes']);
    check('iDrive 8: the tool uninstalls', f.status === 0, f.out);
});
` + run.slice(at));
    // a library of the Store's own that it compiles for the car: the fake units only copy it
    const guard = path.join(store, 'deploy/wipe-guard/build/target/libmgu-wipe-guard.so');
    if (!fs.existsSync(guard)) { fs.mkdirSync(path.dirname(guard), { recursive: true }); fs.writeFileSync(guard, 'stand-in'); }
    const q = cp.spawnSync(process.execPath, [suite], { env: Object.assign({}, process.env, { MGU_TEST_ONLY: 'testMPower' }, node8 ? { MGU_TEST_UNIT_NODE: node8 } : {}) });
    fs.unlinkSync(suite);
    process.stdout.write(q.stdout.toString()); process.stderr.write(q.stderr.toString());
    assert.strictEqual(q.status, 0, 'the deploy tool refused it');
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log('Store: passed');
}).catch((e) => { console.error(e); process.exit(1); });
