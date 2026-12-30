// Another device that is on, such as a TV. It does what the server tells it, and says what it does, as Jellyfin's apps do.
import { ADMIN, URL, must, signIn, until } from './server.js';

const TICKS = 1e7;

export async function turnOn({ who = ADMIN, name = 'Living Room TV', client = 'Jellyfin Android TV' } = {}) {
  const device = { client, name, id: name.toLowerCase().replaceAll(' ', '-') + '-' + who.name },
    { token } = await signIn(who, URL, device),
    post = (path, body) => must(path, { method: 'POST', token, device, body }),
    told = [], // what the server asked of it, in order
    state = { IsPaused: false, VolumeLevel: 100, IsMuted: false };
  let on = null, // what it plays
    at = 0,
    busy = null; // what it is still doing
  const say = (what = '/Progress') =>
    post('/Sessions/Playing' + what, {
      ...state,
      ItemId: on.Id,
      MediaSourceId: on.Id,
      PlaySessionId: device.id,
      PlayMethod: 'DirectPlay',
      CanSeek: true,
      PositionTicks: at,
      NowPlayingQueue: on.queue.map((Id, n) => ({ Id, PlaylistItemId: 'place' + n })),
      PlaylistItemId: 'place' + on.n,
    });
  const begin = async (queue, n = 0, from = 0) => {
    on = { Id: queue[n], queue, n };
    at = from;
    state.IsPaused = false;
    await say('');
  };
  const does = {
    Play: ({ ItemIds, StartIndex = 0, StartPositionTicks = 0, AudioStreamIndex, SubtitleStreamIndex }) => {
      Object.assign(state, { AudioStreamIndex, SubtitleStreamIndex });
      return begin(ItemIds, StartIndex, StartPositionTicks);
    },
    Playstate: async ({ Command, SeekPositionTicks }) => {
      if (!on) return;
      if (Command === 'Stop') {
        const { Id } = on;
        on = null;
        await post('/Sessions/Playing/Stopped', { ItemId: Id, MediaSourceId: Id, PlaySessionId: device.id, PositionTicks: at });
        return;
      }
      if (Command === 'NextTrack') return begin(on.queue, on.n + 1);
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
    busy = Promise.all([busy, does[MessageType](Data)]);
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
