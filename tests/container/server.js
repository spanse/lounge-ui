// Talks to the demo server the way Jellyfin's own page does.
import { execFileSync } from 'node:child_process';

export const URL = process.env.LOUNGE_URL || 'http://localhost:' + (process.env.PORT || 8199);
export const CONTAINER = 'lounge-tests';
export const ADMIN = { name: 'admin', password: 'lounge-tests' };
export const VIEWER = { name: 'viewer', password: 'lounge-tests' };

export async function call(path, { token, method = 'GET', body } = {}) {
  const who = 'MediaBrowser Client="Lounge tests", Device="tests", DeviceId="tests", Version="1"' + (token ? `, Token="${token}"` : '');
  const answer = await fetch(URL + path, {
    method,
    headers: { Authorization: who, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await answer.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* not every answer is JSON */
  }
  return { status: answer.status, headers: answer.headers, data };
}

export async function signIn({ name, password }) {
  const { status, data } = await call('/Users/AuthenticateByName', { method: 'POST', body: { Username: name, Pw: password } });
  if (status !== 200) throw new Error('Could not sign in as ' + name + ': ' + status);
  return { token: data.AccessToken, id: data.User.Id };
}

export const inContainer = (...command) => execFileSync('docker', ['exec', CONTAINER, ...command], { encoding: 'utf8' });
