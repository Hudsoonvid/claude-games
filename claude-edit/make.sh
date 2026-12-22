#!/bin/sh
# Build the whole edit. Needs gcc, ffmpeg, python3 + numpy, node + playwright.
# usage: ./make.sh [out.mp4] [name shown on screen]
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-claude-edit.mp4}
name=${2:-Claude}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/shots" "$tmp/frames"
gcc -O3 -march=native -ffast-math -fopenmp "$here/shots.c" -o "$tmp/render" -lm
"$tmp/render" "$tmp/shots"
for f in "$tmp"/shots/*.ppm; do
  ffmpeg -v error -i "$f" -q:v 2 "${f%.ppm}.jpg"
  rm "$f"
done
python3 "$here/music.py" "$tmp/song.wav"
node "$here/edit.js" "$tmp/shots" "$tmp/frames" --name "$name"
ffmpeg -v error -y -framerate 30 -i "$tmp/frames/f%04d.jpg" -i "$tmp/song.wav" \
  -c:v libx264 -preset slow -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart "$out"
echo "wrote $out"
