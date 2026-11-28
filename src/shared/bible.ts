/** Bible data types and scripture-reference parsing (pure, shared by main and renderer). */

export interface BibleData {
  format: 'bhcf-bible'
  version: 1
  id: string
  name: string
  abbreviation: string
  language: string
  copyright: string
  books: { name: string; abbrev: string; chapters: string[][] }[]
}

export interface BibleInfo {
  id: string
  name: string
  abbreviation: string
  language: string
  copyright: string
  builtIn: boolean
}

export interface BibleBook {
  index: number
  name: string
  abbrev: string
  /** Verse count per chapter */
  verseCounts: number[]
}

export interface Verse {
  book: number
  chapter: number
  verse: number
  text: string
}

export interface ScriptureRef {
  book: number
  chapter: number
  verseStart: number | null
  verseEnd: number | null
}

const ALIASES: Record<string, string> = {
  jn: 'john',
  jhn: 'john',
  mt: 'matthew',
  mk: 'mark',
  mrk: 'mark',
  lk: 'luke',
  ps: 'psalms',
  psa: 'psalms',
  psalm: 'psalms',
  pr: 'proverbs',
  prov: 'proverbs',
  song: 'songofsolomon',
  sos: 'songofsolomon',
  songofsongs: 'songofsolomon',
  canticles: 'songofsolomon',
  rev: 'revelation',
  revelations: 'revelation',
  phil: 'philippians',
  phlm: 'philemon',
  jas: 'james',
  jud: 'jude',
  jdg: 'judges',
  judg: 'judges',
  isa: 'isaiah',
  // Tagalog / Cebuano book names
  exodo: 'exodus',
  levitico: 'leviticus',
  bilang: 'numbers',
  deuteronomio: 'deuteronomy',
  josue: 'joshua',
  hukom: 'judges',
  mgahukom: 'judges',
  hari: 'kings',
  mgahari: 'kings',
  cronica: 'chronicles',
  cronicas: 'chronicles',
  kronika: 'chronicles',
  nehemias: 'nehemiah',
  ester: 'esther',
  awit: 'psalms',
  mgaawit: 'psalms',
  salmo: 'psalms',
  salmos: 'psalms',
  kawikaan: 'proverbs',
  mgakawikaan: 'proverbs',
  proverbio: 'proverbs',
  mgaproverbio: 'proverbs',
  eclesiastes: 'ecclesiastes',
  mangangaral: 'ecclesiastes',
  awitngmgaawit: 'songofsolomon',
  awitnisolomon: 'songofsolomon',
  isaias: 'isaiah',
  jeremias: 'jeremiah',
  panaghoy: 'lamentations',
  mgapanaghoy: 'lamentations',
  ezequiel: 'ezekiel',
  oseas: 'hosea',
  abdias: 'obadiah',
  jonas: 'jonah',
  miqueas: 'micah',
  mikas: 'micah',
  habacuc: 'habakkuk',
  sofonias: 'zephaniah',
  hageo: 'haggai',
  zacarias: 'zechariah',
  malakias: 'malachi',
  mateo: 'matthew',
  marcos: 'mark',
  markos: 'mark',
  lucas: 'luke',
  juan: 'john',
  gawa: 'acts',
  mgagawa: 'acts',
  buhat: 'acts',
  mgabuhat: 'acts',
  roma: 'romans',
  romano: 'romans',
  corinto: 'corinthians',
  korinto: 'corinthians',
  galacia: 'galatians',
  efeso: 'ephesians',
  filipos: 'philippians',
  colosas: 'colossians',
  tesalonica: 'thessalonians',
  timoteo: 'timothy',
  tito: 'titus',
  filemon: 'philemon',
  hebreo: 'hebrews',
  mgahebreo: 'hebrews',
  santiago: 'james',
  pedro: 'peter',
  judas: 'jude',
  pahayag: 'revelation',
  pinadayag: 'revelation'
}

/** Lower-cases and strips accents and everything but letters and digits. */
const flat = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/**
 * Canonical form of a book name, used for both what the user types and the names in the
 * Bible file, so "I Corinthians", "1st Corinthians" and "1 Corinthians" all become
 * "1corinthians". A roman numeral only counts when it is a separate word, so "Isaiah"
 * stays "isaiah".
 */
const key = (s: string): string => {
  const t = s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/^(iii|3rd|third|ikatlong)(?![a-z])/, '3')
    .replace(/^(ii|2nd|second|ikalawang)(?![a-z])/, '2')
    .replace(/^(i|1st|first|unang)(?![a-z])/, '1')
  return flat(t)
}

