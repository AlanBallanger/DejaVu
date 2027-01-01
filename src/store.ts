import { openDB } from 'idb'
import { computed, signal } from '@preact/signals'
import { details, poster, apiKey } from './tmdb.ts'
import type { Film, Movie, Status } from './types.ts'

const db = openDB('dejavu', 1, { upgrade(d) { d.createObjectStore('films', { keyPath: 'id' }); d.createObjectStore('meta') } })

export const films = signal<Map<number, Film>>(new Map())
/** Films écartés des recommandations. */
export const hidden = signal<Set<number>>(new Set())
export async function setHidden(id: number, on: boolean) {
  const next = new Set(hidden.value)
  if (on) next.add(id)
  else next.delete(id)
  hidden.value = next
  await setMeta('hidden', [...next])
}
export const ready = signal(false)
export const seen = computed(() => [...films.value.values()].filter((f) => f.status === 'seen'))
export const wish = computed(() => [...films.value.values()].filter((f) => f.status === 'wish'))

export const getMeta = async <T,>(k: string): Promise<T | undefined> => (await db).get('meta', k)
export const setMeta = async (k: string, v: unknown) => { await (await db).put('meta', v, k) }

export async function load() {
  const all = (await (await db).getAll('films')) as Film[]
  films.value = new Map(all.map((f) => [f.id, f]))
  exportedAt.value = (await getMeta<number>('exportedAt')) ?? 0
  hidden.value = new Set((await getMeta<number[]>('hidden')) ?? [])
  ready.value = true
}

export async function save(list: Film[]) {
  if (!list.length) return
  const tx = (await db).transaction('films', 'readwrite')
  for (const f of list) void tx.store.put(f)
  await tx.done
  const next = new Map(films.value)
  for (const f of list) next.set(f.id, f)
  films.value = next
  void navigator.storage?.persist?.()
}

export async function remove(id: number) {
  await (await db).delete('films', id)
  const next = new Map(films.value)
  next.delete(id)
  films.value = next
}

/** Ne garde que les champs de la fiche (un candidat ou un film peut en porter d'autres). */
export const movieOnly = (m: Movie): Movie => ({
  id: m.id, title: m.title, originalTitle: m.originalTitle, year: m.year, release: m.release, poster: m.poster,
  backdrop: m.backdrop, genres: m.genres, runtime: m.runtime, overview: m.overview, directors: m.directors,
  cast: m.cast, detailsAt: m.detailsAt,
})

export function makeFilm(m: Movie, status: Status, extra: Partial<Film> = {}): Film {
  const old = films.value.get(m.id)
  const now = Date.now()
  const info = old && old.detailsAt > m.detailsAt ? old : m
  return {
    watchedOn: old?.watchedOn ?? null, rating: old?.rating ?? null,
    ...movieOnly(info), status,
    // Un film qui change de liste remonte en tête.
    addedAt: old && old.status === status ? old.addedAt : now,
    updatedAt: now, ...extra,
  }
}

export async function setStatus(m: Movie, status: Status) {
  await save([makeFilm(m, status)])
  void enrich()
}

export async function patch(id: number, p: Partial<Film>) {
  const f = films.value.get(id)
  if (f) await save([{ ...f, ...p, updatedAt: Date.now() }])
}

export function manualFilm(title: string): Movie {
  return {
    id: -Date.now(), title, originalTitle: '', year: null, release: null, poster: null, backdrop: null,
    genres: [], runtime: null, overview: '', directors: [], cast: [], detailsAt: 0,
  }
}

/** Remplace un film ajouté à la main par sa vraie fiche, en gardant statut, date et note. */
export async function attach(localId: number, m: Movie) {
  const old = films.value.get(localId)
  if (!old) return
  const { status, watchedOn, rating, addedAt } = old
  const target = films.value.get(m.id)
  await save([makeFilm(m, target?.status === 'seen' ? 'seen' : status, {
    watchedOn: watchedOn ?? target?.watchedOn ?? null, rating: rating ?? target?.rating ?? null, addedAt,
  })])
  await remove(localId)
  void enrich()
}

/** Modifications depuis la dernière sauvegarde complète, pour la rappeler discrètement. */
export const exportedAt = signal(0)
export const unsaved = computed(() => [...films.value.values()].filter((f) => f.updatedAt > exportedAt.value).length)
export async function markExported() {
  exportedAt.value = Date.now()
  await setMeta('exportedAt', exportedAt.value)
}

let running = false
/** Complète en arrière-plan les fiches partielles et garde les affiches pour le mode hors connexion. */
export async function enrich() {
  if (running || !navigator.onLine) return
  running = true
  try {
    const failed = new Set<number>()
    while (apiKey.value) {
      const todo = [...films.value.values()].filter((f) => f.id > 0 && !f.detailsAt && !failed.has(f.id)).slice(0, 6)
      if (!todo.length) break
      const got = await Promise.all(todo.map((f) => details(f.id).catch(() => { failed.add(f.id); return null })))
      const fresh: Film[] = []
      for (const d of got) {
        const f = d && films.value.get(d.id)
        if (f) fresh.push({ ...f, ...movieOnly(d) })
      }
      if (!fresh.length) break
      await save(fresh)
    }
    if ('caches' in window) {
      const cache = await caches.open('posters')
      const have = new Set((await cache.keys()).map((r) => r.url))
      const urls = [...films.value.values()].filter((f) => f.poster).map((f) => poster(f.poster!)).filter((u) => !have.has(u))
      for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map((u) => cache.add(u).catch(() => {})))
    }
  } finally {
    running = false
  }
}
