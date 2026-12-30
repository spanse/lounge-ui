// What the Curator page says about each kind of finding.
// The server runs the checks and sends facts. All wording is here: each kind's name, what its rows count, its groups, and
// where it helps, what all of them have in common. A group is its heading and, where it helps, what to do about it.
// {audio} and {subtitles} are the languages that were looked for, {both} is for a title that has neither, and {lines} is the size.
const KINDS = [
  [
    'episodes',
    'Missing episodes',
    'episode',
    {
      all: ['Nothing in library'],
      seasons: ['Whole seasons missing'],
      some: ['Some episodes missing'],
      numbers: ['Numbered differently from the source', 'The missing episodes are an estimate.'],
      double: ['Probably in the file before', 'That file is about twice as long as the others.'],
      extra: ['Only in another source'],
    },
  ],
  ['films', 'Missing films', 'film', { '': ['Collections with films missing'], other: ['From another source'] }],
  [
    'specials',
    'Missing specials',
    'special',
    { full: ['Specials'], short: ['Shorts and extras', 'Under 20 minutes.'], unknown: ['Length not known'] },
  ],
  ['upcoming', 'Coming soon', 'episode', { shows: ['Next 90 days'], films: ['Next 12 months'] }],
  [
    'unseen',
    'On Disk & Not In Library',
    'file',
    {
      packed: ['Archives not extracted', 'Extract them to add the videos.'],
      files: ['Videos Jellyfin skipped', 'Check the file and folder names.'],
      discs: ['Discs not split into episodes', 'Each disc is listed as one item.'],
      empty: ['Folders without a video'],
    },
  ],
  [
    'match',
    'Unidentified & Misidentified',
    'file',
    {
      none: ['Not identified', 'Use Identify, or rename to "Title (Year)" and scan the files.'],
      name: ['Title does not match the file'],
      length: ['Length does not match the title', 'The file may be another film with the same name.'],
      numbers: ['Episodes do not match the show'],
      film: ['Film in a series library', 'Move it to a library for films.'],
      episode: ['Episode in a film library', 'Move it to a library for series.'],
      early: ['Not out yet', 'The match is wrong, or the file is.'],
      misread: ['Episode number misread', 'Names such as S01E02 are always read right.'],
      seasons: ['Season number misread', 'The folder name has another number.'],
      filed: ['Episodes under the wrong season', "Name the season folders Season 01 and so on, directly in the show's folder."],
      clash: ['Different episodes with the same number'],
      shift: ["Showing another episode's details", 'The title in the file name belongs to a different episode.'],
      titles: ['Episode title differs from the file name', 'May be another translation.'],
    },
  ],
  [
    'details',
    'Missing details',
    'file',
    {
      about: ['No description'],
      number: ['No episode number', 'Add the number to the file name, such as S01E02.'],
      filename: ['File name shown as the title', 'Edit the title, or fetch the details again.'],
      placeholder: ['Placeholder shown as the title', 'Such as Episode 5 or TBA. The title is known by now.'],
      genres: ['No genres'],
      rating: ['No age rating', 'Age limits cannot judge these.'],
    },
  ],
  [
    'artwork',
    'Missing artwork',
    'title',
    {
      none: ['No poster'],
      frame: ['Video frame used as the poster'],
      seasons: ['No season poster'],
      backdrop: ['No background picture', 'Its page uses the poster instead.'],
    },
  ],
  [
    'audio',
    'No {audio} audio',
    'file',
    {
      none: ['No {audio} track'],
      label: ['{audio} titles labelled as another language', 'The label may be wrong.'],
      maybe: ['Language not labelled', 'Titles from other languages with unlabelled audio.'],
    },
  ],
  [
    'subtitles',
    'No {subtitles} subtitles',
    'file',
    {
      stranded: ['No {both}'],
      partial: ['Signs and songs only, no {audio} audio'],
      none: ['No {subtitles} subtitles'],
      unused: ['Subtitle files not used', 'Rename or move them as shown, then scan the files.'],
    },
  ],
  ['quality', 'Low resolution', 'file', { small: ['Below {lines}p'], cam: ['Filmed in a cinema', 'Going by the file name.'] }],
  [
    'playing',
    'Hard to play',
    'file',
    {
      old: ['Older video formats'],
      tenbit: ['10-bit H.264'],
      dolby: ['Dolby Vision without a fallback', 'Other screens can show wrong colours.'],
      interlaced: ['Interlaced video'],
    },
    'Browsers and many other devices cannot play these as they are, so the server converts them every time.',
  ],
  [
    'duplicates',
    'Duplicates',
    'file',
    {
      same: ['The same file twice', 'Exact copies. Under two titles, one of them is not what its name says.'],
      films: ['Films listed more than once'],
      episodes: ['Episodes with more than one file'],
      versions: ['More than one version', 'May be on purpose, such as 4K and 1080p.'],
      libraries: ['In more than one library', 'May be on purpose.'],
      differ: ['Same match, different file names', 'One of the files may be another film.'],
      folders: ['Series in more than one folder', 'Put them together, or let the library merge series.'],
      archives: ['Archives already extracted'],
      discs: ['Disc folders inside another disc'],
    },
  ],
  [
    'other',
    'Other problems',
    'file',
    {
      unreadable: ['Unreadable files'],
      silent: ['No sound'],
      length: ['Length differs from the film'],
      short: ['Shorter than it should be', 'The file may be cut off.'],
      place: ["In another film's folder"],
      first: ['Wrong audio plays first', 'The default track is a dub or a commentary.'],
      parts: ['Unfinished downloads'],
      gone: ['File missing from disk', 'Scan the files to remove these entries.'],
      credits: ['Openings and endings listed as episodes'],
    },
  ],
  [
    'unchecked',
    'Could Not Check',
    'file',
    {
      shows: ['Series not in any source', 'Not checked for missing episodes. Identify the series, or turn on more sources.'],
      films: ['Films not on TMDb', 'Not checked for missing films. Use Identify to match the film.'],
      numbers: ['Episodes do not match the series', 'Not checked for missing episodes. Use Identify to pick the right series.'],
      misread: ['Episode numbers misread', 'Not checked for missing episodes. Rename the files, such as S01E02.'],
      unnumbered: ['Episodes without numbers', 'Not checked for missing episodes. Add the numbers to the file names, such as S01E02.'],
      audio: ['Audio language not labelled', 'Assumed to be {audio}.'],
      subtitles: ['Subtitle language not labelled', 'Assumed to be {subtitles}.'],
      discs: ['Discs and disc images', 'Jellyfin cannot list the subtitles inside.'],
      folder: ['Folder empty or not readable', 'Check that the drive is connected.'],
      failed: ['Check failed for this title', 'See the server log.'],
    },
  ],
];
const KIND = new Map(KINDS.map((k) => [k[0], k]));
const LISTS = KINDS.flatMap((k) => Object.keys(k[3]).map((g) => k[0] + '-' + g));
const listOf = (f) => f.Kind + '-' + f.Group;
// Names for the menu when more than one language will do, as the names of all would take more room than it has.
const SEVERAL = { audio: 'Missing audio language', subtitles: 'Missing subtitles' };
// Fills in what a report was made with.
const either = (l) => l.join(', ').replace(/, ([^,]*)$/, ' or $1');
function worded(text, { Audio, Subtitles, Lines }) {
  const audio = either(Audio),
    subtitles = either(Subtitles);
  const facts = {
    audio,
    subtitles,
    both: audio === subtitles ? audio + ' audio or subtitles' : audio + ' audio and no ' + subtitles + ' subtitles',
    lines: Lines,
  };
  return text.replace(/\{(\w+)\}/g, (_, name) => facts[name]);
}
const kindName = (k, wanted) => {
  const l = k[0] === 'audio' ? wanted.Audio : k[0] === 'subtitles' && wanted.Subtitles;
  return l && l.length !== 1 ? SEVERAL[k[0]] : worded(k[1], wanted);
};
// Groups whose parts are two things to compare, not seasons or names.
const COMPARED = /^(match-(name|numbers|none|length|episode|early)|duplicates-differ|other-(length|place))$/;
const UNITS = {
  'upcoming-films': 'film',
  'unseen-packed': 'folder',
  'unseen-discs': 'disc',
  'unseen-empty': 'folder',
  'duplicates-archives': 'folder',
  'duplicates-discs': 'folder',
  'duplicates-folders': 'folder',
  'duplicates-episodes': 'episode',
  'match-titles': 'episode',
  'match-shift': 'episode',
  'match-filed': 'episode',
  'details-about': 'episode',
  'details-filename': 'episode',
  'details-placeholder': 'episode',
  'artwork-seasons': 'season',
  'other-short': 'episode',
  'other-gone': 'entry',
};
// Which lists each group in Could Not Check is absent from.
const SKIPPED = {
  shows: ['episodes', 'specials', 'upcoming'],
  films: ['films', 'upcoming'],
  numbers: ['episodes', 'specials', 'upcoming'],
  misread: ['episodes'],
  unnumbered: ['episodes', 'specials', 'upcoming'],
  audio: ['audio'],
  subtitles: ['subtitles'],
  discs: ['subtitles'],
  failed: KINDS.map((k) => k[0]).filter((k) => k !== 'unchecked'),
};
// Where another match can help, and where the files may be other ones by now, by kind and group.
const IDENTIFY =
  /^(match-(none|name|length|numbers|shift|titles|early)|details-about|duplicates-differ|other-length|unchecked-(shows|films|numbers))$/;
const EDIT = /^(match|details|artwork|unchecked)-/;
const SCAN = /^(?!upcoming|artwork|unchecked|details-(?!number))/;
// What is replaced when details are fetched. Elsewhere only what is missing is filled in.
const REPLACED = {
  'details-filename': 'All details of these episodes are replaced.',
  'details-placeholder': 'All details of these episodes are replaced.',
  'artwork-frame': 'Each frame is replaced where a poster is found.',
};
const NEW_FOR = 7 * 86400000;
const isNew = (f) => !!f.Since && Date.now() - new Date(f.Since) < NEW_FOR;
const partText = (p) =>
  p.Date ? new Date(p.Date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : p.Text;
const ago = (when) => {
  const m = Math.round((Date.now() - new Date(when)) / 60000);
  return m < 1
    ? 'just now'
    : m < 60
      ? plural(m, 'minute') + ' ago'
      : m < 1440
        ? plural(Math.round(m / 60), 'hour') + ' ago'
        : plural(Math.round(m / 1440), 'day') + ' ago';
};
// The page is served over plain http, where browsers only allow this older way of copying.
function copy(text) {
  const box = document.createElement('textarea'),
    had = document.activeElement;
  box.value = text;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  if (had) had.focus();
  return done;
}
