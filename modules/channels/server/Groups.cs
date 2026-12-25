namespace Jellyfin.Plugin.Lounge.Channels;

/// <summary>
/// What the channels that are made for a library can be about. Each is a group: none is about one series, one row of films, or one actor.
/// A word starts where a word in a name or a tag does. With a space after it, it has to be the whole word.
/// </summary>
internal static class Groups
{
    private const long Minute = 60_000;

    /// <summary>Gets subjects, by the words in names and tags.</summary>
    public static (string Name, string About, string[] Words)[] Subjects { get; } =
    [
        ("Time Travel", "Yesterday, tomorrow and back again", ["time travel", "time machine", "time loop"]),
        ("Dystopia", "The future did not go well", ["dystopia", "post-apocalyptic", "cyberpunk", "totalitarian"]),
        ("Zombies", "They are slow, but there are many", ["zombie", "undead"]),
        ("Vampires", "Best watched after sunset", ["vampire", "dracula"]),
        ("Robots & AI", "Machines with ideas of their own", ["robot", "artificial intelligence", "android", "cyborg"]),
        ("Magic & Dragons", "Wizards, quests and very old swords", ["magic", "dragon", "wizard", "witch", "sword and sorcery", "elf ", "elves"]),
        ("Martial Arts", "Settled by hand", ["martial arts", "kung fu", "samurai", "ninja", "karate"]),
        ("On the Road", "It is about the journey", ["road trip", "road movie", "car chase", "truck"]),
        ("High School", "Lockers, crushes and detention", ["high school", "school", "teen movie", "coming of age"]),
        ("Serial Killers", "Lock the door first", ["serial killer", "psychopath", "slasher"]),
        ("On the High Seas", "Pirates, ships and submarines", ["pirate", "submarine", "shipwreck", "sailor", "naval"]),
        ("Courtroom", "All rise", ["courtroom", "lawyer", "trial", "attorney"]),
        ("Behind Bars", "Getting in was the easy part", ["prison", "jail", "convict"]),
        ("Gangsters", "Family business", ["gangster", "mafia", "mobster", "organized crime", "yakuza"]),
        ("Revenge", "It was personal", ["revenge", "vengeance", "vigilante", "assassin", "hitman"]),
        ("Holding Out", "Alone against all of nature", ["survival", "wilderness", "stranded", "deserted island", "disaster"]),
        ("Buddies", "Two who should not get along, and do", ["buddy", "friendship", "bromance"]),
        ("Based on a True Story", "More or less how it went", ["based on true story", "based on a true story", "biography", "historical figure"]),
        ("From the Page", "They read the book first", ["based on novel", "based on young adult novel", "based on play", "based on short story"]),
        ("From the Comics", "Panel by panel", ["based on comic", "based on graphic novel", "based on manga"]),
        ("Press Start", "Video games that left the console", ["based on video game", "video game"]),
        ("Haunted", "Something is in the house", ["haunted", "ghost", "possession", "exorcism", "demon"]),
        ("Creatures Great & Small", "Dogs, horses and other good company", ["dog ", "dogs ", "horse ", "horses ", "animal", "cat ", "cats ", "penguin", "talking animal", "anthropomorphism"]),
        ("Game Day", "Underdogs, rivals and the final whistle", ["sport", "boxing", "football", "baseball", "basketball", "hockey", "soccer", "racing", "olympic"]),
        ("Hospital", "The doctor will see you now", ["hospital", "doctor", "surgeon", "medical"]),
        ("In the Kitchen", "Not on an empty stomach", ["cooking", "chef", "restaurant", "food"]),
        ("Weddings", "Something always goes wrong", ["wedding", "bride", "marriage"]),
        ("New York", "The city is in all of them", ["new york"]),
        ("London", "Mind the gap", ["london"]),
        ("Small Towns", "Everybody knows everybody", ["small town", "village"]),
        ("Parodies", "They are not taking this seriously", ["parody", "spoof", "satire", "mockumentary"]),
        ("Aliens Among Us", "They come in peace, or not", ["alien", "extraterrestrial", "ufo ", "first contact"]),
        ("Cops & Detectives", "Two days from retirement", ["police", "detective", "cop ", "fbi ", "homicide", "investigation"]),
        ("Undercover", "Nobody is who they say they are", ["undercover", "secret identity", "double life", "impostor", "mole "]),
        ("Conspiracies", "It goes all the way to the top", ["conspiracy", "cover-up", "corruption", "whistleblower"]),
        ("Kidnapped", "There is a call, and a demand", ["kidnapping", "hostage", "abduction", "ransom", "missing person"]),
        ("Treasure Hunts", "The map is only the beginning", ["treasure", "archaeolog", "lost civilization", "ancient artifact", "quest ", "expedition"]),
        ("Myths & Legends", "Gods, heroes and prophecies", ["mythology", "legend ", "greek myth", "norse", "prophecy", "gods "]),
        ("Fairy Tales", "Once upon a time", ["fairy tale", "princess", "castle", "enchant", "curse"]),
        ("Knights & Kings", "Crowns, sieges and heavy armour", ["knight ", "knights ", "medieval", "middle ages", "kingdom", "sword fight", "royalty"]),
        ("Mad Science", "Nobody asked whether they should", ["experiment", "scientist", "mutation", "mutant", "genetic", "virus", "clone", "cloning"]),
        ("Parallel Worlds", "Almost the same as this one", ["parallel world", "parallel universe", "alternate", "multiverse", "virtual reality", "simulated reality", "another world", "isekai"]),
        ("Mind Games", "Do not trust the narrator", ["amnesia", "memory loss", "hallucination", "dream", "paranoia", "split personality", "plot twist", "insanity", "mental illness"]),
        ("Supernatural", "There is no explanation for it", ["supernatural", "occult", "paranormal", "psychic", "telekinesis", "telepathy"]),
        ("Family Matters", "You cannot choose them", ["father son", "mother daughter", "father daughter", "mother son", "sibling", "brother", "sister", "dysfunctional family", "parent child", "family relationships"]),
        ("Love Stories", "Will they, won't they", ["love triangle", "falling in love", "love at first sight", "forbidden love", "love affair", "first love", "romance"]),
        ("Unlikely Heroes", "Nobody expected much of them", ["underdog", "unlikely hero", "anti hero", "antihero", "chosen one", "loser", "misfit"]),
        ("Orphans & Outsiders", "They find a family on the way", ["orphan", "outcast", "outsider", "adoption", "runaway", "loneliness"]),
        ("Fast Cars", "Seat belts on", ["car race", "street race", "car chase", "race car", "automobile", "stunt", "motorcycle"]),
        ("Up in the Air", "Please return to your seats", ["airplane", "pilot ", "aircraft", "airport", "helicopter", "fighter pilot"]),
        ("All Aboard", "Trains, and trouble in the next carriage", ["train ", "railway", "railroad", "subway"]),
        ("Big Explosions", "Stand back", ["explosion", "bomb", "terrorist", "terrorism", "one man army", "shootout", "gunfight"]),
        ("Soldiers & Mercenaries", "The mission comes first", ["soldier", "mercenary", "special forces", "military", "commando", "u.s. army", "u.s. navy", "veteran"]),
        ("Outlaws & Bounty Hunters", "Wanted, and on the run", ["bounty hunter", "outlaw", "fugitive", "on the run", "gunslinger", "bandit"]),
        ("Money, Money, Money", "Rich, poor, and trying to swap", ["wall street", "wealth", "millionaire", "billionaire", "greed", "gambling", "casino", "con man", "con artist"]),
        ("Office Hours", "It could have been an email", ["office ", "workplace", "boss ", "business", "journalist", "newspaper", "reporter"]),
        ("On Stage", "Music, dancing and nerves", ["musician", "singer", "dance", "dancing", "rock star", "rock band", "theatre", "theater", "show business", "concert"]),
        ("Wish You Were Here", "Sun, sand and something going wrong", ["vacation", "beach", "hotel", "tourist", "island", "summer"]),
        ("Snowed In", "Wear something warm", ["snow", "arctic", "antarctic", "winter", "alaska", "avalanche"]),
        ("Desert Heat", "There is no shade for miles", ["desert ", "sahara", "egypt", "middle east", "arizona", "nevada", "las vegas"]),
        ("Into the Jungle", "Something moved", ["jungle", "rainforest", "africa", "safari", "vietnam"]),
        ("California Dreaming", "Sunshine, studios and traffic", ["los angeles", "california", "hollywood", "san francisco"]),
        ("Tokyo Nights", "Neon, noodles and the last train", ["tokyo", "japan"]),
        ("City Breaks", "Paris, Rome and other places with a plot", ["paris ", "paris,", "rome ", "rome,", "venice", "italy", "berlin", "spain"]),
        ("Remakes", "You have seen it before, but not like this", ["remake", "reboot"]),
        ("Stay for the Credits", "There is something after them", ["aftercreditsstinger", "duringcreditsstinger"]),
        ("Directed by Women", "Films and series that women made", ["woman director"]),
        ("One Wild Night", "It was supposed to be a quiet one", ["one night", "party ", "hangover", "bachelor party", "nightclub"]),
        ("Monster Hunters", "Somebody has to do it", ["monster hunter", "demon hunter", "exorcist", "slayer", "ghost hunter", "shinigami", "demon"]),
        ("Super Teams", "Better together, after some arguing", ["superhero team", "team ", "teamwork", "ensemble cast", "alliance"]),
        ("Kids in Charge", "The grown-ups are no help", ["child hero", "kids ", "children", "childhood", "babysitter", "summer camp", "little boy", "little girl"])
    ];

