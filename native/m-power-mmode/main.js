'use strict';
/**
 * main.js - what systemd starts. The car's native library can stall a whole process, so the work runs in a child
 * (service.js) that is started again when it ends or goes silent.
 */
const { fork } = require('child_process');
const path = require('path');

const SILENT_MS = 20000, AGAIN_MS = 3000;

let child = null, heard = 0, stopping = false;
function start() {
    child = fork(path.join(__dirname, 'service.js'), [], { env: Object.assign({}, process.env, { VSOMEIP_APPLICATION_NAME: 'm-power-mmode-' + process.pid }) });
    heard = Date.now();
    child.on('message', () => { heard = Date.now(); });
    child.on('exit', () => { child = null; if (stopping) process.exit(0); setTimeout(start, AGAIN_MS); });
    child.on('error', (e) => console.warn(e.message));
}
let tick = Date.now();
setInterval(() => {
    const now = Date.now();
    // (after a sleep the clock has jumped: the child gets a moment to speak)
    if (now - tick > SILENT_MS / 2) heard = now;
    tick = now;
    if (child && now - heard > SILENT_MS) { console.warn('the worker stopped answering'); child.kill('SIGKILL'); }
}, 2000);
const stop = () => { stopping = true; if (child) child.kill('SIGTERM'); else process.exit(0); };
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
start();
