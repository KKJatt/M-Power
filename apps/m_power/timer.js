'use strict';
/**
 * timer.js - the Timer page and its Run Detail view for iDrive 8 and iDrive 7.
 */
const { withAlpha } = require('./kit/canvas');
const { isNum, toneColor, when, button } = require('./common');
const { steady } = require('./kit/steady');
const { backdrop, demoTag } = require('./backdrop');
const { MPH, FT, visibleSplits } = require('./timer_math');

const SMALL = { font: 'label' }, BOLD = { font: 'bold' }, NUM = { font: 'num' };
let selectedId = null;
let pageOffset = 0;
let confirmClearUntil = 0;
let confirmDelUntil = 0;

function fmtSlope(pct) {
    if (!isNum(pct)) return 'slope unknown';
    return (pct > 0 ? '+' : '') + pct.toFixed(1) + '%';
}

function fmtDist(m, metric) {
    if (!isNum(m)) return '--';
    return metric ? m.toFixed(1) + ' m' : Math.round(m * FT) + ' ft';
}

function fmtSpeed(kmh, metric) {
    if (!isNum(kmh)) return '--';
    return String(Math.round(metric ? kmh : kmh / MPH));
}

function summaryOf(run, metric) {
    if (run.kind === 'brake') {
        const k = metric ? '100-0' : '60-0mph';
        const r = run.result[k] || run.result['60-0mph'] || run.result['100-0'];
        const lbl = run.result[k] ? (metric ? '100-0' : '60-0') : (run.result['60-0mph'] ? '60-0 mph' : '100-0 km/h');
        return r ? [lbl, fmtDist(r.m, metric) + ' (' + r.s.toFixed(2) + 's)'] : ['Braking', '--'];
    }
    if (run.kind === 'roll') {
        const k = metric ? '100-200' : '60-130mph';
        const v = run.result[k] !== undefined ? run.result[k] : (run.result['60-130mph'] !== undefined ? run.result['60-130mph'] : run.result['100-200']);
        const lbl = run.result[k] !== undefined ? (metric ? '100-200' : '60-130') : 'Roll';
        return [lbl, isNum(v) ? v.toFixed(2) + 's' : '--'];
    }
    const pairs = metric
        ? [['qm', '1/4 mi'], ['0-200', '0-200'], ['0-100', '0-100'], ['0-50', '0-50']]
        : [['qm', '1/4 mi'], ['0-100mph', '0-100'], ['0-60mph', '0-60'], ['0-30mph', '0-30']];
    const p60 = metric ? run.result['0-100'] : run.result['0-60mph'];
    const pqm = run.result.qm;
    if (isNum(p60) && isNum(pqm)) {
        return [(metric ? '0-100 ' : '0-60 ') + p60.toFixed(2) + 's', '1/4 ' + pqm.toFixed(2) + 's'];
    }
    for (let i = 0; i < pairs.length; i++) {
        const v = run.result[pairs[i][0]];
        if (isNum(v)) return [pairs[i][1], v.toFixed(2) + 's'];
    }
    return ['Run', '--'];
}

