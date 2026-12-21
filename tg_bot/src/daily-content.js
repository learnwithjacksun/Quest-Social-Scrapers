/**
 * What Jackson sends on his own: curated, so nothing is made up.
 * Quotes only with a solid attribution (proverbs are labelled as proverbs); facts are standard
 * science; mindset lines are framed as mindset, not as fact. The AI only writes fresh
 * morning / night / nudge lines (ai.js dailyLines); these lists are the fallback.
 * {name} is replaced with what the person likes to be called.
 */

export const QUOTES = [
  ["Waste no more time arguing about what a good man should be. Be one.", "Marcus Aurelius"],
  ["The happiness of your life depends upon the quality of your thoughts.", "Marcus Aurelius"],
  ["We suffer more often in imagination than in reality.", "Seneca"],
  ["It is not that we have a short time to live, but that we waste a lot of it.", "Seneca"],
  ["Men are disturbed not by things, but by the views which they take of things.", "Epictetus"],
  ["First say to yourself what you would be; and then do what you have to do.", "Epictetus"],
  ["A journey of a thousand miles begins with a single step.", "Lao Tzu"],
  ["Knowing others is intelligence; knowing yourself is true wisdom.", "Lao Tzu"],
  ["To know what you know and what you do not know, that is true knowledge.", "Confucius"],
  ["The unexamined life is not worth living.", "Socrates"],
  ["He who has a why to live can bear almost any how.", "Friedrich Nietzsche"],
  ["We are what we repeatedly do. Excellence, then, is not an act, but a habit.", "Will Durant"],
  ["Education is the most powerful weapon which you can use to change the world.", "Nelson Mandela"],
  ["I learned that courage was not the absence of fear, but the triumph over it.", "Nelson Mandela"],
  ["We may encounter many defeats but we must not be defeated.", "Maya Angelou"],
  ["Genius is one percent inspiration and ninety-nine percent perspiration.", "Thomas Edison"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
  ["Stay hungry. Stay foolish.", "Steve Jobs"],
  ["I am not a product of my circumstances. I am a product of my decisions.", "Stephen Covey"],
  ["You miss 100% of the shots you don't take.", "Wayne Gretzky"],
  ["Everybody has a plan until they get punched in the mouth.", "Mike Tyson"],
  ["Float like a butterfly, sting like a bee.", "Muhammad Ali"],
  ["Discipline equals freedom.", "Jocko Willink"],
  ["Whether you think you can, or you think you can't, you're right.", "Henry Ford"],
  ["If you want to go fast, go alone. If you want to go far, go together.", "African proverb"],
  ["Until the lion learns to write, tales of the hunt shall always glorify the hunter.", "African proverb"],
  ["When the music changes, so does the dance.", "Hausa proverb"],
  ["The best time to plant a tree was 20 years ago. The second best time is now.", "Proverb"],
];

export const NATURE = [
  "light from the sun takes about 8 minutes 20 seconds to reach you. you're always seeing the past.",
  "energy can't be created or destroyed, only changed. first law of thermodynamics. use yours well.",
  "every action has an equal and opposite reaction. newton's third law. applies to people too.",
  "an object in motion stays in motion. newton's first law. so start moving.",
  "left alone, things drift into disorder. second law of thermodynamics. that's why your room is a mess.",
  "octopuses have three hearts and blue blood. overachievers.",
  "a day on venus is longer than its year.",
  "sharks are older than trees. by about 50 million years.",
  "bananas are berries. strawberries aren't. botany is chaos.",
  "lightning is about five times hotter than the surface of the sun.",
  "earth's inner core is roughly as hot as the surface of the sun.",
  "water expands when it freezes. that's why ice floats and lakes don't freeze solid.",
  "sound travels about four times faster in water than in air.",
  "diamonds and pencil lead are both pure carbon. same stuff, different pressure.",
  "a teaspoon of neutron star would weigh around a billion tonnes on earth.",
  "some bamboo grows almost a metre in a day.",
  "your brain is about 2% of your weight but uses around 20% of your energy.",
  "coral reefs cover under 1% of the ocean floor but host about a quarter of sea life.",
  "a 2,000-year-old date palm seed was sprouted in 2005. patience pays.",
  "muscles grow while you recover, not while you lift. rest is part of the work.",
  "trees can pass nutrients to each other through underground fungus networks.",
  "a honeybee makes about a twelfth of a teaspoon of honey in its whole life. small work adds up.",
];

export const MINDSET = [
  "what you focus on grows. pick carefully.",
  "energy flows where attention goes. stop giving it to nonsense.",
  "talk to yourself like someone you actually like.",
  "act like the version of you that already made it. they don't hit snooze.",
  "you don't get what you want. you get what you're ready for. get ready.",
  "picture it clearly, then go do the boring work. the boring work is the magic.",
  "gratitude first, complaints later. works weirdly well.",
  "decide what you want. then stop acting surprised when you have to work for it.",
  "small wins stack. stack one today.",
  "your thoughts are rehearsals. rehearse the good ending.",
  "believe it a little, work for it a lot.",
  "what you expect, you start noticing. expect good stuff.",
];

export const MOTIVATION = [
  "nobody's coming to save you. good news: you don't need them.",
  "do it tired. do it bored. just do it.",
  "discipline is doing it when it's not fun. that's the whole secret.",
  "one thing today. just one. go.",
  "your future self is watching. don't be mid.",
  "comfort is nice. it's also where dreams take naps.",
  "you're not behind. you're just not started yet. start.",
  "consistency beats motivation. motivation is a guest. show up anyway.",
  "small steps still count as moving.",
  "nobody remembers who almost did it.",
  "less scrolling, more doing. says the bot. i know.",
];

export const VIBE_INTROS = ["free wisdom, no charge:", "today's brain food:", "read this, then go:", "lowkey important:", "sit with this one:"];

export const FALLBACK = {
  morning: [
    "morning {name}. get up, the day won't win itself.",
    "rise, {name}. or don't. but you should.",
    "gm. coffee, then conquer.",
    "morning. your bed called, i said you're busy.",
    "wake up {name}, opportunities don't do lie-ins.",
    "new day. same you, but upgraded. go.",
  ],
  night: [
    "night {name}. put the phone down. yes, you.",
    "sleep. the links will still be here tomorrow.",
    "gn {name}. rest is part of the grind.",
    "lights off. doomscrolling won't fix anything.",
    "go to bed {name}. i'll guard the downloads.",
    "night. tomorrow's problems can wait till tomorrow.",
  ],
  nudge: [
    "what are you up to, {name}?",
    "you alive or just lurking?",
    "texting your crush again? simp behaviour. 😂",
    "the links won't download themselves, {name}.",
    "it's quiet. too quiet. you good?",
    "you ghosting me now, {name}?",
    "seen anything worth saving today? send it.",
    "bored? say \"find\" and something. i'll dig.",
  ],
};

/** The day's vibe: a quote, a law of nature, a mindset line or a motivation line, chosen by the day. */
export function vibeOfTheDay(dayIndex, salt = 0) {
  const kinds = ["quote", "nature", "mindset", "motivation"];
  const kind = kinds[(dayIndex + salt) % kinds.length];
  const at = (list) => list[(Math.floor(dayIndex / kinds.length) * 7 + salt) % list.length];
  const intro = at(VIBE_INTROS);
  if (kind === "quote") {
    const [q, who] = at(QUOTES);
    return { kind, text: `💡 ${intro}\n\n"${q}"\n— ${who}` };
  }
  if (kind === "nature") return { kind, text: `🌍 law of nature:\n\n${at(NATURE)}` };
  if (kind === "mindset") return { kind, text: `🧠 ${intro}\n\n${at(MINDSET)}` };
  return { kind, text: `🔥 ${intro}\n\n${at(MOTIVATION)}` };
}
