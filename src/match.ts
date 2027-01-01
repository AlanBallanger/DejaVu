import { parseCsv } from './csv.ts'
import type { Movie, Status } from './types.ts'

export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/&/g, ' et ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Similarité de 0 à 1 (coefficient de Dice sur les bigrammes). */
export function similarity(a: string, b: string): number {
  const x = normalize(a).replace(/ /g, '')
  const y = normalize(b).replace(/ /g, '')
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.length < 2 || y.length < 2) return 0
  const grams = new Map<string, number>()
  for (let i = 0; i < x.length - 1; i++) grams.set(x.slice(i, i + 2), (grams.get(x.slice(i, i + 2)) ?? 0) + 1)
  let hits = 0
  for (let i = 0; i < y.length - 1; i++) {
    const g = y.slice(i, i + 2)
    const n = grams.get(g) ?? 0
    if (n) { hits++; grams.set(g, n - 1) }
  }
  return Math.min(0.99, (2 * hits) / (x.length + y.length - 2))
}

export interface Candidate extends Movie { votes: number; average?: number }

export const titleScore = (q: string, m: Movie) => Math.max(similarity(q, m.title), similarity(q, m.originalTitle))

/** Classe les candidats ; `sure` seulement si le titre est identique et sans homonyme crédible. */
export function rank(query: string, year: number | null, found: Candidate[], watchedOn?: string | null) {
  const list = found
    .map((m) => {
      let s = titleScore(query, m)
      if (year && m.year) s -= Math.min(0.4, Math.abs(m.year - year) * 0.1)
      if (watchedOn && m.year && m.year > Number(watchedOn.slice(0, 4))) s -= 0.5
      return { m, s }
    })
    .sort((a, b) => b.s - a.s || b.m.votes - a.m.votes)
  const [first, second] = list
  const exact = !!first && first.s >= 0.999
  const rival = exact && !!second && second.s >= 0.999 && second.m.votes * 5 > first.m.votes
  return { sure: exact && !rival, candidates: list.filter((x) => x.s > 0.3).slice(0, 5).map((x) => x.m) }
}

export interface ImportRow {
  title: string
  year: number | null
  date: string | null
  rating: number | null
  status: Status
  tmdbId: number | null
}
export interface ImportFile { source: 'netflix' | 'liste'; rows: ImportRow[]; series: number }

const iso = (y: number, m: number, d: number) => {
  if (y < 100) y += 2000
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d && y > 1900 ? date.toISOString().slice(0, 10) : null
}

/** Devine l'ordre jour/mois sur tout le fichier : Netflix suit la langue du compte. */
export function parseDates(values: string[]): (string | null)[] {
  const parts = values.map((v) => v.trim().match(/^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})/)?.slice(1).map(Number) ?? null)
  const short = parts.filter((p): p is number[] => !!p && p[0] < 32)
  const monthFirst = !short.some((p) => p[0] > 12) && short.some((p) => p[1] > 12)
  return parts.map((p) => {
    if (!p) return null
    if (p[0] > 31) return iso(p[0], p[1], p[2])
    return monthFirst ? iso(p[2], p[0], p[1]) : iso(p[2], p[1], p[0])
  })
}

const SEASON = /^(saison|season|série|series|mini-?série|partie|part|chapitre|chapter|volume|vol\.?|livre|book|collection|limited series|série limitée)\b/i
const EPISODE = /^(épisode|episode)\s+\d+/i