function texts(d, session, now) {
    const U = d.units, metric = U.metric;
    const st = session.store();
    const speedFresh = session.speedKmh !== null && now - session.speedT <= 1500;
    const curKmh = speedFresh ? session.speedKmh : null;

    let status = 'STOP TO ARM', tone = 'dim', clock = '0.00';
    if (session.brakes.state === 'braking') {
        status = 'BRAKING'; tone = 'crit';
        clock = session.brakes.elapsed(now).toFixed(2);
    } else if (session.stand.state === 'run') {
        status = 'TIMING'; tone = 'ok';
        clock = session.stand.elapsed(now).toFixed(2);
    } else if (session.roll.state === 'run') {
        status = metric ? '100-200 ROLL' : '60-130 ROLL'; tone = 'ok';
        clock = session.roll.elapsed(now).toFixed(2);
    } else if (session.brakes.releasedAt !== null && now - session.brakes.releasedAt < 3500) {
        status = 'BRAKE RELEASED'; tone = 'warn';
    } else if (session.stand.state === 'ready') {
        status = 'READY'; tone = 'ok';
        clock = session.stand.endAt !== undefined ? session.stand.endAt.toFixed(2) : '0.00';
    } else if (!speedFresh) {
        status = 'NO SPEED SIGNAL'; tone = 'dim';
    } else {
        const armV = metric ? 100 : 60 * MPH;
        status = curKmh >= armV ? (metric ? '100-0 / ROLL ARMED' : '60-0 / ROLL ARMED') : 'STOP TO ARM';
        tone = curKmh >= armV ? 'warn' : 'dim';
        if (session.stand.endAt !== undefined) clock = session.stand.endAt.toFixed(2);
    }

    const spList = visibleSplits(metric);
    const liveRows = spList.map((s) => {
        if (s.brake) {
            const br = session.brakes.last && session.brakes.last.result[s.key];
            const liveD = session.brakes.state === 'braking' ? session.brakes.distance(s.key) : null;
            return [s.label, liveD !== null ? fmtDist(liveD, metric) : br ? fmtDist(br.m, metric) : '--', br && liveD === null ? ' ' + br.s.toFixed(2) + 's' : ''];
        }
        const vStand = session.stand.result[s.key];
        const vRoll = s.roll ? session.roll.result[s.key] : undefined;
        const val = vStand !== undefined ? vStand : vRoll;
        const trap = s.dist && session.stand.trapSpeed[s.key] !== undefined
            ? '@' + fmtSpeed(session.stand.trapSpeed[s.key], metric)
            : '';
        return [s.label, isNum(val) ? val.toFixed(2) : '--', isNum(val) ? 's' + (trap ? ' ' + trap : '') : ''];
    });

    const bestRows = spList.map((s) => {
        if (s.brake) {
            const b = st.bestBrake[s.key];
            return [s.label, b ? fmtDist(b.m, metric) : '--', b ? (isNum(b.slope) ? '' : 'slope unknown') : ''];
        }
        const bk = s.key + (!s.roll && session.rollout ? '@ro' : '');
        const b = st.best[bk];
        const trap = s.dist && b && isNum(b.trap) ? '@' + fmtSpeed(b.trap, metric) : '';
        const note = b && !isNum(b.slope) ? (trap ? trap + ' · slope unknown' : 'slope unknown') : trap;
        return [s.label, b ? b.s.toFixed(2) + 's' : '--', note];
    });

    const standSlope = session.slope.standing();
    return {
        status, tone, clock,
        speed: fmtSpeed(curKmh, metric),
        speedUnit: U.name('mph'),
        rollout: session.rollout,
        standSlope: standSlope === null ? '--' : fmtSlope(standSlope),
        liveRows,
        bestRows,
        runCount: st.runs.length,
        ver: session.ver,
        sel: selectedId,
        off: pageOffset,
        armClear: now < confirmClearUntil,
        armDel: now < confirmDelUntil,
    };
}

function layout(L) {
    if (L.id8) {
        const tall = L.h > 800, top = tall ? 142 : 82;
        const x0 = 56, gap = 64;
        const wLeft = 780, wMid = 1040, wRight = L.w - x0 - 56 - wLeft - wMid - 2 * gap;
        return {
            id8: true, tall, top, head: tall ? 112 : 58, h: L.h - top - (tall ? 36 : 14), gap,
            left: { x: x0, w: wLeft },
            mid: { x: x0 + wLeft + gap, w: wMid },
            right: { x: x0 + wLeft + wMid + 2 * gap, w: wRight },
            name: 27, label: 28, small: 22, clock: tall ? 144 : 122, speed: tall ? 84 : 72, unit: 26,
        };
    }
    const k = Math.min(1, L.h / 636), x0 = L.left + 24, w = L.w - x0 - 24, gap = 32;
    const wLeft = Math.round(w * 0.28), wMid = Math.round(w * 0.39), wRight = w - wLeft - wMid - 2 * gap;
    return {
        id8: false, tall: false, top: 126 * k, head: 108 * k, h: L.h - 140 * k, gap,
        left: { x: x0, w: wLeft },
        mid: { x: x0 + wLeft + gap, w: wMid },
        right: { x: x0 + wLeft + wMid + 2 * gap, w: wRight },
        name: 22 * k, label: 20 * k, small: 17 * k, clock: 82 * k, speed: 50 * k, unit: 19 * k,
    };
}

