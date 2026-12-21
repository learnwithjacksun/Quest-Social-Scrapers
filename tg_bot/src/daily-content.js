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
  "Light from the Sun takes about 8 minutes 20 seconds to reach you. You're always seeing the past.",
  "Energy can't be created or destroyed, only changed. First law of thermodynamics. Use yours well.",
  "Every action has an equal and opposite reaction. Newton's third law. Applies to people too.",
  "An object in motion stays in motion. Newton's first law. So start moving.",
  "Left alone, things drift into disorder. Second law of thermodynamics. That's why your room is a mess.",
  "Octopuses have three hearts and blue blood. Overachievers.",
  "A day on Venus is longer than its year.",
  "Sharks are older than trees. By about 50 million years.",
  "Bananas are berries. Strawberries aren't. Botany is chaos.",
  "Lightning is about five times hotter than the surface of the Sun.",
  "Earth's inner core is roughly as hot as the surface of the Sun.",
  "Water expands when it freezes. That's why ice floats and lakes don't freeze solid.",
  "Sound travels about four times faster in water than in air.",
  "Diamonds and pencil lead are both pure carbon. Same stuff, different pressure.",
  "A teaspoon of neutron star would weigh around a billion tonnes on Earth.",
  "Some bamboo grows almost a metre in a day.",
  "Your brain is about 2% of your weight but uses around 20% of your energy.",
  "Coral reefs cover under 1% of the ocean floor but host about a quarter of sea life.",
  "A 2,000-year-old date palm seed was sprouted in 2005. Patience pays.",
  "Muscles grow while you recover, not while you lift. Rest is part of the work.",
  "Trees can pass nutrients to each other through underground fungus networks.",
  "A honeybee makes about a twelfth of a teaspoon of honey in its whole life. Small work adds up.",
];

export const MINDSET = [
  "What you focus on grows. Pick carefully.",
  "Energy flows where attention goes. Stop giving it to nonsense.",
  "Talk to yourself like someone you actually like.",
  "Act like the version of you that already made it. They don't hit snooze.",
  "You don't get what you want. You get what you're ready for. Get ready.",
  "Picture it clearly, then go do the boring work. The boring work is the magic.",
  "Gratitude first, complaints later. Works weirdly well.",
  "Decide what you want. Then stop acting surprised when you have to work for it.",
  "Small wins stack. Stack one today.",
  "Your thoughts are rehearsals. Rehearse the good ending.",
  "Believe it a little, work for it a lot.",
  "What you expect, you start noticing. Expect good stuff.",
];

export const MOTIVATION = [
  "Nobody's coming to save you. Good news: you don't need them.",
  "Do it tired. Do it bored. Just do it.",
  "Discipline is doing it when it's not fun. That's the whole secret.",
  "One thing today. Just one. Go.",
  "Your future self is watching. Don't be mid.",
  "Comfort is nice. It's also where dreams take naps.",
  "You're not behind. You're just not started yet. Start.",
  "Consistency beats motivation. Motivation is a guest. Show up anyway.",
  "Small steps still count as moving.",
  "Nobody remembers who almost did it.",
  "Less scrolling, more doing. Says the bot. I know.",
];

export const VIBE_INTROS = ["Free wisdom, no charge:", "Today's brain food:", "Read this, then go:", "Lowkey important:", "Sit with this one:"];

export const FALLBACK = {
  morning: [
    "Morning {name}. Get up, the day won't win itself.",
    "Rise, {name}. Or don't. But you should.",
    "GM. Coffee, then conquer.",
    "Morning. Your bed called, I said you're busy.",
    "Wake up {name}, opportunities don't do lie-ins.",
    "New day. Same you, but upgraded. Go.",
  ],
  night: [
    "Night {name}. Put the phone down. Yes, you.",
    "Sleep. The links will still be here tomorrow.",
    "GN {name}. Rest is part of the grind.",
    "Lights off. Doomscrolling won't fix anything.",
    "Go to bed {name}. I'll guard the downloads.",
    "Night. Tomorrow's problems can wait till tomorrow.",
  ],
  nudge: [
    "What are you up to, {name}?",
    "You alive or just lurking?",
    "Texting your crush again? Simp behaviour. 😂",
    "The links won't download themselves, {name}.",
    "It's quiet. Too quiet. You good?",
    "You ghosting me now, {name}?",
    "Seen anything worth saving today? Send it.",
    "Bored? Say \"find\" and something. I'll dig.",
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
  if (kind === "nature") return { kind, text: `🌍 Law of nature:\n\n${at(NATURE)}` };
  if (kind === "mindset") return { kind, text: `🧠 ${intro}\n\n${at(MINDSET)}` };
  return { kind, text: `🔥 ${intro}\n\n${at(MOTIVATION)}` };
}