    /// <summary>Gets two kinds that go well together.</summary>
    public static (string Name, string About, string One, string Other)[] Pairs { get; } =
    [
        ("Romantic Comedy", "They hate each other at first", Kinds.Romance, Kinds.Comedy),
        ("Action Comedy", "Punches and punchlines", Kinds.Action, Kinds.Comedy),
        ("Sci-Fi Horror", "It came from somewhere else", Kinds.SciFi, Kinds.Horror),
        ("Sci-Fi Action", "Big ideas, bigger explosions", Kinds.SciFi, Kinds.Action),
        ("Crime Drama", "Nobody comes out of it clean", Kinds.Crime, Kinds.Drama),
        ("Action Thrillers", "The clock is ticking", Kinds.Action, Kinds.Crime),
        ("Dark Comedy", "You should not be laughing", Kinds.Crime, Kinds.Comedy),
        ("Horror Comedy", "Scream, then laugh", Kinds.Horror, Kinds.Comedy),
        ("Romantic Drama", "Bring tissues", Kinds.Romance, Kinds.Drama),
        ("Dramedy", "A little of both", Kinds.Drama, Kinds.Comedy),
        ("Animated Adventures", "Drawn, and drawn into something", Kinds.Animation, Kinds.Action),
        ("Animated Comedy", "Drawn that way", Kinds.Animation, Kinds.Comedy),
        ("Psychological Horror", "It may all be in their head", Kinds.Horror, Kinds.Crime),
        ("Family Adventures", "For everyone on the sofa", Kinds.Family, Kinds.Action),
        ("Historical Drama", "Costumes and consequences", Kinds.History, Kinds.Drama),
        ("Family Comedy", "Jokes for every age", Kinds.Family, Kinds.Comedy),
        ("Sci-Fi Comedy", "The future is ridiculous", Kinds.SciFi, Kinds.Comedy),
        ("Heartfelt Sci-Fi", "Big questions, small people", Kinds.SciFi, Kinds.Drama),
        ("Dark Tales", "It does not end well", Kinds.Horror, Kinds.Drama),
        ("Epic Battles", "Thousands on each side", Kinds.War, Kinds.Action),
        ("Adventure & Romance", "Kissing, between two explosions", Kinds.Romance, Kinds.Action)
    ];

