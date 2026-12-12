#!/usr/bin/env bash
# Membuat ulang video uji sintetis (pola testsrc2 ffmpeg, bukan video pribadi) di tests/fixtures/video.
# Butuh ffmpeg dengan libx264 & libx265.
set -euo pipefail
cd "$(dirname "$0")/../tests/fixtures/video"
F="-hide_banner -loglevel error -y"
ffmpeg $F -f lavfi -i "testsrc2=size=320x180:rate=25:duration=3" -c:v libx264 -profile:v high -pix_fmt yuv420p -g 25 \
  -movflags +faststart -metadata creation_time=2026-12-01T06:30:00Z h264-25fps.mp4
# 25 -> 30 FPS (1 dari 6 frame duplikat, seperti kiriman aplikasi chat); moov di akhir file
ffmpeg $F -f lavfi -i "testsrc2=size=320x180:rate=25:duration=3" -vf fps=30 -c:v libx264 -pix_fmt yuv420p -g 30 h264-30fps-dup-moov-end.mp4
ffmpeg $F -f lavfi -i "testsrc2=size=320x180:rate=25:duration=2" -c:v libx265 -pix_fmt yuv420p10le -tag:v hvc1 \
  -x265-params log-level=error -movflags +faststart hevc-10bit-25fps.mp4
ffmpeg $F -f lavfi -i "testsrc2=size=320x180:rate=50:duration=2" -c:v libx264 -pix_fmt yuv420p tmp-rot.mp4
ffmpeg $F -display_rotation 90 -i tmp-rot.mp4 -c copy -movflags +faststart h264-50fps-rot90.mp4 && rm tmp-rot.mp4
ffmpeg $F -f lavfi -i "testsrc2=size=320x180:rate=30:duration=2" -c:v libx264 -pix_fmt yuv420p -vsync vfr \
  -vf "select='not(between(n\,20\,24))'" -movflags +faststart h264-vfr.mp4
printf 'bukan video' > not-a-video.mp4
echo "fixture dibuat di $(pwd)"
