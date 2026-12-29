'use strict';
/**
 * main.js - what systemd starts. The car's native library can stall a whole process, so the work runs in a child
 * (service.js) that is started again when it ends or goes silent.
 */
const { fork } = require('child_process');
const fs = require('fs');
const path = require('path');

const SILENT_DUE_MS = 6000, SILENT_MS = 20000, AGAIN_MS = 3000, AGAIN_MAX_MS = 60000;
const now = () => process.hrtime()[0] * 1000;
const releaseDue = () => { try { return JSON.parse(fs.readFileSync('/run/m-power-mmode.state.json', 'utf8')).release === true; } catch (e) { return false; } };

let child = null, spoke = false, heard = 0, born = 0, again = AGAIN_MS, stopping = false;
function start() {
    child = fork(path.join(__dirname, 'service.js'), [], { env: Object.assign({}, process.env, { VSOMEIP_APPLICATION_NAME: 'm-power-mmode-' + process.pid }) });
    heard = born = now();
    spoke = false;
    child.on('message', () => { heard = now(); spoke = true; });
    child.on('exit', () => {
        child = null;
        if (stopping) process.exit(0);
        again = releaseDue() || now() - born > AGAIN_MAX_MS ? AGAIN_MS : Math.min(AGAIN_MAX_MS, again * 2);
        setTimeout(start, again);
    });
    child.on('error', (e) => console.warn(e.message));
}
// (the steady clock: it stands still while the head unit sleeps and does not move when the car sets the time)
setInterval(() => {
    // (the short limit only for a child that has spoken: a slow start must not be cut off before it lets go)
    if (child && now() - heard > (spoke && releaseDue() ? SILENT_DUE_MS : SILENT_MS)) { console.warn('the worker stopped answering'); child.kill('SIGKILL'); }
}, 2000);
const stop = () => { stopping = true; if (child) child.kill('SIGTERM'); else process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
start();
