// Pictures and a video for the server to fetch, so that no test depends on another site. The server keeps what a source
// found for a week. This puts such results there, and they lead to files in the folder of a test theme.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTAINER, inContainer } from '../../../support/server.js';

export const FOLDER = '/config/data/lounge-daily';
const MADE = '/config/data/lounge-themes/full/daily';
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** Every word that a source can be asked for, with its subject. */
const code = readFileSync(new globalThis.URL('../../../../modules/picture-of-the-day/server/DailySources.cs', import.meta.url), 'utf8');
export const SUBJECTS = [...code.matchAll(/^\s+new\("(\w+)", "([^"]+)", (.*)\),?$/gm)].map(([, key, name, rest]) => ({
  key,
  name,
  words: [...rest.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
}));

/** Jellyfish are one video, and every other subject has three pictures for each word. */
export function stock() {
  const ffmpeg = '/usr/lib/jellyfin-ffmpeg/ffmpeg -loglevel error -y -f lavfi -i';
  inContainer(
    'sh',
    '-ec',
    `mkdir -p ${MADE} ${FOLDER}; cd ${MADE}; [ -f done ] || { ${ffmpeg} testsrc2=s=1280x720:r=25:d=9 -c:v libvpx-vp9 -deadline realtime -cpu-used 8 film.webm; ${ffmpeg} color=magenta:s=3200x1800 -frames:v 1 photo.png; touch done; }`,
  );
  const files = 'http://localhost:8096/Lounge/Themes/full/daily/';
  const shot = (Id, more) => ({
    Id,
    Video: false,
    Title: 'Picture ' + Id,
    By: 'Ada',
    Licence: 'CC BY 4.0',
    LicenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    Page: 'https://commons.wikimedia.org/wiki/' + Id,
    Source: 'Wikimedia Commons',
    Url: files + 'photo.png',
    Seconds: 0,
    ...more,
  });
  const here = mkdtempSync(join(tmpdir(), 'lounge-'));
  for (const { key, words } of SUBJECTS)
    for (const word of words)
      for (const source of ['Wikimedia Commons', 'NASA']) {
        const id = `${key}-${hash(word).slice(0, 4)}-`,
          found =
            key === 'jellyfish'
              ? [shot('jellyfish', { Video: true, Title: 'A drifting jellyfish', Url: files + 'film.webm', Seconds: 9 })]
              : [1, 2, 3].map((n) => shot(id + n));
        writeFileSync(join(here, `search-${hash(source + word)}.json`), JSON.stringify(found));
      }
  execFileSync('docker', ['cp', '--quiet', here + '/.', CONTAINER + ':' + FOLDER]);
  rmSync(here, { recursive: true });
}
