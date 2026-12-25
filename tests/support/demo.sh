#!/bin/sh
# Starts a new Jellyfin with a few films, from which setup.js makes the demo servers for the container tests. Lounge is added there.
#   demo.sh start
#   demo.sh stop     removes all of them again
# JELLYFIN is the version, such as 12.0. PORT is where it listens, and CONTAINER its name, for two at the same time.
# Each other worker has the next port, and a number after the name.
# KEPT=1 uses what setup.js kept in tests/.server the last time, if it is there. Only for the same version of Jellyfin.
set -e
cd "$(dirname "$0")/../.."
name=${CONTAINER:-lounge-tests}
port=${PORT:-8199}
image=jellyfin/jellyfin:${JELLYFIN:-12.4}
docker ps --all --format '{{.Names}}' | grep -xE "$name(-[0-9]+)?" | xargs -r docker rm --force --volumes >/dev/null
[ "$1" != stop ] || exit 0
if [ -n "$KEPT" ] && [ -f tests/.server/accounts.json ]; then
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
  exit 0
fi
rm -rf tests/.server
docker run --detach --name "$name" --publish "127.0.0.1:$port:8096" "$image" >/dev/null
# A small library: plain colours, a few seconds each, and one that is long enough to stop halfway.
docker exec "$name" sh -c '
  film() {
    mkdir -p "$(dirname "$1")"
    /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -f lavfi -i "color=$2:s=320x180:d=${3:-5}:r=${4:-25}" -c:v libvpx-vp9 -deadline realtime -pix_fmt yuv420p "$1"
  }
  film "/media/Films/Amber (2020)/Amber (2020).webm" orange
  film "/media/Films/Cobalt (2021)/Cobalt (2021).webm" blue
  film "/media/Films/Moss (2022)/Moss (2022).webm" green 400 5
  film "/media/Shows/Slate (2023)/Season 01/Slate S01E01.webm" gray
  film "/media/Shows/Slate (2023)/Season 01/Slate S01E02.webm" gray
  # What the test theme "full" names. It is made here, so that no film or sound has to be kept with the tests.
  make() { /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -f lavfi -i "$@"; }
  colour() { film "/media/made/$1.webm" "$2" "$3"; }
  picture() { make "color=$3:s=$2" -frames:v 1 "/media/made/$1.png"; }
  sound() { make "sine=frequency=$2:duration=0.2" -ac 1 -c:a libvorbis "/media/made/$1.ogg"; }
  colour films red 2
  colour intro blue 4
  colour play green 1
  colour change yellow 1
  picture picture 320x180 navy
  picture frame 200x300 gold
  picture pointer 32x32 white
  picture button 32x32 aqua
  sound tap 500
  sound hello 700
  # The films of the TV channels. A minute again and again: making all of it takes longer than the tests.
  cd /media/made
  /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -f lavfi -i color=teal:s=320x180:d=60:r=24 -f lavfi -i anullsrc=r=48000:cl=mono:d=60 -c:v libvpx -deadline realtime -cpu-used 16 -g 48 -b:v 200k -c:a libopus -b:a 16k minute.webm
  printf "WEBVTT\n\n00:00:00.000 --> 01:05:00.000\nWords\n" > words.vtt
  long() {
    out=$1; shift
    /usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -stream_loop 64 -i minute.webm -i words.vtt -map 0:v -map 0:a "$@" -c:v copy -c:a copy -c:s webvtt "$out"
  }
  long heard.webm -map 0:a -map 1:s -metadata:s:a:0 language=jpn -metadata:s:a:1 language=eng -metadata:s:s:0 language=eng -disposition:a:0 default -disposition:a:1 0 -disposition:s:0 default
  long read.webm -map 1:s -map 1:s -metadata:s:a:0 language=jpn -metadata:s:s:0 language=fre -metadata:s:s:1 language=eng -disposition:s:0 default
  rm minute.webm words.vtt
  touch done'
echo "Jellyfin is at http://localhost:$port"