/** Netflix mélange films et séries : « Série: Saison 1: Épisode ». Renvoie les titres qui sont des séries. */
export function findSeries(titles: string[]): Set<string> {
  const series = new Set<string>()
  const prefixes = new Map<string, Set<string>>()
  const split = (t: string) => t.split(/\s*:\s+/)
  for (const t of titles) {
    const p = split(t)
    if (p.length >= 3) prefixes.set(p[0], (prefixes.get(p[0]) ?? new Set()).add(t))
    if (p.slice(1, -1).some((s) => SEASON.test(s)) || p.slice(1).some((s) => EPISODE.test(s) || /^(saison|season)\s+\d+/i.test(s))) series.add(p[0])
  }
  for (const [p, s] of prefixes) if (s.size >= 3) series.add(p)
  return new Set(titles.filter((t) => { const p = split(t); return p.length > 1 && series.has(p[0]) && (p.length > 2 || p.slice(1).some((s) => SEASON.test(s) || EPISODE.test(s))) }))
}

const num = (s: string | undefined) => {
  const n = parseFloat((s ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function readImport(text: string, filename = ''): ImportFile {
  const [head, ...body] = parseCsv(text)
  if (!head) throw new Error('Ce fichier est vide.')
  const cols = head.map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => cols.findIndex((c) => names.includes(c))
  const title = col('title', 'titre', 'name')
  if (title < 0) throw new Error('Aucune colonne « Title » ou « Titre » dans ce fichier.')
  const date = col('date')
  const year = col('year', 'année')
  const tmdb = col('tmdbid')
  const netflix = date >= 0 && year < 0 && tmdb < 0
  const dates = parseDates(body.map((r) => r[netflix ? date : col('watcheddate', 'watched date')] ?? ''))

  if (netflix) {
    const titles = body.map((r) => (r[title] ?? '').trim())
    const series = findSeries(titles)
    const byTitle = new Map<string, ImportRow>()
    titles.forEach((t, i) => {
      if (!t || series.has(t)) return
      const old = byTitle.get(t)
      if (!old || (dates[i] ?? '') > (old.date ?? ''))
        byTitle.set(t, { title: t, year: null, date: dates[i], rating: null, status: 'seen', tmdbId: null })
    })
    return { source: 'netflix', rows: [...byTitle.values()], series: series.size }
  }

  const r10 = col('rating10')
  const r5 = col('rating')
  const st = col('status')
  return {
    source: 'liste',
    series: 0,
    rows: body.filter((r) => r[title]?.trim()).map((r, i) => {
      const ten = r10 >= 0 ? num(r[r10]) : r5 >= 0 && num(r[r5]) != null ? num(r[r5])! * 2 : null
      const wish = st >= 0 ? r[st]?.trim() === 'wish' : /watchlist/i.test(filename)
      return {
        title: r[title].trim(),
        year: num(r[year]),
        date: dates[i],
        rating: ten ? Math.min(10, Math.max(1, Math.round(ten))) : null,
        status: wish ? 'wish' : 'seen',
        tmdbId: num(r[tmdb]),
      }
    }),
  }
}

export interface OcrLine { text: string; height: number; confidence: number }

/** Transforme les lignes lues en titres plausibles : gros texte d'abord, lignes voisines recollées. */
export function titleGuesses(lines: OcrLine[]): string[] {
  const clean = lines
    .map((l) => ({ ...l, text: l.text.replace(/[^\p{L}\p{N}\s'’:,.!?&-]/gu, ' ').replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.confidence > 35 && (l.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2 && l.text.length <= 70)
  const out: { text: string; score: number }[] = clean.map((l) => ({ text: l.text, score: l.height * (l.confidence / 100) }))
  for (let i = 0; i < clean.length - 1; i++) {
    const [a, b] = [clean[i], clean[i + 1]]
    const ratio = a.height / b.height
    if (ratio > 0.6 && ratio < 1.7 && a.text.length + b.text.length < 60)
      out.push({ text: `${a.text} ${b.text}`, score: Math.min(a.height, b.height) * (Math.min(a.confidence, b.confidence) / 100) * 0.95 })
  }
  out.sort((a, b) => b.score - a.score)
  const seen = new Set<string>()
  return out.map((o) => o.text).filter((t) => { const k = normalize(t); return k && !seen.has(k) && seen.add(k) }).slice(0, 8)
}
