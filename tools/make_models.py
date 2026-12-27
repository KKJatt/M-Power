#!/usr/bin/env python3
"""make_models.py - makes apps/m_power/models.json, the car table, from NHTSA's own VIN data (vPIC).

    python3 -I tools/make_models.py <vpic.lite.db> apps/m_power/models.json

The database is NHTSA's vPIC as SQLite (the npm package @cardog/corgi 2.0.4 carries it, data of 2026-04-01; NHTSA offers
the same download at vpic.nhtsa.dot.gov). Every model code, model name and horsepower below comes from it. Three things
it does not say are added here, each from the source named beside it in docs/SOURCES.md: the chassis code of the M cars,
the gearbox of the M cars that came with only one, and the fuel tank of the G80 M3. Nothing else is filled in."""
import collections, itertools, json, re, sqlite3, sys

WMIS = ['WBA', 'WBS', 'WBX', 'WBY', '5UX', '5YM', '3MW', '3MF']     # BMW cars, not motorcycles
FROM = 2019                                                         # the first cars with iDrive 7
db = sqlite3.connect(sys.argv[1])
names = {t: dict(db.execute('select Id,Name from ' + t)) for t in ('Model', 'BodyStyle', 'DriveType')}


def expand(key):
    """'[2-4]3AY0' -> 23AY0, 33AY0, 43AY0; a key shorter than 5 leaves the rest open ('?')"""
    out, i = [], 0
    while i < len(key):
        if key[i] == '[':
            j = key.index(']', i)
            s, cls, k = key[i + 1:j], [], 0
            while k < len(s):
                if k + 2 < len(s) and s[k + 1] == '-':
                    cls += [chr(c) for c in range(ord(s[k]), ord(s[k + 2]) + 1)]
                    k += 3
                else:
                    cls.append(s[k])
                    k += 1
            out.append(cls)
            i = j + 1
        else:
            out.append(['?' if key[i] == '*' else key[i]])
            i += 1
    out = (out + [['?']] * 5)[:5]
    return [''.join(p) for p in itertools.product(*out)]


data = collections.defaultdict(dict)        # (wmi, year) -> code -> facts
for wmi in WMIS:
    for yf, yt, sid in db.execute('select ws.YearFrom,ws.YearTo,ws.VinSchemaId from Wmi w join Wmi_VinSchema ws on ws.WmiId=w.Id where w.Wmi=?', (wmi,)):
        if (yt or 9999) < FROM or (yt or 9999) - yf > 1 and yt:       # (the long spans hold no models)
            continue
        rows = collections.defaultdict(dict)
        for k, e, a in db.execute('select Keys,ElementId,AttributeId from Pattern where VinSchemaId=? and ElementId in (5,15,28,38,71)', (sid,)):
            rows[k.split('|')[0]][e] = a
        # exact codes first: a row for several codes at once only fills what those leave out
        for k in sorted(rows, key=lambda q: ('[' in q or '*' in q, q)):
            r = rows[k]
            for code in expand(k):
                for y in ([yf] if yt else [yf, yf + 1]):
                    f = data[(wmi, y)].setdefault(code, {})
                    wide = '[' in k or '*' in k
                    for e, n in ((28, 'model'), (38, 'trim'), (5, 'body'), (15, 'drive'), (71, 'hp')):
                        if e in r and n not in f:
                            v = r[e]
                            v = names['Model'][int(v)] if e == 28 else names['BodyStyle'][int(v)] if e == 5 else names['DriveType'][int(v)] if e == 15 else v
                            f[n] = v
                            if wide:
                                f.setdefault('wide', set()).add(n)

M_X = {'X3': 'F97', 'X4': 'F98', 'X5': 'F95', 'X6': 'F96'}


def describe(wmi, year, code, f, same):
    """-> [title, hp, gearbox 'M' / 'A' / '', chassis] or None"""
    m, t = f.get('model'), re.sub(r'\s+', ' ', f.get('trim') or '').strip()
    body = (f.get('body') or '').lower()
    hp = round(float(f['hp'])) if f.get('hp') else 0
    # horsepower from a row for several codes at once (2024: every M3 got the CS's): the same code a year before or after
    if 'hp' in f.get('wide', ()):
        hp = next((round(float(same[y][code]['hp'])) for y in (year - 1, year + 1) if code in same.get(y, {}) and same[y][code].get('hp') and 'hp' not in same[y][code].get('wide', ())), hp)
    if not m:
        q = re.match(r'(M?\d{3}[ie]L?|M[2-8]|X[1-7]|iX\d?|i[3-8]|Z4)\b', t)
        if not q:
            return None
        m = q.group(1)
    comp = bool(re.search(r'comp|\bCS', t, re.I))
    if wmi == '5YM' and m in M_X:
        return [m + ' M', hp, 'A', M_X[m]]
    if m == 'XM':
        return ['XM', hp, 'A', 'G09']
    if m in ('M3', 'M4') and year >= 2021:
        ch = 'G80' if m == 'M3' else 'G83' if 'convert' in body else 'G82' if 'coupe' in body else ''
        # the plain M3 and M4 (473 hp) came as manuals only, the Competition and CS as automatics only
        return [m, hp, 'A' if comp else 'M' if hp == 473 else '', ch]
    if m == 'M2':
        return ['M2', hp, '', 'F87' if code.startswith(('2U7', '1J3')) else 'G87']
    if m == 'M5':
        return ['M5', hp, 'A', ('G99' if 'wagon' in body or 'touring' in t.lower() else 'G90') if year >= 2025 else 'F90']
    if m == 'M8':
        return ['M8', hp, 'A', 'F93' if 'gran' in t.lower() or 'sedan' in body else 'F91' if 'convert' in body else 'F92' if 'coupe' in body else '']
    if m in ('X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'Z4', 'iX'):
        q = re.search(r'[sx]Drive ?\d+[ie]?L?|\bM\d\d[ie]?|ALPINA XB7', t)
        return [m + (' ' + q.group(0) if q else ''), hp, '', '']
    if m == '340i' and hp == 382:
        return ['3 Series', hp, '', '']             # (its power is the M340i's, its name isn't: the series is safe)
    return [m, hp, '', '']


out, count = {}, 0
for (wmi, year) in sorted(data):
    same = {y: data[(w, y)] for (w, y) in data if w == wmi}
    t = {}
    for code, f in sorted(data[(wmi, year)].items()):
        d = describe(wmi, year, code, f, same)
        if d:
            t[code] = d
            count += 1
    if t:
        out.setdefault(wmi, {})[str(year)] = t
with open(sys.argv[2], 'w', newline='\n') as f:
    f.write('{"source":"NHTSA vPIC, data of 2026-04-01",\n"cars":{\n' + ',\n'.join('"%s":{\n%s}' % (w, ',\n'.join('"%s":%s' % (y, json.dumps(t, separators=(',', ':'))) for y, t in ys.items())) for w, ys in out.items()) + '\n}}\n')
print(count, 'codes')
