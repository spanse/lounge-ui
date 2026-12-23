// The demo library as Curator sees it.
import { call, inContainer, must, until } from '../../../support/server.js';

/** An archive that was never extracted and an unfinished download. They take no space, and Jellyfin itself does not list them. */
export const damage = () =>
  inContainer(
    'sh',
    '-ec',
    'cd /media/Films; mkdir -p "Umber (2019)"; cd "Umber (2019)"; for n in 01 02; do truncate -s 60000000 umber.part$n.rar; done; touch umber.mkv.part',
  );
export const state = async (token) => (await call('/Lounge/Curator', { token })).data;

/** Runs a check, and gives what it found. */
export async function check(token) {
  const free = async () => {
    const s = await state(token);
    return !s.Running && !s.Scanning;
  };
  await until('the server to be free', free);
  const before = (await state(token)).At;
  await must('/Lounge/Curator/Check', { method: 'POST', token });
  await until('the check', async () => (await free()) && (await state(token)).At !== before);
  return state(token);
}
