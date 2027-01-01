// Another device that is on, such as a TV. It does what the server tells it, and says what it does, as Jellyfin's apps do.
import { ADMIN, URL, must, signIn, until } from './server.js';

const TICKS = 1e7;

// slow: how long it takes, in milliseconds, until it does what it is asked, and until the next film is loaded.
export async function turnOn({ who = ADMIN, name = 'Living Room TV', client = 'Jellyfin Android TV', slow = 0 } = {}) {
  const device = { client, name, id: name.toLowerCase().replaceAll(' ', '-') + '-' + who.name },
    { token } = await signIn(who, URL, device),
    post = (path, body) => must(path, { method: 'POST', token, device, body }),
    told = [], // what the server asked of it, in order
    state = { IsPaused: false, VolumeLevel: 100, IsMuted: false };
  let on = null, // what it plays
    at = 0,
    busy = null; // what it is still doing
  // What comes after it is in every report, but this server only takes it from the one for stopping.
  const what = ({ Id, queue, n }) => ({
    ItemId: Id,
    MediaSourceId: Id,
    PlaySessionId: device.id,
    NowPlayingQueue: queue.map((Id, n) => ({ Id, PlaylistItemId: 'place' + n })),
    PlaylistItemId: 'place' + n,
  });
  const say = (kind = '/Progress') =>
    post('/Sessions/Playing' + kind, { ...state, ...what(on), PlayMethod: 'DirectPlay', CanSeek: true, PositionTicks: at });
  const wait = () => new Promise((done) => setTimeout(done, slow));
  const begin = async (queue, n = 0, from = 0) => {
    on = { Id: queue[n], queue, n };
    at = from;
    state.IsPaused = false;
    await say('');
  };
  const stop = async () => {
    const last = on;
    on = null;
    await post('/Sessions/Playing/Stopped', { ...what(last), PositionTicks: at });
  };
  const does = {
    Play: ({ ItemIds, StartIndex = 0, StartPositionTicks = 0, AudioStreamIndex, SubtitleStreamIndex }) => {
      Object.assign(state, { AudioStreamIndex, SubtitleStreamIndex });
      return begin(ItemIds, StartIndex, StartPositionTicks);
    },
    Playstate: async ({ Command, SeekPositionTicks }) => {
      if (!on) return;
      if (Command === 'Stop') return stop();
      if (Command === 'NextTrack') {
        const { queue, n } = on;
        await stop();
        await wait();
        return begin(queue, n + 1);
      }
      if (Command === 'Seek') at = SeekPositionTicks;
      if (/pause/i.test(Command)) state.IsPaused = Command === 'Pause';
      await say();
    },
    GeneralCommand: async ({ Name, Arguments }) => {
      if (Name === 'SetVolume') state.VolumeLevel = +Arguments.Volume;
      if (Name === 'SetSubtitleStreamIndex') state.SubtitleStreamIndex = +Arguments.Index;
      if (on) await say();
    },
  };
  const line = new WebSocket(URL.replace('http', 'ws') + `/socket?ApiKey=${token}&deviceId=${device.id}`);
  line.onmessage = ({ data }) => {
    const { MessageType, Data } = JSON.parse(data);
    if (!does[MessageType]) return;
    told.push({ MessageType, ...Data });
    busy = Promise.all([busy, wait().then(() => does[MessageType](Data))]);
  };
  await new Promise((done, failed) => {
    line.onopen = done;
    line.onerror = () => failed(new Error('No line to the server for ' + name));
  });
  await post('/Sessions/Capabilities/Full', {
    PlayableMediaTypes: ['Audio', 'Video'],
    SupportedCommands: ['SetVolume', 'SetAudioStreamIndex', 'SetSubtitleStreamIndex', 'DisplayMessage'],
    SupportsMediaControl: true,
  });
  return {
    told,
    /** The last thing of a kind that it was asked. */
    last: (kind) => told.filter((t) => t.MessageType === kind).at(-1),
    state,
    /** What it plays, and where. */
    playing: () => on && { id: on.Id, at: at / TICKS, ...state },
    begin: (...ids) => begin(ids),
    /** Off, without a word, as when the plug is pulled. */
    async off() {
      if (line.readyState === WebSocket.CLOSED) return;
      // The server takes a device for on again if it hears from it after that.
      line.onmessage = null;
      await busy;
      line.close();
      await until(
        name + ' to be off',
        async () => !(await must('/Sessions', { token })).some((s) => s.DeviceId === device.id && s.IsActive),
        20,
      );
    },
  };
}
