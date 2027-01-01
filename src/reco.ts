import type { Candidate } from './match.ts'
import type { Film } from './types.ts'

/** Ce qu'un film dit de mes goûts : aimé (> 0), sans avis (léger), pas aimé (< 0). */
export const taste = (f: Film) => (f.status === 'wish' ? 0.5 : f.rating == null ? 0.8 : (f.rating - 5) / 2.5)

/** Films de départ : les mieux notés, complétés par les plus récents. */
export function pickSeeds(films: Film[]): Film[] {
  const good = films.filter((f) => f.id > 0 && taste(f) > 0)
  const best = [...good].sort((a, b) => taste(b) - taste(a) || b.addedAt - a.addedAt).slice(0, 10)
  const recent = [...good].sort((a, b) => b.addedAt - a.addedAt).filter((f) => !best.includes(f)).slice(0, 6)
  return [...best, ...recent]
}

export interface Suggestion { film: Candidate; because: string }

/**
 * Chaque film de départ vote pour ses films voisins. Le total est pondéré par mes notes,
 * l'affinité avec les genres et la qualité, puis varié pour ne pas suivre un seul film.
 */
export function recommend(films: Film[], near: { seed: Film; list: Candidate[] }[], hidden: Set<number>, max = 30): Suggestion[] {
  const known = new Set(films.map((f) => f.id))
  const genres = new Map<string, { sum: number; n: number }>()
  for (const f of films) for (const g of f.genres) {
    const e = genres.get(g) ?? { sum: 0, n: 0 }
    genres.set(g, { sum: e.sum + taste(f), n: e.n + 1 })
  }
  // Ramené vers 0 quand peu de films ont été vus dans le genre.
  const like = (g: string) => { const e = genres.get(g); return e ? e.sum / (e.n + 3) : 0 }

  const pool = new Map<number, { film: Candidate; score: number; seed: Film; top: number }>()
  for (const { seed, list } of near) list.forEach((film, rank) => {
    if (known.has(film.id) || hidden.has(film.id)) return
    const vote = taste(seed) * (1 - rank / 40)
    const e = pool.get(film.id)
    if (!e) pool.set(film.id, { film, score: vote, seed, top: vote })
    else { e.score += vote; if (vote > e.top) { e.top = vote; e.seed = seed } }
  })
  const all = [...pool.values()].map((e) => {
    const quality = ((e.film.average ?? 0) * e.film.votes + 6.3 * 200) / (e.film.votes + 200) / 6.3
    const affinity = e.film.genres.length ? e.film.genres.reduce((s, g) => s + like(g), 0) / e.film.genres.length : 0
    return { ...e, score: e.score * quality ** 2 * Math.max(0.3, 1 + 0.5 * affinity) }
  })
  const used = new Map<number, number>()
  const out: Suggestion[] = []
  while (all.length && out.length < max) {
    let best = 0
    const value = (i: number) => all[i].score / (1 + 0.6 * (used.get(all[i].seed.id) ?? 0))
    for (let i = 1; i < all.length; i++) if (value(i) > value(best)) best = i
    const [e] = all.splice(best, 1)
    used.set(e.seed.id, (used.get(e.seed.id) ?? 0) + 1)
    out.push({ film: e.film, because: e.seed.title })
  }
  return out
}
