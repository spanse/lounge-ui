# Goals and design rules

I check every change to Lounge against this page.

## Goals

1. **Rich, not minimal.** I keep the important things obvious without stripping everything else.
2. **Smooth navigation.** Every action gives clear visual feedback, and pages move smoothly from one to the next.
3. **Clear to click.** Buttons look and act like buttons. Things that do not look like buttons do not act like buttons.
4. **Accessible.** Lounge has to be comfortable for older people, and for anyone who has trouble seeing or aiming at small things.
5. **Installed once.** Lounge is a server plugin, so there is nothing to install on each device.

## Rules

1. **No refreshing or reloading of parts of a page.** Things move smoothly wherever possible, so the eye can follow them.
2. **Everything has a space of its own.** Wherever possible, nothing changes size, moves, overlaps or is hidden.
3. **What is used most stands out**, and always does.
4. **No clickable text.** I avoid controls that only hint at being clickable, only show it when pointed at, sit inside another control, or are transparent.
5. **Misclicks are forgiven.** A wrong click never does harm, and the way back is always in the same place.

## How I apply them

- **What can be pressed is raised, and what only tells something is sunk.** A button is lighter than what is behind it, with a bright upper edge and a shadow under it. Information about a title is on a dark, flat panel without a bright edge.
- **Everything answers when it is used.** It lights up under the pointer, looks pushed in while it is pressed, and makes a sound when sounds are on.
- **The handle of a slider is a button that is held.** It lights up under the pointer and grows while it is held. It makes a sound when it is taken, at every step and when it is let go.
- **Opening a title does not reload the page.** What is no longer needed slides or fades out, the poster travels to its new place, and the title's details slide or fade in.
- **The menu on the left is always visible.** The bar at the top is hidden on a title's page, where a misclick would leave the title. Its space stays empty.
- **The menu lists what the server has.** Films, Series, Collections, Playlists, TV Channels, Music and Radio Player are left out when there is nothing they could ever show there, so no button leads nowhere. What fills up with use, such as Continue watching and Favourites, is always there, and dimmed while it is empty.
- **Play or Resume is always in the same place**, with few alternatives beside it.
- **Controls of one kind stand together, and nothing else is among them.** The bar at the top is only about what the library shows, and how: the parts of a search, what is under each title, sorting and the views. What is done with a collection or a playlist is in a row of its own below its name. Three dots only have more of what they stand beside.
- **A button stays a button**, even with only one thing to choose, such as a single season. Its space is reserved whether or not a title needs it. A film without scenes or extras still has their buttons, dimmed.
- **Back also stops a film that is still loading**, and leads to the page it was started from.
- **Play, Back and Season are large, bright and always come first.** Back sits at the top of the menu on every page. It is dimmed when there is nothing to go back from, but never removed.
- **A double click can count as one.** Everything takes a single click, so with Double Click Protection, which is on at first, a second click in the same place is ignored for a moment. Whoever keeps clicking an arrow still gets on, no faster than that. Sliders, text and the keyboard are left alone.
- **Settings asks before leaving the library**, and leads to Lounge's settings or Jellyfin's. Everyone can see it, and there is nothing to watch there. Curator and Dashboard do not ask, because only administrators see them.
- **Lounge's settings are one page in one column, in two panels.** Accessibility comes first: what makes Lounge easier to see, to follow and to press. Look & Feel is everything that is a matter of taste. **Accessible Defaults** sets all of the first and nothing in the second, and can be undone. What needs explaining says so on its own button, so no text comes or goes when another choice is made. What only some backgrounds need is at the end of the page, where it moves nothing. What cannot be used now is dimmed.
- **In a playlist, the buttons for changing it stay in one place**, and are about the row that is chosen. So Up can be pressed again and again without following the row. What is removed keeps its place, and can be put back until Done is pressed.
- **In Curator, nothing leaves a list while it is open.** What was solved or hidden stays in its place, dimmed, until another list is opened. So Hide can be undone where it was pressed.
- **The bar of the player is there only while something plays**, and takes its room from the bottom of every page at once. Nothing in it moves from one song to the next.
- **A list that changes while it is open keeps its places.** The other devices to play on are listed as they are turned on and off. One that goes stays where it is, dimmed, and a new one takes the first free place, which is an empty outline until then.
- **What is done to many things at once can be undone at once.** One press on the tick of a season marks all of it, and another puts back what was watched when, and where each episode was stopped. Deleting a collection or playlist asks first, and says that what is in it stays. **Keep it** is where Delete was pressed, so a second press by mistake deletes nothing.
- **Marking something leaves everything where it is.** The row of episodes only moves to the one that is next after something was played.
- **The space for an episode is there before one is opened**, as empty outlines of its picture, buttons and text. Every part has a height of its own, so nothing on the page moves from one episode to the next. Only a window that is too low for all of it scrolls, once, and then stays there.
- **What is selected now is highlighted**, in the menu and among the episodes.
- **The filter can be seen while it is on.** Its button is lit, and beside the heading it says "28 of 36 titles". All of its choices stay in their places, whatever is shown, and each has the number of titles that it leaves. One that would leave none is dimmed. Its panel stays open while choices are tried, beside the library, so that what they do can be seen.
- **In Bookshelf, the chosen case has a place beside the shelves.** Its gap on the shelf stays empty until it goes back.

## Exceptions

I made these on purpose:

- **A mode takes buttons away instead of dimming them.** Ultra Basic, Normal and Advanced are in the settings, and each has everything of the one before it. Lounge starts with Normal. Ultra Basic is minimal, for people who only want to find something and play it. What would make Normal confusing is in Advanced.
- Pointing at an episode's picture fades it and shows an Open button over it.
- Opening an episode moves its picture to the space under the row. Its place in the row stays marked until it goes back.
- **Read more** pushes what is below it down.
- The ticks for watched episodes are drawn at 30 pixels, but the area that responds is 40 pixels.

## On a phone

The same rules apply with less room:

- Back is always at the top left, also during playback. Search and Options are always at the top right.
- The most used parts of the library are always along the bottom, or on the left when the phone is on its side. The rest of the menu is one press away.
- **More...** beside Play opens everything else that can be done with a title, each button with its name.
- A menu covers the lower part of the page until it is closed, and its heading says what it is for.
- Only Search, Options and the buttons beside a film's name are icons without words.

## In numbers

- Buttons are at least 40 pixels high and wide. The A to Z letters are smaller, because 27 of them have to fit in the height of a window.
- The handle of a slider is 54 pixels wide and 40 high.
- Every scroll bar is 26 pixels wide with a handle at least 90 pixels long, also in menus and lists. Phones have none, because the page itself is moved there.
- Text on buttons is at least 16 pixels.
- Solid colour marks a button that is used often. A lit outline marks what is selected now.
