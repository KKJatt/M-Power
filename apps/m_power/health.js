'use strict';
/**
 * health.js - the Health page: Service requirements on the left, Fault codes & Fault Detail on the right.
 */
const { backdrop, demoTag } = require('./backdrop');
const { commas } = require('./units');
const { isNum, toneColor, when, fitLine, button } = require('./common');

const SMALL = { font: 'label' }, BOLD = { font: 'bold' };
const DISCLAIMER = 'Descriptions can differ by car. Confirm before buying parts.';

let selectedFaultKey = null;
let faultOffset = 0;
let svcOffset = 0;

function fmtSeen(at, odoMi, U) {
    if (!isNum(at)) return '--';
    const dt = when(at, U.metric);
    if (!isNum(odoMi)) return dt + '  ·  -- ' + U.name('mi');
    const dist = Math.round(U.of('mi', odoMi));
    return dt + '  ·  ' + commas(String(dist)) + ' ' + U.name('mi');
}

function wrapText(p, text, size, maxW, opts) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return ['--'];
    const lines = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
        const next = cur + ' ' + words[i];
        if (p.width(next, size, opts) <= maxW) cur = next;
        else { lines.push(cur); cur = words[i]; }
    }
    lines.push(cur);
    return lines;
}

function texts(d, hs) {
    const svc = hs.serviceList();
    const fv = hs.faultView();
    return {
        ver: hs.ver, demo: !!d.demo, metric: d.units.metric,
        scanning: hs.scanning, replies: hs.scanReplies, err: hs.error(), silent: hs.serviceSilent(),
        why: hs.cannotReadReason(),
        svcCount: svc ? svc.length : -1,
        svcFirst: svc && svc[0] ? svc[0].name + '|' + svc[0].way + '|' + svc[0].date + '|' + svc[0].status : '',
        faultSummary: fv ? fv.summary : '',
        vitalWarn: fv ? fv.vitalWarn : '',
        faultCount: fv ? fv.faults.length : 0,
        sel: selectedFaultKey, fOff: faultOffset, sOff: svcOffset,
    };
}

function layout(L) {
    if (L.id8) {
        const tall = L.h > 800, top = tall ? 146 : 84;
        const x0 = 56, gap = 72, leftW = 1040, rightX = x0 + leftW + gap, rightW = L.w - rightX - 56;
        return {
            id8: true, tall, top, head: tall ? 114 : 60, h: L.h - top - (tall ? 36 : 14), gap,
            left: { x: x0, w: leftW }, right: { x: rightX, w: rightW },
            name: 28, label: 28, small: 22, tiny: 19,
        };
    }
    const k = Math.min(1, L.h / 636), x0 = L.left + 24, w = L.w - x0 - 24, gap = 36;
    const leftW = Math.round(w * 0.39), rightX = x0 + leftW + gap, rightW = w - leftW - gap;
    return {
        id8: false, tall: false, top: 126 * k, head: 108 * k, h: L.h - 140 * k, gap,
        left: { x: x0, w: leftW }, right: { x: rightX, w: rightW },
        name: 22 * k, label: 20 * k, small: 17 * k, tiny: 15 * k,
    };
}

function drawFaultDetail(p, t, d, G, f, onUpdate) {
    const U = d.units;
    const fullX = G.left.x, fullW = G.right.x + G.right.w - G.left.x;
    const btnH = G.name * 1.65, btnY = G.head - btnH * 0.76;
    const backW = p.width('Back', G.small, BOLD) + G.small * 2.2;
    button(p, t, fullX, btnY, backW, btnH, 'Back', G.small, 'health_back', () => {
        selectedFaultKey = null; onUpdate();
    });

    p.text(f.unitName + '   ·   Code ' + f.code, fullX + backW + 24, G.head, G.name, t.text, BOLD);
    p.text(f.stateLabel.toUpperCase() + (f.demo ? '  ·  DEMO' : ''), fullX + fullW, G.head, G.label, toneColor(t, f.tone), { font: 'bold', align: 'right' });
    p.rect(fullX, G.head + G.name * 0.56, fullW, 2, t.edge);

    let y = G.top + G.name * 1.25;
    p.text(f.short, fullX, y, G.name * 1.15, f.hasDesc ? t.text : t.dim, BOLD);
    y += G.label * 1.45;

    wrapText(p, f.detail, G.label, fullW, SMALL).slice(0, 3).forEach((ln) => {
        p.text(ln, fullX, y, G.label, f.hasDesc ? t.text : t.dim, SMALL);
        y += G.label * 1.3;
    });

    y += G.small * 0.4;
    p.rect(fullX, y, fullW, 1.5, t.edge);
    y += G.label * 1.3;

    const histRows = [
        ['Status', f.stateLabel],
        ['Control unit', f.unitName],
        ['Fault code', f.code],
        ['First seen', fmtSeen(f.firstAt, f.firstOdoMi, U)],
        ['Last seen', fmtSeen(f.lastAt, f.lastOdoMi, U)],
        ['Gone', f.goneAt ? fmtSeen(f.goneAt, f.goneOdoMi, U) : (f.notRead ? 'Not read' : 'Still present')],
    ];

    const colW = (fullW - G.gap) / 2;
    const rowH = Math.min(G.label * 2.1, (G.top + G.h - G.small * 1.8 - y) / 3);
    histRows.forEach((r, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const rx = fullX + col * (colW + G.gap), ry = y + row * rowH;
        if (row > 0) p.rect(rx, ry - rowH * 0.28, colW, 1, t.edge);
        p.text(r[0], rx, ry + rowH * 0.35, G.small, t.dim, SMALL);
        p.text(fitLine(p, r[1], G.small, colW * 0.68, BOLD), rx + colW, ry + rowH * 0.35, G.small, t.text, { font: 'bold', align: 'right' });
    });

    p.text(DISCLAIMER, fullX, G.top + G.h - 4, G.small, t.warn, SMALL);
}