    /// <summary>Gets kinds that have enough for a decade of their own.</summary>
    public static (string Name, string Kind)[] Genres { get; } =
    [
        ("Comedy", Kinds.Comedy), ("Drama", Kinds.Drama), ("Action", Kinds.Action), ("Sci-Fi", Kinds.SciFi), ("Thrillers", Kinds.Crime),
        ("Horror", Kinds.Horror), ("Romance", Kinds.Romance), ("Animation", Kinds.Animation), ("Family", Kinds.Family)
    ];

    /// <summary>Gets kinds of series. Each channel has several of them.</summary>
    public static (string Name, string About, Func<Title, bool> Fits)[] Shows { get; } =
    [
        ("Binge-Worthy Dramas", "One more, and then to bed", t => t.Is(Kinds.Drama) && !Drawn(t)),
        ("Action Hour", "Series with a chase in every episode", t => t.Is(Kinds.Action) && !Drawn(t)),
        ("Other Worlds", "Science fiction and fantasy, by the season", t => t.Is(Kinds.SciFi) && !Drawn(t)),
        ("Case of the Week", "Series that solve it before the credits", t => t.Is(Kinds.Crime) && !Drawn(t)),
        ("Animated Shows", "Drawn, and with many episodes", t => t.Is(Kinds.Animation) && !t.Is(Kinds.Anime)),
        ("Anime Battles", "Power levels, rivals and very long fights", t => t.Is(Kinds.Anime) && t.Is(Kinds.Action)),
        ("Anime Fantasy", "Other worlds, slimes and swords", t => t.Is(Kinds.Anime) && t.Is(Kinds.SciFi)),
        ("Anime Comedy", "Loud, quick and silly", t => t.Is(Kinds.Anime) && t.Is(Kinds.Comedy)),
        ("Anime Drama", "It starts quietly, and then it hurts", t => t.Is(Kinds.Anime) && t.Is(Kinds.Drama)),
        ("Retro TV", "Series from before 1990", t => t.Year is > 0 and < 1990),
        ("90s TV", "Series that began in the 90s", t => t.Year is >= 1990 and < 2000),
        ("2000s TV", "Series that began between 2000 and 2009", t => t.Year is >= 2000 and < 2010),
        ("2010s TV", "Series that began between 2010 and 2019", t => t.Year is >= 2010 and < 2020),
        ("New Shows", "Series that began in 2020 or later", t => t.Year >= 2020),
        ("Short Episodes", "Half an hour at most", t => t.Usual <= 32 * Minute),
        ("Long Runners", "Series with a hundred episodes or more", t => t.Parts.Count >= 100),
        ("One Season Wonders", "Short, and over too soon", t => t.Parts.Count <= 14 && t.Parts.Select(p => p.Season).Distinct().Count() == 1)
    ];

