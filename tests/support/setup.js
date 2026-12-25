// Sets up the demo server of every worker, all at the same time.
import { spawn } from 'node:child_process';

export default async function ({ workers, projects }) {
  const file = new URL('prepare.js', import.meta.url).pathname,
    LAUNCH = JSON.stringify(projects[0].use.launchOptions);
  await Promise.all(
    Array.from(
      { length: workers },
      (_, n) =>
        new Promise((done, failed) => {
          const env = { ...process.env, TEST_PARALLEL_INDEX: String(n), LAUNCH };
          spawn(process.execPath, [file], { env, stdio: 'inherit' })
            .on('error', failed)
            .on('exit', (code) => (code ? failed(new Error(`Could not set up demo server ${n}.`)) : done()));
        }),
    ),
  );
}
