# TV Channels: how they are made, and how they stay up to date

What the channels are and how to watch them is in [the module's own page](../modules/channels/README.md). This page is for whoever looks after them: how the server decides which channels a library gets, what moves along with the years by itself, and what somebody has to look at now and then.

## In short

- Nothing has to be done on a server. Channels follow the library every day.
- No other site and no AI is asked. The server only uses what Jellyfin already knows of each title: genres, tags, year, rating, cast, studio and country.
- The ideas for channels are fixed lists in Lounge's code. Whether a library gets a channel, and what is on it, is worked out from the library.
- **About once a year, somebody should look at the lists of names** (actors, directors, studios, networks). Nothing breaks when nobody does: those channels slowly show older titles, or are no longer made.

## How the channels are made

The server does this when it starts and once a day, in the task **Plan the TV Channels**. For a few hundred titles it takes a second or two.

1. **Read the library.** Every film, and every series with its episodes. Specials, clips under 2 minutes, files over 5 hours and disc images are left out.
2. **Work out the kind of each title.** Sources name genres differently, such as Sci-Fi, Science Fiction and Fantascienza. These are brought back to 16 kinds. German, French, Spanish, Italian, Dutch and Portuguese are known besides English.
3. **Choose the themed channels.** There are 30 of them, always the same. Each has a rule, such as "comedy series of up to 35 minutes", and a number of titles and hours that it needs. Two with nearly the same titles become one.
4. **Find ideas for dynamic channels.** Every idea in the lists below is tried on the library. Decades, familiar faces and genres of one's own are read from the library itself.
5. **Make each idea varied.** Films that belong together may be a third of a channel, and films with the same actor half. The ones that people like least are left out first. So a channel is never about one series, one row of films or one actor.
6. **Drop what is too small, too much alike or says nothing.** Too small is below the number in [the table](../modules/channels/README.md#dynamic-up-to-70). Too much alike is sharing 70% with another channel. An idea that fits more than 70% of the library says nothing.
7. **Share the places.** Each sort of idea gets one place in turn, the best first, up to 70 in all and at most one for every 4 titles.
8. **Keep what was there.** A channel that existed yesterday keeps its name and number until it is well below what it needs, so that nobody has to look for it again.
9. **Fill two weeks.** What already has a time keeps it.

### Where the ideas come from

| Ideas | Where | How they are made |
|---|---|---|
| Themed channels and the names of their evenings | [Lineup.cs](../modules/channels/server/Lineup.cs) | Fixed list, each with a rule |
| Subjects, such as Time Travel | `Subjects` in [Groups.cs](../modules/channels/server/Groups.cs) | Fixed list of words to look for in names and tags |
| Two genres, such as Romantic Comedy | `Pairs` in Groups.cs | Fixed list |
| What films are like, such as Quick Watch | `Moods` in Groups.cs | Fixed rules: length, score, rating, genre |
| Kinds of show, such as Case of the Week | `Shows` in Groups.cs | Fixed rules |
| Actors and directors, such as 80s Action Heroes | `People` in Groups.cs | **Fixed lists of names** |
| Studios and networks, such as British Telly | `Makers` in Groups.cs | **Fixed lists of names** |
| Parts of the world | `Regions` in Groups.cs | Fixed lists of countries |
| Decades, and genres in a decade | [Dynamic.cs](../modules/channels/server/Dynamic.cs) | From the years in the library |
| Familiar Faces, The Usual Directors | Dynamic.cs | From whoever is most often in the library |
| Genres that Lounge does not know | Dynamic.cs | From the library, under their own name |

## What very different libraries get

These collections are made up in [the tests](../tests/modules/channels/unit/CollectionsTests.cs), and checked with every change.

| Collection | Titles | Themed | Dynamic |
|---|---|---|---|
| A bit of everything | 820 | 26 | 68 |
| Very large | 10,000 | 26 | 66 |
| Only anime | 115 | 13 | 19 |
| Only for children | 125 | 13 | 30 |
| Only documentaries | 85 | 8 | 12 |
| Films from before 1970 | 180 | 11 | 21 |
| Mostly from India | 170 | 15 | 28 |
| With details in German | 170 | 15 | 30 |
| Only series | 60 | 19 | 15 |
| Nothing known but the names | 120 | 3 | 2 |
| Just started | 14 | 6 | 0 |

A real library gets other numbers. What counts most is how much Jellyfin knows of it:

| What is missing | What it costs | What helps |
|---|---|---|
| Tags | Most subjects, and themed channels such as Superheroes. Names of titles are still searched | Turn on the TMDB source for the library in Jellyfin, and refresh its metadata |
| Tags in English | The same. TMDB's tags are in English in every language, but tags from other sources may not be | The same |
| Genres | Nearly everything but decades, Quick Watch and the channels for all | The same |
| Genres in another language than the seven above | They still get channels, each under its own name, but not the themed ones | Add the words to `Kinds` in Lineup.cs |
| Ratings | Family stays empty, and nothing is held back by day. Jellyfin's own list of ratings is used, for every country it knows | Set the country of the library in Jellyfin |
| Countries | World Cinema and parts of the world | Refresh the metadata |
| Cast | Channels of actors and directors. Decades, genres and subjects take their places | Refresh the metadata |

The lists of names lean towards American and British films and television. In a library from elsewhere those channels are not made, and **Familiar Faces**, **The Usual Directors**, decades, genres and subjects take over.

## Upkeep

### What moves along by itself

- **Fresh** is this year and last year, **New Shows** the last five years, and **Retro TV** more than 35 years ago.
- **Every new decade** gets its channels as soon as the library has enough of it: 2030s TV, 2030s Comedy.
- **Familiar Faces** and **The Usual Directors** follow whatever is added.
- **New genres** get a channel under their own name.
- **Holidays** comes on November 20 and goes on January 1.
- Channels appear and go as the library grows or shrinks.

### What somebody has to look at

| What | Where | How often | What happens when nobody does |
|---|---|---|---|
| **Actors and directors.** Above all Action Stars Today, Comedy Legends, Leading Ladies and Famous Directors | `People` in Groups.cs | Once a year | New stars are missing, and "Today" gets old |
| **Studios and networks.** They are founded, renamed and sold, such as HBO Max and Max | `Makers` in Groups.cs | Once a year | Newer series are missing on Prestige TV and others |
| **Subjects.** TMDB's users add and rename tags | `Subjects` in Groups.cs, and `About(...)` in Lineup.cs | Every two years | A subject finds fewer titles. New subjects are missing |
| **The decades of the themed channels:** Classics, The 80s and The 90s | Lineup.cs | Every ten years | Later decades are only dynamic channels, which is fine too |
| **Words for genres**, when a source gets new ones or for another language | `Kinds` in Lineup.cs | When the server's log lists them, see below | They get a channel of their own, but are not on the themed ones |
| **Jellyfin itself:** how it saves what was watched | [Tuned.cs](../modules/channels/server/Tuned.cs), [Reports.cs](../modules/channels/server/Reports.cs) | With every new version of Jellyfin. The tests on a real server notice it | A channel could count as watched |

Countries, pairs of genres, lengths and scores hardly ever need a change.

### How to see what is out of date

After it starts, and once a day, the server writes two lines to Jellyfin's log (Dashboard > Logs):

```
Lounge planned 25 themed TV channels and 58 made for this library of 250 titles, in 1700 ms: 2 Lounge Mix, 3 Movie Channel, …
Of these, 3 have no genre, 12 no tags, 40 no parental rating and 5 no country. Genres that belong to no kind: Stand-Up 6, Heimatfilm 4
```

- **A lot without tags or genres:** the library needs a metadata refresh, not Lounge.
- **A genre that belongs to no kind, with many titles:** add its word to `Kinds`.
- **A channel that everybody knows should be there is not in the list:** it does not have enough titles, or shares 70% with another one.

### How to change the lists

- **Add a name to a list:** exactly as TMDB writes it, such as "Robert Downey Jr.".
- **Add a subject:** a name, one line about it and its words, in small letters. A word starts where a word in a tag does, so "robot" finds "robots". A space at its end makes it whole: "cat " does not find "cathedral". Use at least one word that TMDB has as a keyword.
- **Keep to groups.** A channel is about something that several titles have in common, never about one series, one row of films or one person.
- **Renaming a dynamic channel makes a new one**, as its name is what the schedule knows it by. The old one goes, and the new one gets a new number.
- **Never change the key of a themed channel** (the first word in Lineup.cs), for the same reason.
- **Then run** `tests/run.sh unit`. It fails when two channels have the same name, when a word can never be found, when a collection in the table above gets too few channels, or when a channel is too much of one thing.
- Do not try it on a library that people watch. The schedule changes when channels do.

## Limits

- A channel can only be about what the metadata says. A film without the tag "time travel" is not on Time Travel, unless its name has the words.
- The names of channels and evenings are in English.
- The rule about too much of one actor only covers films, as Jellyfin's cast of a series is that of the whole series.
- What is new in the library first comes up after about two weeks, except on a channel that is new too.
