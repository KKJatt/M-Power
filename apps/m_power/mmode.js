'use strict';
/**
 * mmode.js - "Stay in M Sport" as M Power sees it. M Power itself writes nothing to the car: the tool
 * m-power-mmode does, and is told only on / off, or asked for SPORT or ROAD by the Check page's two buttons.
 */
const net = require('net');
const { steady } = require('./kit/steady');

const SOCKET = '/run/m-power-mmode/ctl.sock';
const POLL_MS = 500, AGAIN_MS = 10000, WAIT_MS = 2000;

/** One request -> the tool's answer. Rejects with code ENOENT when the tool is not installed. */
function ask(socket, message) {
    return new Promise((resolve, reject) => {
        const c = net.createConnection(socket);
        let text = '', done = false;
        const end = (error, value) => { if (done) return; done = true; clearTimeout(timer); c.destroy(); if (error) reject(error); else resolve(value); };
        const timer = setTimeout(() => end(new Error('no answer')), WAIT_MS);
        c.setEncoding('utf8');
        c.on('error', (e) => end(e));
        c.on('connect', () => c.write(JSON.stringify(message) + '\n'));
        c.on('data', (more) => { text += more; });
        c.on('end', () => { try { end(null, JSON.parse(text)); } catch (e) { end(new Error('no answer')); } });
    });
}

/** wanted(): the setting (only asked on iDrive 8); onChange(): what is known of the tool changed */
function mmode(wanted, onChange, socket) {
    const path = socket || process.env.M_POWER_MMODE_SOCKET || SOCKET;
    const me = { tool: null, state: null };      // tool: null (not asked yet), 'none', 'silent', 'running'
    let asked = 0, busy = false, synced = null, timer = null;
    const send = (message) => ask(path, message).then((state) => {
        const was = me.tool;
        me.tool = 'running'; me.state = state;
        if (message.op === 'set') synced = message.on;
        // the tool keeps its own copy: one that differs is put right
        else if (state.enabled !== wanted()) me.sync();
        if (was !== me.tool) onChange();
    }, (e) => {
        const was = me.tool;
        me.tool = e.code === 'ENOENT' ? 'none' : 'silent'; me.state = null; synced = null;
        if (was !== me.tool) onChange();
    });
    /** The tool is told the setting, again until it has it (it may start after M Power). */
    me.sync = () => {
        clearTimeout(timer);
        const on = wanted();
        send({ op: 'set', on }).then(() => {
            if (synced !== wanted()) { timer = setTimeout(me.sync, AGAIN_MS); if (timer.unref) timer.unref(); }
        });
    };
    /** The Check page asks while it is shown. */
    me.poll = () => {
        if (busy || steady() - asked < POLL_MS) return;
        busy = true; asked = steady();
        send({ op: 'status' }).then(() => { busy = false; });
    };
    me.press = (mode) => send({ op: mode }).then(onChange);
    me.stop = () => clearTimeout(timer);
    return me;
}

module.exports = { mmode, ask, SOCKET };