    /// <summary>Gets what films are like, whatever they are about.</summary>
    public static (string Name, string About, Func<Title, bool> Fits)[] Moods { get; } =
    [
        ("Quick Watch", "Films of an hour and a half or so", t => t.Milliseconds <= 95 * Minute),
        ("Epic Length", "Films that need an intermission", t => t.Milliseconds >= 145 * Minute),
        ("Guilty Pleasures", "The critics were not kind. You might be", t => t.Facts.Score is > 0 and < 6),
        ("Crowd Pleasers", "Easy to like, and hard to turn off", t => t.Facts.Score is >= 6.5 and < 7.8 && t.Is(Kinds.Comedy, Kinds.Action, Kinds.Family) && !t.Is(Kinds.Horror)),
        ("After Dark", "Films for when the children are asleep", t => t.Adult),
        ("Feel-Good Films", "Nothing really bad happens", t => t.Is(Kinds.Comedy, Kinds.Family, Kinds.Romance) && !t.Is(Kinds.Horror, Kinds.Crime, Kinds.War) && !t.Adult && t.Facts.Score >= 6.3),
        ("Edge of Your Seat", "Suspense from start to end", t => t.Is(Kinds.Crime) && !t.Is(Kinds.Comedy, Kinds.Animation) && t.Facts.Score >= 6.5)
    ];

