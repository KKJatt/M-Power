'use strict';
/**
 * firmware.js - the head unit's own interface generator, taken from its MainApp bundle (nothing of BMW's is shipped
 * here), as kit/tools/oapgen/gen.js does at app install.
 */
const fs = require('fs');

const PATHS = ['src/AppManagement/AppManagement', 'src-gen/AppManagement/AppManagement', 'src-gen/AppManagement', 'src/AppManagement'];

function load(base) {
    for (const p of PATHS) {
        for (const suffix of ['.bundle.js', '.js']) {
            let source = '';
            try { source = fs.readFileSync(base + p + suffix, 'utf8'); } catch (e) { continue; }
            const at = /["']someip-interfaces-generator\/IFConfigGenerator(?:\.js)?["']\s*:\s*(\d+)/.exec(source);
            const tail = /,\{\},\[\d+\]\)\s*;?\s*$/;
            if (!at || !tail.test(source)) continue;
            try {
                // the same bundle with no entry module, so only what is asked for runs
                const found = new Function('require', 'return ' + source.replace(tail, ',{},[])'))(require)(Number(at[1]));
                if (found && typeof found.generate === 'function') return found;
            } catch (e) { /* another firmware slot may have it */ }
        }
    }
    throw new Error('the head unit\'s interface generator was not found');
}

function generator(base) {
    let found = null;
    return (database, proxies) => new Promise((resolve) => {
        found = found || load(base || '/usr/lib/oap-mainapp21/');
        resolve(found.generate(database, { proxies, services: {} }));
    });
}

module.exports = { generator };
