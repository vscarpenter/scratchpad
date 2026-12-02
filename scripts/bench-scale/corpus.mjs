// @ts-check
// The scale benchmark's notes: 300 to 3,000 words each, with headings, task
// lists, code, wikilinks, tags, and folders, plus a few pinned, archived,
// trashed, and daily notes. A given size always produces the same text.

const DAY = 86_400_000;
const DAILY_FOLDER = 'scratchpad-daily-notes';
const COMMON =
  'the of and to in a is that for it as was with be by on not he this are or his from at which but have an they you were her she there been one all we their has would when if so what out up more about into them can only other its time new some could these two may first then do any like my now over such our man me even most made after also did many before must through back years where much your way well down should because each just those people how too little state good very make world still own see men work long get here between both life being under never day same another know while last might us great old year off come since against go came right used take three';
const DOMAIN =
  'meeting roadmap quarterly budget protocol design research reading idea draft review sprint launch customer interview feedback architecture database migration release metric revenue hiring onboarding retrospective strategy journal garden recipe travel workout';
const WORDS = `${COMMON} ${DOMAIN}`.split(' ');
const TOPICS =
  'Quarterly Weekly Project Research Design Protocol Customer Reading Travel Garden Hiring Release Budget Architecture Recipe Interview Workout Strategy'.split(
    ' ',
  );
const NOUNS =
  'roadmap notes review plan ideas log summary checklist outline draft retro spec journal brief agenda'.split(' ');
const TAGS =
  'project meeting idea reading work personal journal research q3 q4 design eng hiring travel health recipe finance writing book podcast todo someday reference archive-me customer interview release infra security perf ux mobile web api data ml garden home family learning'.split(
    ' ',
  );
const FOLDER_NAMES =
  'Work Personal Research Reading Projects Meetings Journal Ideas Travel Health Finance Reference'.split(' ');

/** @typedef {{ next(): number, int(max: number): number, pick<T>(list: T[]): T, sentence(words: number): string }} Random */

/**
 * A seeded generator (mulberry32), so every run writes the same corpus.
 * @param {number} seed
 * @returns {Random}
 */
function seeded(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (/** @type {number} */ max) => Math.floor(next() * max);
  const pick = (/** @type {any[]} */ list) => list[int(list.length)];
  const sentence = (/** @type {number} */ count) => {
    const words = Array.from({ length: count }, () => pick(WORDS));
    return `${words[0][0].toUpperCase()}${words[0].slice(1)} ${words.slice(1).join(' ')}.`;
  };
  return { next, int, pick, sentence };
}

/** @param {Random} rnd @returns {[string, number]} */
function taskList(rnd) {
  const count = 3 + rnd.int(4);
  const items = Array.from(
    { length: count },
    () => (rnd.next() < 0.4 ? '- [ ] ' : '- ') + rnd.sentence(5 + rnd.int(8)),
  );
  return [items.join('\n'), count * 8];
}

/** @param {Random} rnd @param {() => string} link @returns {[string, number]} */
function paragraph(rnd, link) {
  const count = 3 + rnd.int(5);
  const sentences = Array.from({ length: count }, () => rnd.sentence(8 + rnd.int(14)));
  return [sentences.join(' ') + link(), count * 15];
}

/** @param {Random} rnd @param {() => string} link @returns {[string, number]} */
function block(rnd, link) {
  const roll = rnd.next();
  if (roll < 0.12) return [`## ${rnd.sentence(3 + rnd.int(4)).slice(0, -1)}`, 5];
  if (roll < 0.24) return taskList(rnd);
  if (roll < 0.27) return [`\`\`\`js\nconst x = ${rnd.int(100)};\nfunction f(a) { return a * x; }\n\`\`\``, 12];
  return paragraph(rnd, link);
}

/** Word counts run log-uniform from 300 to 3,000, so most notes are short. @param {Random} rnd @param {string[]} titles */
function body(rnd, titles) {
  const length = Math.round(300 * 10 ** rnd.next());
  const linking = rnd.next() < 0.35;
  // Half the links point at the first 50 notes, so a few notes collect many backlinks.
  const linked = () => titles[rnd.next() < 0.5 ? rnd.int(Math.min(50, titles.length)) : rnd.int(titles.length)];
  const link = () => (linking && rnd.next() < 0.5 ? ` See [[${linked()}]].` : '');
  const parts = [];
  for (let words = 0; words < length; ) {
    const [text, count] = block(rnd, link);
    parts.push(text);
    words += count;
  }
  return parts.join('\n\n');
}

/** @param {number} time */
function dateKey(time) {
  const day = new Date(time);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/**
 * The first 15 notes changed in the last half day, and the rest spread over two
 * years. The first eight are pinned. About 5% are archived and 2% are in Trash.
 * @param {Random} rnd @param {number} i @param {string[]} titles @param {number} now
 */
function note(rnd, i, titles, now) {
  const text = body(rnd, titles);
  const tags = [...new Set(Array.from({ length: rnd.int(5) }, () => rnd.pick(TAGS)))];
  const updatedAt = Math.round(now - (i < 15 ? rnd.next() * DAY * 0.5 : rnd.next() ** 2 * DAY * 730));
  const lifecycle = rnd.next();
  const daily = i % 150 === 7;
  const folderId = daily ? DAILY_FOLDER : rnd.next() < 0.7 ? `bench-folder-${rnd.int(12)}` : null;
  return {
    id: `bench-${i}`,
    title: titles[i],
    body: text,
    tags,
    pinned: i < 8,
    folderId,
    createdAt: updatedAt - Math.round(rnd.next() * DAY * 30),
    updatedAt,
    archivedAt: lifecycle < 0.05 && i >= 8 ? updatedAt + 1000 : null,
    deletedAt: lifecycle > 0.98 && i >= 8 ? now - Math.round(rnd.next() * DAY * 10) : null,
    lastDraftAt: null,
    dailyDate: daily ? dateKey(now - (i % 60) * DAY) : null,
    monthlyReviewMonth: null,
  };
}

/** @param {number} now */
export function folders(now) {
  const createdAt = now - 1e9;
  return FOLDER_NAMES.map((name, i) => ({
    id: `bench-folder-${i}`,
    name,
    color: null,
    sortOrder: i,
    parentId: null,
    createdAt,
    updatedAt: createdAt,
  }));
}

/**
 * Yields the corpus in batches, so no single page call carries all of it.
 * @param {number} count @param {number} now @param {number} [size]
 */
export function* noteBatches(count, now, size = 500) {
  const rnd = seeded(1234567);
  const titles = Array.from({ length: count }, (_, i) => `${rnd.pick(TOPICS)} ${rnd.pick(NOUNS)} ${i}`);
  for (let start = 0; start < count; start += size) {
    const end = Math.min(count, start + size);
    yield Array.from({ length: end - start }, (_, offset) => note(rnd, start + offset, titles, now));
  }
}