    /// <summary>Gets actors or directors who fit together. At least three of them have to be there.</summary>
    public static (string Name, string About, bool Direct, HashSet<string> Who)[] People { get; } =
    [
        ("80s Action Heroes", "Stallone, Schwarzenegger, Willis and company", false, ["Sylvester Stallone", "Arnold Schwarzenegger", "Bruce Willis", "Jean-Claude Van Damme", "Chuck Norris", "Steven Seagal", "Dolph Lundgren", "Mel Gibson", "Kurt Russell", "Carl Weathers", "Danny Glover", "Wesley Snipes"]),
        ("Comedy Legends", "They only have to look at the camera", false, ["Jim Carrey", "Robin Williams", "Bill Murray", "Eddie Murphy", "Adam Sandler", "Will Ferrell", "Ben Stiller", "Steve Martin", "Mike Myers", "Chevy Chase", "John Candy", "Leslie Nielsen", "Dan Aykroyd", "Whoopi Goldberg", "Jack Black", "Melissa McCarthy", "Rowan Atkinson", "Gene Wilder", "Mel Brooks", "Owen Wilson", "Seth Rogen"]),
        ("Tough Guys", "Few words, and a long stare", false, ["Clint Eastwood", "John Wayne", "Charles Bronson", "Lee Marvin", "Steve McQueen", "James Coburn", "Gene Hackman", "Lee Van Cleef", "Burt Reynolds", "Robert Mitchum", "Sean Connery", "Yul Brynner", "Kirk Douglas", "Burt Lancaster"]),
        ("Action Stars Today", "Somebody took something of theirs", false, ["Jason Statham", "Dwayne Johnson", "Vin Diesel", "Keanu Reeves", "Tom Cruise", "Daniel Craig", "Chris Hemsworth", "Chris Evans", "Matt Damon", "Gerard Butler", "Liam Neeson", "Ryan Reynolds", "Milla Jovovich", "Tom Hardy", "Hugh Jackman", "Mark Wahlberg", "Chris Pratt", "Charlize Theron", "Scarlett Johansson"]),
        ("Leading Ladies", "The film is theirs", false, ["Meryl Streep", "Julia Roberts", "Sandra Bullock", "Nicole Kidman", "Cate Blanchett", "Sigourney Weaver", "Jodie Foster", "Natalie Portman", "Angelina Jolie", "Scarlett Johansson", "Charlize Theron", "Emma Stone", "Anne Hathaway", "Jennifer Lawrence", "Kate Winslet", "Michelle Pfeiffer", "Cameron Diaz", "Drew Barrymore", "Reese Witherspoon", "Amy Adams", "Margot Robbie", "Uma Thurman", "Milla Jovovich", "Keira Knightley", "Emma Watson", "Halle Berry", "Demi Moore", "Jamie Lee Curtis"]),
        ("Hollywood Heavyweights", "There is an award on the shelf", false, ["Robert De Niro", "Al Pacino", "Anthony Hopkins", "Jack Nicholson", "Dustin Hoffman", "Morgan Freeman", "Denzel Washington", "Tom Hanks", "Leonardo DiCaprio", "Daniel Day-Lewis", "Michael Caine", "Harrison Ford", "Johnny Depp", "Brad Pitt", "Christian Bale", "Samuel L. Jackson", "Gary Oldman", "Russell Crowe", "Matthew McConaughey", "Joaquin Phoenix", "George Clooney"]),
        ("Golden Age Stars", "Hats, cigarettes and perfect lighting", false, ["Humphrey Bogart", "Cary Grant", "James Stewart", "Audrey Hepburn", "Katharine Hepburn", "Ingrid Bergman", "Marilyn Monroe", "Grace Kelly", "Marlon Brando", "Gregory Peck", "Henry Fonda", "Charlton Heston", "Paul Newman", "Elizabeth Taylor", "Bette Davis", "Clark Gable", "Judy Garland", "Gary Cooper", "Spencer Tracy", "Maureen O'Hara", "James Dean", "Doris Day", "John Wayne"]),
        ("Martial Arts Masters", "They do their own stunts", false, ["Bruce Lee", "Jackie Chan", "Jet Li", "Donnie Yen", "Michelle Yeoh", "Tony Jaa", "Sammo Hung", "Iko Uwais", "Jean-Claude Van Damme", "Chow Yun-Fat"]),
        ("Famous Directors", "You can tell who made it", true, ["Steven Spielberg", "Martin Scorsese", "Christopher Nolan", "Quentin Tarantino", "Stanley Kubrick", "Francis Ford Coppola", "Ridley Scott", "James Cameron", "David Fincher", "Denis Villeneuve", "Peter Jackson", "Joel Coen", "Wes Anderson", "Clint Eastwood", "Alfred Hitchcock", "Akira Kurosawa", "Sergio Leone", "Tim Burton", "Robert Zemeckis", "George Lucas", "Paul Thomas Anderson", "David Lynch", "Guillermo del Toro", "Danny Boyle", "Michael Mann"]),
        ("Masters of Fright", "Directors who know where you are looking", true, ["John Carpenter", "Wes Craven", "Alfred Hitchcock", "Sam Raimi", "James Wan", "George A. Romero", "Tobe Hooper", "David Cronenberg", "Dario Argento", "Mike Flanagan", "Jordan Peele", "Ari Aster", "M. Night Shyamalan", "Robert Eggers"]),
        ("Blockbuster Directors", "More of everything", true, ["Michael Bay", "Roland Emmerich", "James Cameron", "Steven Spielberg", "Tony Scott", "John McTiernan", "Richard Donner", "Zack Snyder", "J.J. Abrams", "Joss Whedon", "Anthony Russo", "Jon Favreau", "Gore Verbinski", "Paul Verhoeven", "Ron Howard", "Renny Harlin", "Paul W. S. Anderson", "Guy Ritchie", "Martin Campbell"])
    ];

