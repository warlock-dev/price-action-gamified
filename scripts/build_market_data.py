#!/usr/bin/env python3
"""Clean the raw NSE index CSVs and pack them for the web app.

Usage:  pip install pandas numpy
        python3 scripts/build_market_data.py <folder with "NIFTY 50_minute.csv" etc.>

Output: public/data/<slug>/<tf>.pab, public/data/manifest.json, public/data/cleaning-report.json
.pab = gzip of: int32 count, then int32 columns (little-endian):
       minute delta, open - prev close, high - open, open - low, close - open (prices x100).
Source timestamps are naive IST. Volume is 0 in every source row, so it is not stored.
"""
import glob, gzip, json, os, re, sys
import numpy as np
import pandas as pd

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
C = ['open', 'high', 'low', 'close']
TF = {'minute': '1m', '5minute': '5m', '15minute': '15m', '30minute': '30m', '60minute': '1H', 'day': '1D'}
# Diwali Muhurat evenings (genuine sessions outside market hours)
MUHURAT = ['2015-11-11', '2016-10-30', '2017-10-19', '2018-11-07', '2019-10-27', '2020-11-14',
           '2021-11-04', '2022-10-24', '2023-11-12', '2024-11-01']
# NSE outage day: trading was extended to 17:00
EXTENDED = '2021-02-24'
# Intraday rows that belong to a different instrument / price scale than that index's daily file
WRONG_SERIES = {
    'NIFTY COMMODITIES': [('2015-11-10', '2018-07-23')],
    'NIFTY 200': [('2019-07-02', '2019-07-02')],   # identical to NIFTY BANK rows
    'NIFTY 500': [('2015-11-09', '2015-11-09')],
    'NIFTY CPSE': [('2015-11-09', '2015-11-09')],
    'NIFTY GS COMPSITE': [('2015-11-09', '2015-11-20'), ('2022-09-12', '2022-09-12')],
}

def bump(rep, key, n):
    if n:
        rep[key] = rep.get(key, 0) + int(n)

def read(sym, src_tf):
    d = pd.read_csv(os.path.join(SRC, f'{sym}_{src_tf}.csv'))
    d['date'] = pd.to_datetime(d['date'])
    return d.dropna(subset=['date'] + C)

def fix_ohlc(d, rep):
    hi = d[C].max(axis=1)
    lo = d[C].min(axis=1)
    bump(rep, 'high_low_repaired', ((d.high < hi) | (d.low > lo)).sum())
    return d.assign(high=hi, low=lo)

def clean_intraday(sym, d, rep):
    bump(rep, 'seconds_snapped', (d.date.dt.second != 0).sum())
    d = d.assign(date=d.date.dt.floor('min')).sort_values('date', kind='stable')
    n = len(d)
    d = d.groupby('date', as_index=False).agg(open=('open', 'first'), high=('high', 'max'),
                                              low=('low', 'min'), close=('close', 'last'))
    bump(rep, 'duplicate_minutes_merged', n - len(d))
    day = d.date.dt.strftime('%Y-%m-%d')
    mins = d.date.dt.hour * 60 + d.date.dt.minute
    late = (mins >= 930) & ~day.isin(MUHURAT) & ~((day == EXTENDED) & (mins < 1020))
    early = mins < 555
    bump(rep, 'after_hours_rows_removed', (late | early).sum())
    d, day = d[~(late | early)], day[~(late | early)]
    wrong = pd.Series(False, index=d.index)
    for a, b in WRONG_SERIES.get(sym, []):
        wrong |= (day >= a) & (day <= b)
    bump(rep, 'wrong_instrument_rows_removed', wrong.sum())
    return fix_ohlc(d[~wrong], rep)

