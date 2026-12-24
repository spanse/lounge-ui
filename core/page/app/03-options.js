// Background, performance and view options.
// What can be behind the page. The first is the theme's own, under the name the theme gives it.
const BACKS = ['film', 'daily', 'art', 'none'];
const backName = (k) => ({ film: look.backdrop, daily: 'Picture of the day', art: 'Artwork from the title', none: 'No background' })[k];
// How much work a moving background may be: how it is kept, its name in the settings, and what they say about it. The first
// also lowers itself when the device cannot keep up.
const DETAIL = [
  ['Automatic', 'Detailed', 'Full resolution and frame rate, reduced only if the GPU cannot keep up'],
  ['Low', 'Simple', 'Moves at a lower resolution, with at most 30 frames per second'],
  ['Still', 'Fast', 'A still background, drawn again only when the page changes'],
];
// A finger in place of a mouse: start.js marks phones and tablets on the page. handheld is a screen too small for the menu
// beside the page, so everything is in one column, or for a phone on its side, in two.
const touched = () => document.documentElement.classList.contains('lounge-touch');
const handheld = () => touched() && (innerWidth < 900 || innerHeight < 500);
const MENU = 284; // how much of the width the menu takes, where it is beside the page
const tank = window.LoungeTank,
  froth = window.LoungeFroth,
  sounds = window.LoungeSounds,
  moves = window.LoungeMoves;
const acceleration = () => (tank ? tank.acceleration : { accelerated: false, renderer: '' });
const live = () => !!(tank && tank.running);
let calm = false; // true when animations are set to Reduced in Lounge's settings
const settle = (motion) => {
  calm = motion === 'Reduced';
  if (tank) tank.calm = calm;
};
// Simple posters, for a slower computer. Without this choice the carousel turns to them by itself when it has to.
let smooth = true; // whether this computer can play the full-size footage
let simple = false;
const trim = (posters) => {
  simple = posters === 'Simple';
  document.documentElement.classList.toggle('lounge-lite', simple);
};
// The ways to look at the library.
const VIEWS = ['Flow', 'Grid', 'List', 'Bookshelf'];
