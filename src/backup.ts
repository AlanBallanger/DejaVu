import { toCsv } from './csv.ts'
import type { Film } from './types.ts'

export const FORMAT = 'dejavu'

export const toJson = (films: Film[]) =>
  JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), films }, null, 2)

/** Colonnes compatibles avec l'import Letterboxd. */
export const toCsvExport = (films: Film[]) =>
  toCsv([
    ['Title', 'Year', 'WatchedDate', 'Rating10', 'tmdbID', 'Status', 'Directors', 'Genres'],
    ...films.map((f) => [f.title, f.year, f.watchedOn, f.rating, f.id > 0 ? f.id : null, f.status, f.directors.join(', '), f.genres.join(', ')]),
  ])

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Relit une sauvegarde en validant chaque champ. */
export function fromJson(text: string): Film[] {
  let data: any
  try { data = JSON.parse(text) } catch { throw new Error('Ce fichier JSON est illisible.') }
  if (data?.format !== FORMAT || !Array.isArray(data.films)) throw new Error('Ce fichier n’est pas une sauvegarde Dejavu.')
  return data.films
    .filter((f: any) => f && number(f.id) && str(f.title))
    .map((f: any): Film => {
      const rating = number(f.rating)
      const date = strOrNull(f.watchedOn)
      return {
        id: f.id, title: f.title, originalTitle: str(f.originalTitle), year: number(f.year), release: strOrNull(f.release),
        poster: strOrNull(f.poster), backdrop: strOrNull(f.backdrop), genres: strings(f.genres), runtime: number(f.runtime),
        overview: str(f.overview), directors: strings(f.directors), cast: strings(f.cast), detailsAt: number(f.detailsAt) ?? 0,
        status: f.status === 'wish' ? 'wish' : 'seen', watchedOn: date && /^\d{4}-\d\d-\d\d$/.test(date) ? date : null,
        rating: rating && rating >= 1 && rating <= 10 ? Math.round(rating) : null,
        addedAt: number(f.addedAt) ?? Date.now(), updatedAt: number(f.updatedAt) ?? 0,
      }
    })
}

/** Fusion : pour un même film, la version modifiée le plus récemment l'emporte. */
export const toMerge = (incoming: Film[], current: Map<number, Film>) =>
  incoming.filter((f) => (current.get(f.id)?.updatedAt ?? -1) < f.updatedAt)
