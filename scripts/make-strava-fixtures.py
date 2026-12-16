#!/usr/bin/env python3
"""Fixture SINTETIS arsip Strava (bukan data pribadi) untuk unit & e2e test Phase 7.

Header mengikuti pola activities.csv Strava: kolom "Elapsed Time", "Distance" & "Max Heart Rate"
muncul dua kali (bagian kedua: detik/meter). Tanggal UTC berformat "Dec 13, 2026, 5:30:11 AM".
Jalankan: python3 -I scripts/make-strava-fixtures.py
"""
import csv, io, os, zipfile
from datetime import datetime, timedelta, timezone

OUT = os.path.join(os.path.dirname(__file__), '..', 'tests', 'fixtures', 'strava')
os.makedirs(OUT, exist_ok=True)
HEADER = ['Activity ID', 'Activity Date', 'Activity Name', 'Activity Type', 'Activity Description', 'Elapsed Time', 'Distance',
          'Max Heart Rate', 'Relative Effort', 'Commute', 'Activity Private Note', 'Activity Gear', 'Filename', 'Athlete Weight',
          'Bike Weight', 'Elapsed Time', 'Moving Time', 'Distance', 'Max Speed', 'Average Speed', 'Elevation Gain', 'Elevation Loss',
          'Max Heart Rate', 'Average Heart Rate', 'Calories']

def fmt(dt):
    h = dt.hour % 12 or 12
    return f"{dt.strftime('%b')} {dt.day}, {dt.year}, {h}:{dt.minute:02d}:{dt.second:02d} {'AM' if dt.hour < 12 else 'PM'}"

def row(aid, dt, name, typ, km, moving, hr=None, maxhr=None, desc='', elev=20.0):
    m = km * 1000
    return [str(aid), fmt(dt), name, typ, desc, str(int(moving * 1.05)), f'{km:.2f}', '' if maxhr is None else f'{maxhr}', '', 'false', '', '',
            f'activities/{aid}.fit.gz', '', '', f'{moving * 1.05:.1f}', f'{moving:.1f}', f'{m:.1f}', '4.5', f'{m / moving:.3f}', f'{elev}', f'{elev}',
            '' if maxhr is None else f'{maxhr}.0', '' if hr is None else f'{hr}.0', '500']

# 10 minggu latihan berakhir 2026-12-14 (Senin) — tanggal tetap agar test deterministik.
end = datetime(2026, 12, 14, 22, 30, tzinfo=timezone.utc)  # 05:30 WIB 15 Des
rows, aid = [], 15000000000
for w in range(10):
    for d, (km, pace) in enumerate([(6, 360), (8, 345), (5, 330), (12 + w * 0.5, 375)]):
        dt = end - timedelta(weeks=9 - w, days=6 - d * 2)
        aid += 1
        rows.append(row(aid, dt, f'Lari pagi {w}-{d}', 'Run', km, km * pace, hr=148, maxhr=170))
aid += 1
rows.append(row(aid, end - timedelta(days=3), 'Trail sore', 'Trail Run', 10.0, 4200, desc='naik "bukit",\nturun lagi'))
aid += 1
rows.append(row(aid, end - timedelta(days=2), 'Gowes', 'Ride', 40.0, 5400, hr=130, maxhr=160))
aid += 1
rows.append(row(aid, end - timedelta(days=1), 'Angkat beban', 'Weight Training', 0.0, 2400))
bad = row(aid + 1, end, 'Tanggal rusak', 'Run', 5.0, 1500)
bad[1] = 'kemarin pagi'
rows.append(bad)

buf = io.StringIO()
w = csv.writer(buf, lineterminator='\n')
w.writerow(HEADER)
w.writerows(rows)
text = buf.getvalue()
open(os.path.join(OUT, 'activities.csv'), 'w', encoding='utf-8').write(text)

with zipfile.ZipFile(os.path.join(OUT, 'strava-export.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('profile.csv', 'Athlete ID\n1\n')
    z.writestr('media/foto.jpg', b'\xff\xd8' + b'0' * 2000)
    z.writestr('activities.csv', text)
    z.writestr('activities/15000000001.gpx', '<gpx></gpx>')
with zipfile.ZipFile(os.path.join(OUT, 'strava-stored-zip64.zip'), 'w', zipfile.ZIP_STORED) as z:
    with z.open(zipfile.ZipInfo('export_123/activities.csv'), 'w', force_zip64=True) as f:
        f.write(text.encode())

def gpx(name, typ, start, n, hr=True):
    pts = []
    for i in range(n):
        t = (start + timedelta(seconds=5 * i)).strftime('%Y-%m-%dT%H:%M:%SZ')
        lat = -6.2 + i * 0.000135  # ±15 m / 5 s ≈ 3 m/s
        ext = f'<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>{140 + i % 20}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>' if hr else ''
        pts.append(f'<trkpt lat="{lat:.6f}" lon="106.8"><ele>10</ele><time>{t}</time>{ext}</trkpt>')
    return f'<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"><trk><name>{name}</name><type>{typ}</type><trkseg>{"".join(pts)}</trkseg></trk></gpx>'

open(os.path.join(OUT, 'zepp-run.gpx'), 'w').write(gpx('Lari Zepp', 'running', datetime(2026, 12, 15, 22, 0, tzinfo=timezone.utc), 400))
# Lari yang sama dengan salah satu baris Strava (minggu terakhir, hari ke-0) → harus terdeteksi duplikat.
dup_start = end - timedelta(weeks=0, days=6)
open(os.path.join(OUT, 'dup-of-strava.gpx'), 'w').write(gpx('Duplikat', 'running', dup_start + timedelta(seconds=30), 401))
print('fixture dibuat di', os.path.abspath(OUT))