function drawTrace(p, t, box, run, metric) {
    const pts = run.trace || [];
    p.rect(box.x, box.y + box.h, box.w, 2, t.edge);
    p.rect(box.x, box.y, 1.5, box.h, t.edge);
    if (pts.length < 2) {
        p.text('No speed trace', box.x + box.w / 2, box.y + box.h / 2, box.font, t.dim, { font: 'label', align: 'center' });
        return;
    }
    const maxT = Math.max(1, pts[pts.length - 1][0]);
    const rawTop = Math.max.apply(null, pts.map((q) => q[1]));
    const maxV = Math.max(20, rawTop * 1.08);
    const X = (sec) => box.x + Math.max(0, Math.min(1, sec / maxT)) * box.w;
    const Y = (kmh) => box.y + box.h - Math.max(0, Math.min(1, kmh / maxV)) * (box.h - 10);

    const mapped = pts.map((q) => [X(q[0]), Y(q[1])]);
    p.under(mapped, box.y + box.h, withAlpha(t.arc, 0.18));
    for (let i = 1; i < mapped.length; i++) {
        p.line(mapped[i - 1][0], mapped[i - 1][1], mapped[i][0], mapped[i][1], box.line, t.arc);
    }
    (run.shifts || []).forEach((sh) => {
        if (!isNum(sh.t) || sh.t < 0 || sh.t > maxT) return;
        const sx = X(sh.t);
        p.line(sx, box.y + 8, sx, box.y + box.h, 1.5, withAlpha(t.peak || '#ffffff', 0.55));
        const tag = sh.to ? String(sh.to) : '^';
        p.text(tag, sx + 4, box.y + box.font + 4, box.font * 0.9, t.peak || t.text, BOLD);
    });
    p.text('0s', box.x, box.y + box.h + box.font * 1.15, box.font * 0.88, t.dim, SMALL);
    p.text(maxT.toFixed(1) + 's', box.x + box.w, box.y + box.h + box.font * 1.15, box.font * 0.88, t.dim, { font: 'label', align: 'right' });
    p.text('Top ' + fmtSpeed(rawTop, metric) + ' ' + (metric ? 'km/h' : 'mph'), box.x + 10, box.y + box.font, box.font * 0.9, t.dim, SMALL);
}

