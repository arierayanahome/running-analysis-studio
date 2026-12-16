#!/usr/bin/env bash
# Video sintetis BERAT untuk QA Phase 6 (tidak di-commit; ditulis ke test-results/qa-fixtures).
# Pola testsrc2 ffmpeg, bukan video pribadi. Butuh ffmpeg dengan libx264.
set -euo pipefail
OUT="$(dirname "$0")/../test-results/qa-fixtures"
mkdir -p "$OUT" && cd "$OUT"
F="-hide_banner -loglevel error -y"
X="-c:v libx264 -preset veryfast -pix_fmt yuv420p -movflags +faststart"
[ -f 4k-25fps-12s.mp4 ] || ffmpeg $F -f lavfi -i "testsrc2=size=3840x2160:rate=25:duration=12" $X -profile:v high -level 5.1 -b:v 20M 4k-25fps-12s.mp4
[ -f 1080p-120fps-10s.mp4 ] || ffmpeg $F -f lavfi -i "testsrc2=size=1920x1080:rate=120:duration=10" $X -profile:v high -level 5.2 -b:v 16M 1080p-120fps-10s.mp4
[ -f 720p-30fps-5min.mp4 ] || ffmpeg $F -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=300" $X -b:v 3M 720p-30fps-5min.mp4
ls -la
