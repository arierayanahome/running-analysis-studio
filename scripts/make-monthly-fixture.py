#!/usr/bin/env python3
"""Fixture SINTETIS 6 bulan (Jun–Nov 2026) untuk e2e perkembangan bulanan (tahap 5E). Bukan data pribadi.

Jun–Sep: Sen 6 km, Rab 6 km, Sab 10 km @ 7:00/km, HR 150.  Okt: pace 6:50, HR 148.
Nov: volume naik tajam (Sen 10, Rab 10, Sab 16 km) @ 6:40, HR 146 → lonjakan volume & long run,
aerobic base membaik, jarak ±10 km lebih cepat dengan HR lebih rendah.
Jalankan: python3 -I scripts/make-monthly-fixture.py
"""
import csv, io, os
from datetime import datetime, timedelta, timezone

OUT = os.path.join(os.path.dirname(__file__), '..', 'tests', 'fixtures', 'strava', 'monthly-6m.csv')
HEADER = ['Activity ID', 'Activity Date', 'Activity Name', 'Activity Type', 'Activity Description', 'Elapsed Time', 'Distance',
          'Max Heart Rate', 'Relative Effort', 'Commute', 'Activity Private Note', 'Activity Gear', 'Filename', 'Athlete Weight',
          'Bike Weight', 'Elapsed Time', 'Moving Time', 'Distance', 'Max Speed', 'Average Speed', 'Elevation Gain', 'Elevation Loss',
          'Max Heart Rate', 'Average Heart Rate', 'Calories']

def fmt(dt):
    h = dt.hour % 12 or 12
    return f"{dt.strftime('%b')} {dt.day}, {dt.year}, {h}:{dt.minute:02d}:{dt.second:02d} {'AM' if dt.hour < 12 else 'PM'}"

rows, aid = [], 16000000000
d = datetime(2026, 6, 1, 0, 30, tzinfo=timezone.utc)  # 07:30 WIB
while d < datetime(2026, 12, 1, tzinfo=timezone.utc):
    wd, m = d.weekday(), d.month
    if wd in (0, 2, 5):
        if m == 11:
            km, pace, hr = (16 if wd == 5 else 10), 400, 146
        elif m == 10:
            km, pace, hr = (10 if wd == 5 else 6), 410, 148
        else:
            km, pace, hr = (10 if wd == 5 else 6), 420, 150
        if wd == 5:
            pace += 10
        aid += 1
        moving = km * pace
        rows.append([str(aid), fmt(d), f'Lari bulanan {d.date()}', 'Run', '', str(int(moving * 1.05)), f'{km:.2f}', '170', '', 'false', '', '',
                     f'activities/{aid}.fit.gz', '', '', f'{moving * 1.05:.1f}', f'{moving:.1f}', f'{km * 1000:.1f}', '4.5',
                     f'{km * 1000 / moving:.3f}', '20.0', '20.0', '170.0', f'{hr}.0', '500'])
    d += timedelta(days=1)

buf = io.StringIO()
w = csv.writer(buf, lineterminator='\n')
w.writerow(HEADER)
w.writerows(rows)
open(OUT, 'w').write(buf.getvalue())
print(f'{len(rows)} lari → {OUT}')
