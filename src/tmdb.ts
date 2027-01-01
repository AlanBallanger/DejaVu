import { signal } from '@preact/signals'
import type { Candidate } from './match.ts'
import type { Movie } from './types.ts'

const API = 'https://api.themoviedb.org/3'
export const poster = (path: string) => `https://image.tmdb.org/t/p/w342${path}`
export const backdrop = (path: string) => `https://image.tmdb.org/t/p/w780${path}`

export const apiKey = signal(localStorage.getItem('tmdb') ?? '')
export function setApiKey(k: string) {
  apiKey.value = k
  localStorage.setItem('tmdb', k)
}

export class ApiError extends Error {
  constructor(public kind: 'key' | 'offline' | 'server', message: string) { super(message) }
}

const memo = new Map<string, { at: number; data: any }>()

async function get(path: string, params: Record<string, string | number> = {}, key = apiKey.value, tries = 3): Promise<any> {
  if (!key) throw new ApiError('key', 'Ajoutez votre clé TMDB pour accéder au catalogue.')
  const url = new URL(API + path)
  url.searchParams.set('language', 'fr-FR')
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
  const id = url.href
  const hit = memo.get(id)
  if (hit && Date.now() - hit.at < 3_600_000) return hit.data
  // Clé courte (v3) en paramètre, jeton long (v4) en en-tête.
  const token = key.length > 40
  if (!token) url.searchParams.set('api_key', key)
  let res: Response
  try {
    res = await fetch(url, token ? { headers: { Authorization: `Bearer ${key}` } } : {})
  } catch {
    throw new ApiError('offline', 'Catalogue injoignable. Vérifiez votre connexion, puis réessayez.')
  }
  if (res.status === 401) throw new ApiError('key', 'TMDB refuse cette clé. Vérifiez-la dans les réglages.')
  if (res.status === 429 && tries > 1) {
    await new Promise((r) => setTimeout(r, 1500 * (4 - tries)))
    return get(path, params, key, tries - 1)
  }
  if (!res.ok) throw new ApiError('server', `TMDB ne répond pas correctement (erreur ${res.status}). Réessayez plus tard.`)
  const data = await res.json()
  if (memo.size > 400) memo.clear()
  memo.set(id, { at: Date.now(), data })
  return data
}

export const testKey = (k: string) => get('/configuration', {}, k)

export const GENRES: [number, string][] = [
  [28, 'Action'], [12, 'Aventure'], [16, 'Animation'], [35, 'Comédie'], [80, 'Crime'], [99, 'Documentaire'],
  [18, 'Drame'], [10751, 'Familial'], [14, 'Fantastique'], [36, 'Histoire'], [27, 'Horreur'], [10402, 'Musique'],
  [9648, 'Mystère'], [10749, 'Romance'], [878, 'Science-fiction'], [53, 'Thriller'], [10752, 'Guerre'], [37, 'Western'],
]
/** Les thèmes sont des mots-clés TMDB, en anglais ; leur identifiant est retrouvé à la volée. */
export const THEMES: [string, string][] = [
  ['Histoires vraies', 'based on true story'], ['Voyage dans le temps', 'time travel'], ['Braquages', 'heist'],
  ['Espace', 'space'], ['Dystopie', 'dystopia'], ['Super-héros', 'superhero'], ['Espionnage', 'spy'],
  ['Passage à l’âge adulte', 'coming of age'], ['Tueurs en série', 'serial killer'], ['Survie', 'survival'],
  ['Road trip', 'road trip'], ['Noël', 'christmas'],
]

const yearOf = (d?: string | null) => (d ? Number(d.slice(0, 4)) || null : null)

function summary(r: any): Candidate {
  return {
    id: r.id, title: r.title || r.original_title, originalTitle: r.original_title ?? '', year: yearOf(r.release_date),
    release: null, poster: r.poster_path ?? null, backdrop: r.backdrop_path ?? null,
    genres: (r.genre_ids ?? []).map((g: number) => GENRES.find((x) => x[0] === g)?.[1]).filter(Boolean),
    runtime: null, overview: r.overview ?? '', directors: [], cast: [], detailsAt: 0, votes: r.vote_count ?? 0, average: r.vote_average ?? 0,
  }
}

