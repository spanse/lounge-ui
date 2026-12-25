// What the Curator page says about each kind of finding.
// The server runs the checks and sends facts. All wording is here: each kind's name, what its rows count, and its groups.
// A group is its heading and, where it helps, what to do about it.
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
      extra: ['Only in another source'],
    },
  ],
  ['films', 'Missing films', 'film', { other: ['From another source'] }],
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
    },
  ],
  [
    'match',
    'Unidentified & Misidentified',
    'file',
    {
      none: ['Not identified', 'Use Identify, or rename to "Title (Year)" and scan the library.'],
      name: ['Title does not match the file'],
      length: ['Length does not match the title', 'The file may be another film with the same name.'],
      numbers: ['Episodes do not match the show'],
      misread: ['Episode number misread', 'The file or folder name has another number.'],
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
      filename: ['File name shown as the title', 'Edit the title, or refresh the metadata.'],
    },
  ],
  [
    'artwork',
    'Missing artwork',
    'title',
    { none: ['No poster'], frame: ['Video frame used as the poster'], seasons: ['No season poster'] },
  ],
  [
    'audio',
    'No English audio',
    'file',
    {
      none: ['No English track'],
      label: ['English titles labelled as another language', 'The label may be wrong.'],
      maybe: ['Language not labelled', 'Titles from other languages with unlabelled audio.'],
    },
  ],
  [
    'subtitles',
    'No English subtitles',
    'file',
    { stranded: ['No English audio or subtitles'], partial: ['Signs and songs only, no English audio'], none: ['No English subtitles'] },
  ],
  ['quality', 'Low resolution', 'file', { small: ['Below 720p'] }],
  [
    'duplicates',
    'Duplicates',
    'file',
    {
      films: ['Films with more than one file'],
      episodes: ['Episodes with more than one file'],
      differ: ['Same match, different file names', 'One of the files may be another film.'],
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
      length: ['Length differs from the film'],
      place: ["In another film's folder"],
      parts: ['Unfinished downloads'],
      gone: ['File missing from disk', 'Scan the library to remove these entries.'],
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
      audio: ['Audio language not labelled', 'Assumed to be English.'],
      subtitles: ['Subtitle language not labelled', 'Assumed to be English.'],
      discs: ['Discs and disc images', 'Jellyfin cannot list the subtitles inside.'],
      folder: ['Folder empty or not readable', 'Check that the drive is connected.'],
    },
  ],
];
const KIND = new Map(KINDS.map((k) => [k[0], k]));
// Groups whose parts are two things to compare, not seasons or names.
const COMPARED = /^(match-(name|numbers|none|length)|duplicates-differ|other-(length|place))$/;
const UNITS = {
  'upcoming-films': 'film',
  'unseen-packed': 'folder',
  'unseen-discs': 'disc',
  'duplicates-archives': 'folder',
  'duplicates-discs': 'folder',
  'duplicates-episodes': 'episode',
  'match-titles': 'episode',
  'match-shift': 'episode',
  'match-filed': 'episode',
  'details-about': 'episode',
  'details-filename': 'episode',
  'artwork-seasons': 'season',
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
