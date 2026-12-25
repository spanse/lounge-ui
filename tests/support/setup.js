// Sets up one demo server, and copies it for each other worker: that is much faster than setting up all of them.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ADMIN, VIEWER, call, signedIn, until, worker } from './server.js';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' });
const up = (n) => until('demo server ' + n, async () => (await call('/System/Info/Public', { at: worker(n).url })).data.Version);

export default async function ({ workers, projects }) {
  const file = new URL('prepare.js', import.meta.url).pathname,
    LAUNCH = JSON.stringify(projects[0].use.launchOptions);
  const prepare = (n) =>
    new Promise((done, failed) => {
      const env = { ...process.env, TEST_PARALLEL_INDEX: String(n), LAUNCH };
      spawn(process.execPath, [file], { env, stdio: 'inherit' })
        .on('error', failed)
        .on('exit', (code) => (code ? failed(new Error(`Could not set up demo server ${n}.`)) : done()));
    });
  const others = Array.from({ length: workers - 1 }, (_, i) => i + 1),
    there = docker('ps', '--format', '{{.Names}}').split('\n'),
    old = others.filter((n) => there.includes(worker(n).name));
  await Promise.all([0, ...old].map(prepare));
  await copy(others.filter((n) => !old.includes(n)));
}

async function copy(all) {
  if (!all.length) return;
  const { name, port } = worker(0),
    image = docker('inspect', '--format', '{{.Config.Image}}', name).trim(),
    folder = mkdtempSync(join(tmpdir(), 'lounge-'));
  // Its database is only whole while it does not run.
  docker('stop', name);
  for (const what of ['config', 'media']) docker('cp', '--quiet', '--archive', `${name}:/${what}`, folder);
  for (const n of all) {
    const to = worker(n);
    docker('create', '--name', to.name, '--publish', `127.0.0.1:${to.port}:8096`, image);
    for (const what of ['config', 'media']) docker('cp', '--quiet', '--archive', `${folder}/${what}`, to.name + ':/');
    for (const who of [ADMIN, VIEWER])
      writeFileSync(signedIn(who, n), readFileSync(signedIn(who, 0), 'utf8').replaceAll('localhost:' + port, 'localhost:' + to.port));
  }
  rmSync(folder, { recursive: true });
  docker('start', name, ...all.map((n) => worker(n).name));
  await Promise.all([0, ...all].map(up));
}