    /// <summary>Gets studios and networks that made the same kind of thing.</summary>
    public static (string Name, string About, bool Film, string[] Who)[] Makers { get; } =
    [
        ("Family Animation", "From the studios that made you cry over a toy", true, ["Pixar", "Walt Disney Animation", "Walt Disney Feature Animation", "Walt Disney Productions", "DreamWorks Animation", "Illumination", "Blue Sky Studios", "Sony Pictures Animation", "Warner Bros. Animation", "Aardman", "Laika"]),
        ("Independent Spirit", "Smaller films with bigger ideas", true, ["A24", "Focus Features", "Fox Searchlight", "Searchlight Pictures", "Miramax", "Neon", "Annapurna", "Sony Pictures Classics", "Working Title", "Film4", "Orion Pictures", "Plan B"]),
        ("Prestige TV", "Series that people talk about at work", false, ["HBO", "AMC", "FX", "Showtime", "Netflix", "Apple TV", "Apple TV+", "Hulu", "Prime Video", "Amazon", "Starz"]),
        ("Network Classics", "Series from the big broadcasters", false, ["NBC", "CBS", "ABC", "FOX", "The WB", "UPN", "The CW", "CTV"]),
        ("After-School TV", "Straight home, and on the carpet", false, ["Nickelodeon", "Cartoon Network", "Disney Channel", "Kids' WB", "YTV", "Teletoon", "PBS", "Disney XD"]),
        ("British Telly", "Put the kettle on", false, ["BBC", "ITV", "ITV1", "Channel 4", "Sky", "Channel 5"])
    ];

    /// <summary>Gets parts of the world. Films that America had a part in do not count.</summary>
    public static (string Name, string About, string[] Places)[] Regions { get; } =
    [
        ("European Tour", "Films and series from all over Europe", ["France", "FR", "Germany", "DE", "West Germany", "Italy", "IT", "Spain", "ES", "Sweden", "SE", "Denmark", "DK", "Norway", "NO", "Finland", "FI", "Iceland", "IS", "Netherlands", "NL", "Belgium", "BE", "Austria", "AT", "Switzerland", "CH", "Poland", "PL", "Czech Republic", "CZ", "Portugal", "PT", "Greece", "GR", "Hungary", "HU"]),
        ("Asian Cinema", "From Seoul to Mumbai", ["Japan", "JP", "South Korea", "KR", "China", "CN", "Hong Kong", "HK", "Taiwan", "TW", "India", "IN", "Thailand", "TH", "Indonesia", "ID"]),
        ("Latin Nights", "From Mexico to Argentina, and Spain", ["Mexico", "MX", "Brazil", "BR", "Argentina", "AR", "Chile", "CL", "Colombia", "CO", "Spain", "ES", "Cuba", "CU"]),
        ("Best of British", "Made in Britain, without Hollywood", ["United Kingdom", "GB", "UK"]),
        ("Canadian Content", "Made in Canada, and sorry about nothing", ["Canada", "CA"]),
        ("Down Under", "From Australia and New Zealand", ["Australia", "AU", "New Zealand", "NZ"])
    ];

    private static bool Drawn(Title title) => title.Is(Kinds.Anime, Kinds.Animation);
}