function drawDetail(p, t, d, L, G, run, session, onUpdate) {
    const U = d.units, metric = U.metric;
    const A = G.left, B = G.mid, C = G.right;
    const fullX = A.x, fullW = C.x + C.w - A.x;

    const btnH = G.name * 1.65, btnY = G.head - btnH * 0.76;
    const backW = p.width('Back', G.small, BOLD) + G.small * 2.2;
    button(p, t, fullX, btnY, backW, btnH, 'Back', G.small, 'timer_back', () => {
        selectedId = null; confirmDelUntil = 0; onUpdate();
    });

    const kindWord = run.kind === 'brake' ? 'BRAKING RUN' : run.kind === 'roll' ? 'ROLLING RUN' : 'STANDING RUN';
    const flags = [when(run.at, metric)];
    if (run.rollout) flags.push('1-ft rollout');
    if (run.downhill) flags.push('Downhill, not a best time');
    else if (!isNum(run.slopeAll)) flags.push('slope unknown');
    if (run.demo) flags.push('DEMO');
    p.text(kindWord + '   ' + flags.join('  ·  '), fullX + backW + 24, G.head, G.label, run.downhill ? t.warn : t.text, BOLD);

    const armed = steady() < confirmDelUntil;
    const delText = armed ? 'Tap again to delete' : 'Delete run';
    const delW = p.width(delText, G.small, BOLD) + G.small * 2.0;
    button(p, t, fullX + fullW - delW, btnY, delW, btnH, delText, G.small, 'timer_del_one', () => {
        const now = steady();
        if (now < confirmDelUntil) {
            confirmDelUntil = 0;
            session.deleteRun(run.id);
            selectedId = null;
        } else {
            confirmDelUntil = now + 4500;
        }
        onUpdate();
    }, { tone: armed ? 'crit' : '' });

    p.rect(fullX, G.head + G.name * 0.58, fullW, 2, t.edge);

    const spList = visibleSplits(metric);
    const step = G.h / spList.length;
    spList.forEach((s, i) => {
        const y = G.top + i * step, base = y + step * 0.64;
        if (i) p.rect(A.x, y, A.w, 1, t.edge);
        p.text(s.label, A.x, base, G.label, t.dim, SMALL);
        let valTxt = '--', subTxt = '';
        if (s.brake) {
            const br = run.kind === 'brake' && run.result[s.key];
            if (br) { valTxt = fmtDist(br.m, metric); subTxt = ' ' + br.s.toFixed(2) + 's'; }
        } else if (run.kind !== 'brake' && isNum(run.result[s.key])) {
            valTxt = run.result[s.key].toFixed(2) + 's';
            if (s.dist && run.trap && isNum(run.trap[s.key])) subTxt = ' @' + fmtSpeed(run.trap[s.key], metric);
        }
        p.text(valTxt + subTxt, A.x + A.w, base, G.label, valTxt === '--' ? t.dim : t.text, { font: 'bold', align: 'right' });
    });

    p.rect(B.x - G.gap / 2, G.top, 1.5, G.h, t.edge);

    p.text('SPEED GRAPH', B.x, G.top + G.small, G.small, t.sel, BOLD);
    drawTrace(p, t, {
        x: B.x, y: G.top + G.small * 1.8, w: B.w, h: G.h - G.small * 3.4,
        font: G.small, line: G.id8 ? 4 : 3,
    }, run, metric);

    p.rect(C.x - G.gap / 2, G.top, 1.5, G.h, t.edge);

    const tempVal = isNum(run.outsideF) ? U.text('°F', run.outsideF) + ' ' + U.name('°F') : '--';
    const spinVal = run.kind !== 'stand' ? '--' : (run.spin ? run.spin.peak + '% (' + run.spin.secs.toFixed(1) + 's)' : '--');
    const slopeVal = fmtSlope(run.slopeAll);
    const meta = [
        ['Road slope', slopeVal],
        ['Outside temp', tempVal],
        ['Wheelspin', spinVal],
        run.kind === 'brake'
            ? ['Peak braking', isNum(run.peakG) ? run.peakG.toFixed(2) + ' g' : '--']
            : ['Top speed', fmtSpeed(run.vmax, metric) + ' ' + U.name('mph')],
    ];
    const mStep = (G.h * 0.52) / meta.length;
    meta.forEach((m, i) => {
        const y = G.top + i * mStep, base = y + mStep * 0.66;
        if (i) p.rect(C.x, y, C.w, 1, t.edge);
        p.text(m[0], C.x, base, G.small, t.dim, SMALL);
        const maxW = C.w * 0.56, vw = p.width(m[1], G.small, BOLD);
        p.text(m[1], C.x + C.w, base, vw > maxW ? G.small * maxW / vw : G.small, m[1] === '--' ? t.dim : t.text, { font: 'bold', align: 'right' });
    });

    const shTop = G.top + G.h * 0.56;
    p.rect(C.x, shTop - G.small * 0.4, C.w, 1.5, t.edge);
    p.text('UPSHIFTS', C.x, shTop + G.small * 0.7, G.small, t.sel, BOLD);
    const shifts = run.shifts || [];
    if (!shifts.length) {
        p.text(run.kind === 'brake' ? '--' : 'None detected', C.x, shTop + G.small * 2.1, G.small, t.dim, SMALL);
    } else {
        const maxSh = G.id8 ? 4 : 3;
        const shStep = (G.top + G.h - (shTop + G.small * 1.1)) / maxSh;
        shifts.slice(0, maxSh).forEach((sh, i) => {
            const base = shTop + G.small * 1.1 + (i + 0.72) * shStep;
            const gLabel = sh.from && sh.to ? sh.from + '-' + sh.to : 'Shift ' + (i + 1);
            const rpmTxt = isNum(sh.rpm) ? sh.rpm + ' rpm' : '--';
            const spdTxt = isNum(sh.kmh) ? fmtSpeed(sh.kmh, metric) + ' ' + U.name('mph') : '';
            p.text(gLabel, C.x, base, G.small, t.text, BOLD);
            p.text([rpmTxt, spdTxt].filter(Boolean).join(' · '), C.x + C.w, base, G.small * 0.94, t.dim, { font: 'label', align: 'right' });
        });
    }
}