export async function search(q: string, year?: number | null): Promise<Candidate[]> {
  q = q.trim()
  if (!q) return []
  const run = async (query: string, y?: number | null) =>
    (await get('/search/movie', { query, include_adult: 'false', region: 'FR', ...(y ? { year: y } : {}) })).results.map(summary) as Candidate[]
  if (year) {
    const r = await run(q, year)
    return r.length ? r : run(q)
  }
  // « Dune 2021 » : l'année finale sert de filtre, sauf si elle fait partie du titre.
  const m = q.match(/^(.+?)\s+\(?((?:19|20)\d\d)\)?$/)
  if (m && Number(m[2]) <= new Date().getFullYear() + 3) {
    const r = await run(m[1], Number(m[2]))
    if (r.length) return r
  }
  return run(q)
}

function frenchRelease(dates: any): string | null {
  const fr = dates?.results?.find((r: any) => r.iso_3166_1 === 'FR')?.release_dates ?? []
  const first = (types: number[]) =>
    fr.filter((d: any) => types.includes(d.type)).map((d: any) => d.release_date.slice(0, 10)).sort()[0]
  return first([3]) ?? first([2]) ?? first([4, 5, 6]) ?? null
}

export interface Details extends Movie { providers: string[] }

export async function details(id: number): Promise<Details> {
  const r = await get(`/movie/${id}`, { append_to_response: 'credits,release_dates,watch/providers' })
  const fr = r['watch/providers']?.results?.FR
  return {
    ...summary(r), id,
    release: frenchRelease(r.release_dates),
    genres: (r.genres ?? []).map((g: any) => GENRES.find((x) => x[0] === g.id)?.[1] ?? g.name),
    runtime: r.runtime || null,
    directors: (r.credits?.crew ?? []).filter((c: any) => c.job === 'Director').map((c: any) => c.name),
    cast: (r.credits?.cast ?? []).slice(0, 6).map((c: any) => c.name),
    detailsAt: Date.now(),
    providers: [...new Set<string>((fr?.flatrate ?? []).map((p: any) => p.provider_name))],
  }
}

/** Films que TMDB rapproche de celui-ci, d'après son public. */
export const similar = async (id: number): Promise<Candidate[]> =>
  (await get(`/movie/${id}/recommendations`)).results.map(summary)

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10)
export type Browse = { kind: 'all' | 'now' | 'soon' | 'genre' | 'theme'; value?: string; sort?: 'popular' | 'best' }

export async function browse(b: Browse, page = 1): Promise<{ films: Candidate[]; more: boolean }> {
  const p: Record<string, string | number> = { page, include_adult: 'false', region: 'FR', sort_by: 'popularity.desc' }
  if (b.kind === 'now' || b.kind === 'soon') {
    p.with_release_type = '2|3'
    p['release_date.gte'] = b.kind === 'now' ? day(-42) : day(1)
    p['release_date.lte'] = b.kind === 'now' ? day(0) : day(120)
  } else {
    if (b.sort === 'best') { p.sort_by = 'vote_average.desc'; p['vote_count.gte'] = b.kind === 'theme' ? 300 : 1000 }
    if (b.kind === 'genre') p.with_genres = b.value!
    else if (b.kind === 'theme') {
      const ks = (await get('/search/keyword', { query: b.value! })).results as { id: number; name: string }[]
      const k = ks.find((x) => x.name.toLowerCase() === b.value) ?? ks[0]
      if (!k) return { films: [], more: false }
      p.with_keywords = k.id
    }
  }
  const r = await get('/discover/movie', p)
  let films: Candidate[] = r.results.map(summary)
  if (b.kind === 'soon') {
    // La date renvoyée par la liste n'est pas toujours la française : on la vérifie film par film.
    films = await Promise.all(films.map(async (f) => {
      try { return { ...f, release: frenchRelease(await get(`/movie/${f.id}/release_dates`)) } } catch { return f }
    }))
    films = films.filter((f) => !f.release || f.release > day(0))
  }
  return { films, more: page < Math.min(r.total_pages, 500) }
}
