'use strict';
/**
 * make_preview.js - the built app (dist/m_power) as one HTML file that opens in any browser, no internet needed.
 *   python3 kit/tools/build.py m_power && node tools/make_preview.js [m-power-preview.html]
 * The app's code goes in as it is; only the parts that talk to the car are stand-ins (tools/preview/, tests/fakecar.js).
 */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, 'dist', 'm_power', 'source', 'javascript'), here = path.join(__dirname, 'preview');
const out = path.resolve(process.argv[2] || path.join(root, 'dist', 'm-power-preview.html'));
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const code = {}, text = {}, binary = {}, JS = '/app/source/javascript';
const ARGS = 'exports, require, module, __filename, __dirname, process, Buffer, setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, global';
(function walk(dir) {
    fs.readdirSync(dir).sort().forEach((n) => {
        const f = path.join(dir, n), at = JS + f.slice(src.length).replace(/\\/g, '/');
        if (fs.statSync(f).isDirectory()) return walk(f);
        if (/\.js$/.test(n)) { if (!/kit\/(mgu|renderd)\.js$/.test(at)) code[at] = read(f); } else if (/\.(png|pack)$/.test(n)) binary[at] = fs.readFileSync(f).toString('base64');
        else if (/\.(json|txt)$/.test(n)) text[at] = read(f);
        return null;
    });
}(src));
code['/tests/fakecar.js'] = read(path.join(root, 'tests', 'fakecar.js'));
// the settings and their page, cut from the kit's mgu.js, which itself only runs on BMW's SDK
const mgu = read(path.join(src, 'kit', 'mgu.js')), cut = (re) => { const m = mgu.match(re); if (!m) throw new Error('mgu.js changed: ' + re); return m[0]; };
code[JS + '/kit/from-mgu.js'] = "const fs = require('fs'), path = require('path'), { listSheet } = require('./sheet'), { qrLogSheet } = require('./qrlog');\n" +
    "module.exports = (DATA_DIR, log, SPEC) => {\nconst LOG_FILE = path.join(DATA_DIR, SPEC.id + '.log');\nlet settingsRows = [];\n" +
    cut(/class Settings[\s\S]*?\n}\n/) + cut(/function wireSettings[\s\S]*?\n}\n/) +
    'return { Settings, wireSettings: (ctx, rows) => { settingsRows = rows; wireSettings(ctx); } };\n};\n';
const vin = /VIN = '(\w{17})'/.exec(read(path.join(root, 'tests', 'app_test.js')))[1];      // made up, for the tests
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const js = read(path.join(here, 'node.js')) + read(path.join(here, 'screen.js')) +
    'window.MPOWER = { vin: ' + json(vin) + ', text: ' + json(text) + ',\nbinary: ' + json(binary) + ',\ncode: {\n' +
    Object.keys(code).map((k) => json(k) + ': function (' + ARGS + ') {\n' + code[k] + '\n}').join(',\n') + '\n} };\n' + read(path.join(here, 'page.js'));
const notices = ['NOTICE', 'LICENSE'].map((n) => read(path.join(root, n))).join('\n\n').replace(/--+/g, (m) => m.split('').join(' '));
const html = read(path.join(here, 'page.html')).replace('/*CODE*/', () => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')).replace('</html>', () => '</html>\n<!--\n' + notices + '\n-->');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out + '  ' + (html.length / 1048576).toFixed(1) + ' MB');