function timer(p, t, d, L, session, onUpdate) {
    const now = steady(), s = texts(d, session, now), G = layout(L);
    const st = session.store(), metric = d.units.metric;
    backdrop(p, t, L);

    if (selectedId !== null) {
        const found = st.runs.find((r) => r.id === selectedId);
        if (found) {
            drawDetail(p, t, d, L, G, found, session, onUpdate);
            return;
        }
        selectedId = null;
    }

    const A = G.left, B = G.mid, C = G.right;
    p.rect(B.x - G.gap / 2, G.top, 1.5, G.h, t.edge);
    p.rect(C.x - G.gap / 2, G.top, 1.5, G.h, t.edge);

    p.text('BEST TIMES', A.x, G.head, G.name, t.sel, { font: 'bold', spacing: 2 });
    if (s.rollout) p.text('1-FT', A.x + A.w, G.head, G.small, t.warn, { font: 'bold', align: 'right' });
    p.rect(A.x, G.head + G.name * 0.56, A.w, 2, t.edge);

    const bStep = G.h / s.bestRows.length;
    s.bestRows.forEach((r, i) => {
        const y = G.top + i * bStep, base = y + bStep * 0.64;
        if (i) p.rect(A.x, y, A.w, 1, t.edge);
        p.text(r[0], A.x, base, G.label, t.dim, SMALL);
        const noteW = r[2] ? p.width(' ' + r[2], G.small * 0.85, SMALL) : 0;
        if (r[2]) p.text(r[2], A.x + A.w, base, G.small * 0.85, t.dim, { font: 'label', align: 'right' });
        p.text(r[1], A.x + A.w - noteW, base, G.label, r[1] === '--' ? t.dim : t.text, { font: 'bold', align: 'right' });
    });

    // waiting to arm: the theme's color, as the other two titles; a state keeps its own color
    // (not in Fiona: its red is too close to the red of BRAKING, so it stays grey there)
    p.text(s.status, B.x, G.head, G.name, s.status === 'STOP TO ARM' && t.name !== 'Fiona' ? t.sel : toneColor(t, s.tone), { font: 'bold', spacing: 2 });
    p.text('Slope ' + s.standSlope, B.x + B.w, G.head, G.small, t.dim, { font: 'label', align: 'right' });
    p.rect(B.x, G.head + G.name * 0.56, B.w, 2, t.edge);

    const bigY = G.top + G.clock * 0.92;
    const cw = p.text(s.clock, B.x, bigY, G.clock, t.text, NUM);
    p.text('s', B.x + cw + G.unit * 0.35, bigY, G.unit * 1.2, t.dim, SMALL);

    const uw = p.width(' ' + s.speedUnit, G.unit, SMALL);
    p.text(s.speedUnit, B.x + B.w, bigY, G.unit, t.dim, { font: 'label', align: 'right' });
    p.text(s.speed, B.x + B.w - uw, bigY, G.speed, s.speed === '--' ? t.dim : t.text, { font: 'num', align: 'right' });

    const spTop = bigY + G.small * 1.1;
    p.rect(B.x, spTop - G.small * 0.45, B.w, 3, t.arc);
    const cols = 2, rowsN = Math.ceil(s.liveRows.length / cols);
    const cellW = (B.w - G.gap * 0.5) / cols, cellH = (G.top + G.h - spTop) / rowsN;
    s.liveRows.forEach((r, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const cx = B.x + col * (cellW + G.gap * 0.5), cy = spTop + row * cellH, base = cy + cellH * 0.66;
        if (row > 0) p.rect(cx, cy, cellW, 1, t.edge);
        p.text(r[0], cx, base, G.small, t.dim, SMALL);
        const val = r[1] + (r[2] ? r[2] : '');
        p.text(val, cx + cellW, base, G.label, r[1] === '--' ? t.dim : t.text, { font: 'bold', align: 'right' });
    });

    p.text('LAST RUNS', C.x, G.head, G.name, t.sel, { font: 'bold', spacing: 2 });
    if (st.runs.length && !d.demo) {
        const btnH = G.small * 1.65, btnY = G.head - btnH * 0.78;
        const lbl = s.armClear ? 'Confirm clear' : 'Clear all';
        const bw = p.width(lbl, G.small * 0.92, BOLD) + G.small * 1.5;
        button(p, t, C.x + C.w - bw, btnY, bw, btnH, lbl, G.small * 0.92, 'timer_clear_all', () => {
            if (steady() < confirmClearUntil) {
                confirmClearUntil = 0; pageOffset = 0; session.clearAll();
            } else {
                confirmClearUntil = steady() + 4500;
            }
            onUpdate();
        }, { tone: s.armClear ? 'crit' : '' });
    }
    p.rect(C.x, G.head + G.name * 0.56, C.w, 2, t.edge);

    const perPage = G.id8 ? 6 : 5;
    const maxOff = Math.max(0, st.runs.length - perPage);
    if (pageOffset > maxOff) pageOffset = maxOff;
    if (!st.runs.length) {
        p.text('No runs yet', C.x, G.top + G.label * 1.5, G.label, t.dim, SMALL);
        p.text('Stop, wait for READY, then go.', C.x, G.top + G.label * 3.0, G.small, t.dim, SMALL);
    } else {
        const hasPager = st.runs.length > perPage;
        const listH = hasPager ? G.h - G.small * 2.1 : G.h;
        const rStep = listH / perPage;
        st.runs.slice(pageOffset, pageOffset + perPage).forEach((run, i) => {
            const ry = G.top + i * rStep, base = ry + rStep * 0.62;
            if (i) p.rect(C.x, ry, C.w, 1, t.edge);
            const sum = summaryOf(run, metric);
            const tag = run.demo ? ' DEMO' : run.downhill ? ' downhill' : run.rollout ? ' 1-ft' : '';
            p.text(sum[0] + tag, C.x, base, G.small, run.downhill ? t.warn : t.text, BOLD);
            p.text(sum[1], C.x + C.w, base, G.small, t.text, { font: 'label', align: 'right' });
            p.target(C.x, ry, C.w, rStep, () => {
                selectedId = run.id; confirmDelUntil = 0; onUpdate();
            }, 'timer_run_' + run.id, 6);
        });
        if (hasPager) {
            const py = G.top + listH + G.small * 0.25, ph = G.small * 1.65, pw = (C.w - 16) / 2;
            if (pageOffset > 0) {
                button(p, t, C.x, py, pw, ph, 'Newer', G.small * 0.9, 'timer_prev_pg', () => {
                    pageOffset = Math.max(0, pageOffset - perPage); onUpdate();
                });
            }
            if (pageOffset + perPage < st.runs.length) {
                button(p, t, C.x + pw + 16, py, pw, ph, 'Older', G.small * 0.9, 'timer_next_pg', () => {
                    pageOffset = Math.min(maxOff, pageOffset + perPage); onUpdate();
                });
            }
        }
    }

    if (d.demo) {
        if (L.id8) demoTag(p, t, B.x + B.w * 0.5, G.head, 28, 'center');
        else demoTag(p, t, A.x, 52, 28);
    }
}

module.exports = { timer, texts, layout };