/** Resolves a (possibly abbreviated) book name to its index. */
export function findBook(books: { name: string; abbrev: string }[], input: string): number | null {
  const k = key(input)
  if (!k) return null
  const numPrefix = /^[123]/.exec(k)?.[0] ?? ''
  const restKey = k.slice(numPrefix.length)
  const alias = ALIASES[restKey]
  const target = alias ? numPrefix + alias : k
  const names = books.map((b) => ({ name: key(b.name), abbrev: key(b.abbrev) }))
  const exact = names.findIndex((b) => b.name === target || b.abbrev === target)
  if (exact >= 0) return exact
  const prefix = names.findIndex((b) => b.name.startsWith(target))
  if (prefix >= 0) return prefix
  // A short abbreviation that isn't a name prefix, e.g. "Jgs" style ones in imported files.
  const abbrevPrefix = names.findIndex((b) => b.abbrev.length > 0 && b.abbrev.startsWith(target))
  return abbrevPrefix >= 0 ? abbrevPrefix : null
}

/** Parses "John 3:16", "jn 3:16-18", "1 Cor 13", "Psalm 23:1–6", "John 3 16". */
export function parseReference(books: { name: string; abbrev: string }[], input: string): ScriptureRef | null {
  const m = /^\s*((?:[1-3]\s*)?[^\d]+?)\s*(\d+)(?:\s*(?:[:.,]|\s)\s*(\d+)(?:\s*[-–—]\s*(\d+))?)?\s*$/.exec(input)
  if (!m) return null
  const book = findBook(books, (m[1] as string).replace(/[.,:\s]+$/, ''))
  if (book === null) return null
  const chapter = Number(m[2])
  const verseStart = m[3] ? Number(m[3]) : null
  const verseEnd = m[4] ? Number(m[4]) : verseStart
  if (chapter < 1 || verseStart === 0) return null
  if (verseStart !== null && verseEnd !== null && verseEnd < verseStart) return null
  return { book, chapter, verseStart, verseEnd }
}

/** "John 3:16", "John 3:16–18", "John 3:16, 18" (non-contiguous verses are comma-joined). */
export function formatReference(bookName: string, chapter: number, verses: number[]): string {
  if (verses.length === 0) return `${bookName} ${chapter}`
  const sorted = [...new Set(verses)].sort((a, b) => a - b)
  const parts: string[] = []
  let start = sorted[0] as number
  let prev = start
  for (const v of sorted.slice(1).concat(Number.NaN)) {
    if (v === prev + 1) {
      prev = v
      continue
    }
    parts.push(start === prev ? String(start) : `${start}–${prev}`)
    start = v
    prev = v
  }
  return `${bookName} ${chapter}:${parts.join(', ')}`
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹'
export function superscriptNumber(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUPERSCRIPT[Number(d)] ?? d)
    .join('')
}

export function validateBibleData(raw: unknown): BibleData {
  const b = raw as Partial<BibleData> | null
  if (!b || typeof b !== 'object' || b.format !== 'bhcf-bible') throw new Error('Not a BHCF Bible file (expected "format": "bhcf-bible").')
  if (typeof b.id !== 'string' || !/^[\w-]{1,32}$/.test(b.id)) throw new Error('The Bible file needs a short "id" (letters, digits, - or _).')
  if (typeof b.name !== 'string' || !Array.isArray(b.books) || b.books.length === 0) throw new Error('The Bible file is missing its name or books.')
  for (const book of b.books) {
    if (!book || typeof book.name !== 'string' || !Array.isArray(book.chapters)) throw new Error('A book in the Bible file is malformed.')
    for (const ch of book.chapters) if (!Array.isArray(ch) || ch.some((v) => typeof v !== 'string')) throw new Error(`${book.name}: chapters must be arrays of verse strings.`)
  }
  return {
    format: 'bhcf-bible',
    version: 1,
    id: b.id,
    name: b.name,
    abbreviation: typeof b.abbreviation === 'string' ? b.abbreviation : b.id.toUpperCase(),
    language: typeof b.language === 'string' ? b.language : 'en',
    copyright: typeof b.copyright === 'string' ? b.copyright : '',
    books: b.books.map((x) => ({ name: x.name, abbrev: typeof x.abbrev === 'string' ? x.abbrev : x.name.slice(0, 4), chapters: x.chapters }))
  }
}