function health(p, t, d, L, hs, onUpdate) {
    const G = layout(L), A = G.left, B = G.right;
    const fv = hs.faultView();
    backdrop(p, t, L);

    if (selectedFaultKey && fv && fv.faults) {
        const found = fv.faults.find((x) => x.key === selectedFaultKey);
        if (found) {
            drawFaultDetail(p, t, d, G, found, onUpdate);
            return;
        }
        selectedFaultKey = null;
    }

    p.rect(B.x - G.gap / 2, G.top, 1.5, G.h, t.edge);

    p.text('SERVICE', A.x, G.head, G.name, t.text, { font: 'bold', spacing: 2 });
    const svc = hs.serviceList();
    if (svc && svc.length) {
        const dueNow = svc.filter((i) => i.rank === 0).length;
        const dueSoon = svc.filter((i) => i.rank === 1).length;
        const badge = dueNow ? dueNow + ' due now' : dueSoon ? dueSoon + ' due soon' : 'All OK';
        const bTone = dueNow ? 'crit' : dueSoon ? 'warn' : 'ok';
        p.text(badge, A.x + A.w, G.head, G.small, toneColor(t, bTone), { font: 'bold', align: 'right' });
    }
    p.rect(A.x, G.head + G.name * 0.56, A.w, 2, t.edge);

    if (!svc) {
        p.text(hs.serviceSilent() ? 'The car sends no service list.' : 'Waiting for the service list...', A.x, G.top + G.label * 1.6, G.label, t.dim, SMALL);
    } else if (!svc.length) {
        p.text('--', A.x, G.top + G.label * 1.6, G.label, t.dim, SMALL);
    } else {
        const perSvc = G.id8 ? 6 : 5;
        const maxS = Math.max(0, svc.length - perSvc);
        if (svcOffset > maxS) svcOffset = maxS;
        const hasSPager = svc.length > perSvc;
        const listH = hasSPager ? G.h - G.small * 2.1 : G.h;
        const step = listH / perSvc;
        svc.slice(svcOffset, svcOffset + perSvc).forEach((it, i) => {
            const ry = G.top + i * step, mid1 = ry + step * 0.44, mid2 = ry + step * 0.82;
            if (i) p.rect(A.x, ry, A.w, 1, t.edge);
            const col = toneColor(t, it.tone);
            p.rect(A.x, ry + step * 0.18, 5, step * 0.64, col);
            p.text(fitLine(p, it.name, G.label, A.w * 0.65, BOLD), A.x + 16, mid1, G.label, t.text, BOLD);
            p.text(it.status, A.x + A.w, mid1, G.small, col, { font: 'bold', align: 'right' });
            const way = it.mi === undefined ? it.way : commas(String(Math.round(d.units.of('mi', it.mi)))) + ' ' + d.units.name('mi');
            const sub = 'Distance: ' + (way || '--') + '   ·   Due: ' + it.date;
            p.text(fitLine(p, sub, G.small, A.w - 16, SMALL), A.x + 16, mid2, G.small, t.dim, SMALL);
        });
        if (hasSPager) {
            const py = G.top + listH + G.small * 0.25, ph = G.small * 1.6, pw = (A.w - 16) / 2;
            if (svcOffset > 0) button(p, t, A.x, py, pw, ph, 'Previous', G.tiny, 'svc_prev', () => { svcOffset = Math.max(0, svcOffset - perSvc); onUpdate(); });
            if (svcOffset + perSvc < svc.length) button(p, t, A.x + pw + 16, py, pw, ph, 'More', G.tiny, 'svc_next', () => { svcOffset = Math.min(maxS, svcOffset + perSvc); onUpdate(); });
        }
    }

    p.text('FAULT CODES', B.x, G.head, G.name, t.text, { font: 'bold', spacing: 2 });
    const blockReason = hs.cannotReadReason();
    const btnLabel = hs.scanning ? ('Reading... (' + hs.scanReplies + ')') : 'Read codes';
    const btnH = G.name * 1.62, btnW = p.width(btnLabel, G.small, BOLD) + G.small * 2.2;
    const btnX = B.x + B.w - btnW, btnY = G.head - btnH * 0.76;
    button(p, t, btnX, btnY, btnW, btnH, btnLabel, G.small, 'health_read_codes', () => {
        hs.readCodes();
    }, { tone: !blockReason ? 'ok' : '', off: !!blockReason });
    p.rect(B.x, G.head + G.name * 0.56, B.w, 2, t.edge);

    let sumY = G.top + G.small * 1.15;
    const err = hs.error();
    if (err) {
        p.text(fitLine(p, err, G.small, B.w, BOLD), B.x, sumY, G.small, t.warn, BOLD);
    } else if (fv) {
        p.text(fv.summary, B.x, sumY, G.small, fv.complete ? t.text : t.warn, BOLD);
    } else {
        const hint = blockReason && !hs.scanning ? blockReason : 'Tap Read codes to check every control unit.';
        p.text(hint, B.x, sumY, G.small, t.dim, SMALL);
    }

    if (fv && fv.vitalWarn) {
        sumY += G.small * 1.25;
        p.text(fitLine(p, fv.vitalWarn, G.tiny, B.w, SMALL), B.x, sumY, G.tiny, t.warn, SMALL);
    }

    const listTop = sumY + G.small * 0.65;
    p.rect(B.x, listTop, B.w, 1.5, t.edge);

    const faults = fv ? fv.faults : [];
    const availH = G.top + G.h - (listTop + 6);
    const perFaults = G.id8 ? 5 : 4;
    const maxF = Math.max(0, faults.length - perFaults);
    if (faultOffset > maxF) faultOffset = maxF;

    if (!fv) {
        p.text('Nothing is asked until you tap it.', B.x, listTop + G.label * 1.8, G.label, t.dim, SMALL);
        p.text('It only reads.', B.x, listTop + G.label * 3.2, G.small, t.dim, SMALL);
    } else if (!faults.length) {
        const msg = fv.complete ? 'No faults reported by any control unit.' : 'No faults in the units that answered (read incomplete).';
        p.text(msg, B.x, listTop + G.label * 1.8, G.label, fv.complete ? (t.ok || t.text) : t.warn, BOLD);
    } else {
        const hasFPager = faults.length > perFaults;
        const rowsH = hasFPager ? availH - G.small * 2.0 : availH;
        const rStep = rowsH / perFaults;

        faults.slice(faultOffset, faultOffset + perFaults).forEach((f, i) => {
            const ry = listTop + 4 + i * rStep;
            const line1Y = ry + rStep * 0.42, line2Y = ry + rStep * 0.80;
            if (i) p.rect(B.x, ry, B.w, 1, t.edge);

            const stCol = toneColor(t, f.tone);
            p.rect(B.x, ry + rStep * 0.16, 5, rStep * 0.68, stCol);

            const rightTag = f.unitShort + ' · ' + f.code + ' · ' + f.stateLabel;
            const rightW = p.width(rightTag, G.tiny, BOLD);
            p.text(rightTag, B.x + B.w, line1Y, G.tiny, stCol, { font: 'bold', align: 'right' });
            p.text(fitLine(p, f.short, G.label, B.w - rightW - 28, BOLD), B.x + 16, line1Y, G.label, f.hasDesc ? t.text : t.dim, BOLD);

            const plain = f.hasDesc ? f.detail : (f.unitName + ' · Code ' + f.code + ' · No description');
            p.text(fitLine(p, plain, G.tiny, B.w - 20, SMALL), B.x + 16, line2Y, G.tiny, t.dim, SMALL);

            p.target(B.x, ry, B.w, rStep, () => {
                selectedFaultKey = f.key;
                onUpdate();
            }, 'fault_row_' + f.key, 6);
        });

        if (hasFPager) {
            const py = listTop + 4 + rowsH + G.small * 0.2, ph = G.small * 1.55, pw = (B.w - 16) / 2;
            if (faultOffset > 0) {
                button(p, t, B.x, py, pw, ph, 'Previous', G.tiny, 'fault_prev', () => {
                    faultOffset = Math.max(0, faultOffset - perFaults); onUpdate();
                });
            }
            if (faultOffset + perFaults < faults.length) {
                button(p, t, B.x + pw + 16, py, pw, ph, 'More (' + (faultOffset + perFaults + 1) + '-' + faults.length + ')', G.tiny, 'fault_next', () => {
                    faultOffset = Math.min(maxF, faultOffset + perFaults); onUpdate();
                });
            }
        }
    }

    if (d.demo) {
        if (L.id8) demoTag(p, t, A.x + A.w * 0.55, G.head, 28, 'center');
        else demoTag(p, t, A.x, 52, 28);
    }
}

module.exports = { health, texts, layout, DISCLAIMER };