def clean_daily(sym, d, ref, rep):
    """One row per date. Midnight rows are canonical; stray timestamped rows fill gaps."""
    d = d.assign(mid=d.date == d.date.dt.normalize(), date=d.date.dt.normalize()).reset_index(drop=True)
    # Stray rows are wrong if they contradict the same date's midnight row, or fall in a known wrong-series range
    base = d[d.mid].drop_duplicates('date').set_index('date').close
    bad = ~d.mid & ((d.close / d.date.map(base) - 1).abs() > 0.10)
    for x, y in WRONG_SERIES.get(sym, []):
        bad |= ~d.mid & (d.date >= x) & (d.date <= y)
    bump(rep, 'wrong_instrument_rows_removed', bad.sum())
    d = d[~bad]
    j = d[['date']].join(ref, on='date')
    d['err'] = ((d.high - j.high).abs() + (d.low - j.low).abs() + (d.close - j.close).abs()).fillna(0)
    n = len(d)
    d = d.sort_values(['date', 'mid', 'err'], ascending=[True, False, True], kind='stable').drop_duplicates('date')
    bump(rep, 'duplicate_days_removed', n - len(d))
    return fix_ohlc(d[['date'] + C], rep)

def make_45m(d):
    """Session-anchored 45m bars (09:15, 10:00, ...). Evening sessions anchor on their first bar."""
    day = d.date.dt.normalize()
    first = d.groupby(day).date.transform('min')
    anchor = (day + pd.Timedelta(minutes=555)).where(first < day + pd.Timedelta(hours=17), first)
    step = pd.Timedelta(minutes=45)
    key = anchor + ((d.date - anchor) // step) * step
    return d.groupby(key).agg(open=('open', 'first'), high=('high', 'max'), low=('low', 'min'),
                              close=('close', 'last')).rename_axis('date').reset_index()

def pack(d, path, daily):
    t = d.date.values.astype('datetime64[m]').astype(np.int64)
    if not daily:
        t = t - 330  # IST -> UTC
    p = np.rint(d[C].values * 100).astype(np.int64)
    o, h, l, c = p.T
    cols = [np.diff(t, prepend=0), o - np.concatenate(([0], c[:-1])), h - o, o - l, c - o]
    raw = np.int32(len(d)).astype('<i4').tobytes() + b''.join(x.astype('<i4').tobytes() for x in cols)
    with open(path, 'wb') as f:
        f.write(gzip.compress(raw, 9, mtime=0))

manifest, report = [], {}
symbols = sorted({os.path.basename(f).rsplit('_', 1)[0] for f in glob.glob(os.path.join(SRC, '*.csv'))})
for sym in symbols:
    slug = re.sub(r'[^a-z0-9]+', '-', sym.lower()).strip('-')
    os.makedirs(os.path.join(OUT, slug), exist_ok=True)
    reps, frames = {}, {}
    for src_tf, tf in TF.items():
        if src_tf == 'day':
            continue
        reps[tf] = {}
        frames[tf] = clean_intraday(sym, read(sym, src_tf), reps[tf])
    f15 = frames['15m']
    ref = f15.groupby(f15.date.dt.normalize()).agg(high=('high', 'max'), low=('low', 'min'), close=('close', 'last'))
    reps['1D'] = {}
    frames['1D'] = clean_daily(sym, read(sym, 'day'), ref, reps['1D'])
    frames['45m'] = make_45m(f15)
    info = {}
    for tf in ['1m', '5m', '15m', '30m', '45m', '1H', '1D']:
        d = frames[tf]
        pack(d, os.path.join(OUT, slug, f'{tf}.pab'), tf == '1D')
        info[tf] = {'bars': len(d), 'from': str(d.date.iloc[0])[:10], 'to': str(d.date.iloc[-1])[:10]}
    manifest.append({'id': f'lib_{slug}', 'slug': slug, 'symbol': sym, 'timeframes': info})
    report[sym] = {k: v for k, v in reps.items() if v}
    print(sym, {k: v['bars'] for k, v in info.items()}, flush=True)

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
json.dump(report, open(os.path.join(OUT, 'cleaning-report.json'), 'w'), indent=1)
