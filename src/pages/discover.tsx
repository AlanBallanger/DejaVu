import { useEffect, useRef, useState } from 'preact/hooks'
import type { Candidate } from '../match.ts'
import { go } from '../router.ts'
import { attach, manualFilm, setStatus } from '../store.ts'
import { ApiError, apiKey, browse, GENRES, search, THEMES, type Browse } from '../tmdb.ts'
import { Bar, frShort, GearButton, Icon, Notice, Row, say, Tile } from '../ui.tsx'

export function Problem({ error, retry }: { error: Error; retry?: () => void }) {
  if (error instanceof ApiError && error.kind === 'key')
    return <Notice title="Catalogue non connecté"><p>{error.message}</p><button class="btn main" onClick={() => go('cle')}>Connecter le catalogue</button></Notice>
  return <Notice title="Impossible de charger"><p>{error.message}</p>{retry && <button class="btn" onClick={retry}>Réessayer</button>}</Notice>
}

/** Premier onglet : le catalogue, et la recherche au même endroit. */
export function Films({ path }: { path: string }) {
  const searching = path !== 'films'
  const [q, setQ] = useState(searching ? last.q : '')
  // Le bouton retour d'Android ferme la recherche au lieu de quitter l'application.
  const previous = useRef(path)
  useEffect(() => {
    if (previous.current !== path && !searching) setQ('')
    previous.current = path
  }, [path])
  return (
    <main>
      <header class="top"><h1>Films</h1><GearButton /></header>
      <SearchBar q={q} focus={path === 'ajouter'} onInput={(v) => { setQ(v); if (!searching && v) go('recherche') }} />
      {q.trim() ? <Results q={q} clear={() => setQ('')} /> : !apiKey.value
        ? <Problem error={new ApiError('key', 'Une clé gratuite donne accès aux films, aux affiches et aux sorties françaises.')} />
        : (
          <>
            <div class="chips" role="group" aria-label="Genres">{GENRES.map(([id, n]) => <button class="chip" onClick={() => go(`parcourir/genre/${id}`)}>{n}</button>)}</div>
            <Shelf title="En salle en ce moment" path="parcourir/now" query={{ kind: 'now' }} />
            <Shelf title="Prochaines sorties" path="parcourir/soon" query={{ kind: 'soon' }} />
            <section><h2>Thèmes</h2>
              <div class="chips">{THEMES.map(([n, k]) => <button class="chip" onClick={() => go(`parcourir/theme/${encodeURIComponent(k)}`)}>{n}</button>)}</div>
            </section>
            <section><h2>Tous les films</h2><Catalogue kind="all" /></section>
          </>
        )}
    </main>
  )
}

function SearchBar({ q, onInput, focus, plain }: { q: string; onInput: (v: string) => void; focus?: boolean; plain?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (focus) input.current?.focus() }, [])
  return (
    <div class="searchbar">
      <label class="field"><Icon name="search" />
        <input ref={input} type="search" enterkeyhint="search" autocomplete="off" placeholder="Chercher un film" aria-label="Chercher un film" value={q}
          onInput={(e) => onInput(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
      {!plain && <button class="round solid" onClick={() => go('photo')} aria-label="Reconnaître un titre sur une image"><Icon name="camera" /></button>}
    </div>
  )
}

function Shelf({ title, path, query }: { title: string; path: string; query: Browse }) {
  const [list, setList] = useState<Candidate[] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const run = () => { setError(null); browse(query).then((r) => setList(r.films), setError) }
  useEffect(run, [])
  return (
    <section>
      <div class="head"><h2>{title}</h2><button class="link" onClick={() => go(path)}>Tout voir</button></div>
      {error ? <Problem error={error} retry={run} /> : (
        <div class="shelf">
          {list ? list.slice(0, 15).map((f) => <Tile key={f.id} film={f} mark note={query.kind === 'soon' && f.release ? frShort(f.release) : null} />)
            : Array.from({ length: 5 }, () => <span class="tile"><span class="poster wait" /></span>)}
        </div>
      )}
    </section>
  )
}

const pages = new Map<string, { films: Candidate[]; page: number; more: boolean }>()

function Catalogue({ kind, value }: { kind: Browse['kind']; value?: string }) {
  const [sort, setSort] = useState<'popular' | 'best'>('popular')
  const key = `${kind}/${value}/${sort}`
  const [, refresh] = useState(0)
  const [error, setError] = useState<Error | null>(null)
  const busy = useRef('')
  const end = useRef<HTMLDivElement>(null)
  const data = pages.get(key)

  const more = async () => {
    const cur = pages.get(key) ?? { films: [], page: 0, more: true }
    if (busy.current === key || !cur.more) return
    busy.current = key
    setError(null)
    try {
      const r = await browse({ kind, value, sort }, cur.page + 1)
      const ids = new Set(cur.films.map((f) => f.id))
      let list = [...cur.films, ...r.films.filter((f) => !ids.has(f.id))]
      if (kind === 'soon') list = list.sort((a, b) => (a.release ?? '9').localeCompare(b.release ?? '9'))
      pages.set(key, { films: list, page: cur.page + 1, more: r.more })
      refresh((n) => n + 1)
    } catch (e) { setError(e as Error) } finally { busy.current = '' }
  }
  useEffect(() => { if (!pages.has(key)) void more() }, [key])
  useEffect(() => {
    const o = new IntersectionObserver((es) => { if (es[0].isIntersecting && pages.has(key)) void more() }, { rootMargin: '600px' })
    if (end.current) o.observe(end.current)
    return () => o.disconnect()
  }, [key, data?.page])

  return (
    <>
      {kind !== 'now' && kind !== 'soon' && (
        <div class="chips">
          <button class="chip" aria-pressed={sort === 'popular'} onClick={() => setSort('popular')}>Populaires</button>
          <button class="chip" aria-pressed={sort === 'best'} onClick={() => setSort('best')}>Mieux notés</button>
        </div>
      )}
      <div class="grid">
        {data?.films.map((f) => <Tile key={f.id} film={f} mark note={kind === 'soon' && f.release ? frShort(f.release) : null} />)}
        {!data && !error && Array.from({ length: 12 }, () => <span class="tile"><span class="poster wait" /></span>)}
      </div>
      {data && !data.films.length && !data.more && <Notice title="Aucun film trouvé" />}
      {error && <Problem error={error} retry={more} />}
      <div ref={end} />
    </>
  )
}

export function BrowsePage({ kind, value }: { kind: Browse['kind']; value?: string }) {
  const title = kind === 'now' ? 'En salle' : kind === 'soon' ? 'Prochaines sorties'
    : kind === 'genre' ? GENRES.find((g) => String(g[0]) === value)?.[1] ?? 'Genre' : THEMES.find((t) => t[1] === value)?.[0] ?? 'Thème'
  return <main><Bar title={title} /><Catalogue kind={kind} value={value} /></main>
}

const last = { q: '', results: null as Candidate[] | null }

function Results({ q, attachTo, clear }: { q: string; attachTo?: number; clear?: () => void }) {
  const [results, setResults] = useState<Candidate[] | null>(!attachTo && last.q === q ? last.results : null)
  const [error, setError] = useState<Error | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      try {
        const r = await search(q)
        if (!live) return
        setResults(r)
        setError(null)
        if (!attachTo) Object.assign(last, { q, results: r })
      } catch (e) { if (live) { setError(e as Error); setResults(null) } }
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [q, attempt])
  const manual = async () => {
    const film = manualFilm(q.trim())
    await setStatus(film, 'seen')
    clear?.()
    go(`film/${film.id}`)
  }
  const link = async (m: Candidate) => {
    await attach(attachTo!, m)
    say(`Fiche de « ${m.title} » retrouvée`)
    history.go(-2)
  }
  return (
    <>
      {error && <Problem error={error} retry={() => setAttempt((n) => n + 1)} />}
      {results && !results.length && <p class="hint">Aucun film ne porte ce titre dans le catalogue.</p>}
      {results && (
        <ul class="rows">
          {results.map((f) => <Row key={f.id} film={f}>{attachTo ? <button class="btn small" onClick={() => link(f)}>Choisir</button> : undefined}</Row>)}
        </ul>
      )}
      {!attachTo && (results || error) && <button class="link quiet" onClick={manual}>Film introuvable ? L’ajouter à la main</button>}
    </>
  )
}

/** Relie un film saisi à la main à sa fiche du catalogue. */
export function Attach({ id, title }: { id: number; title: string }) {
  const [q, setQ] = useState(title)
  return <main><Bar title="Retrouver la fiche" /><SearchBar q={q} onInput={setQ} plain />{q.trim() && <Results q={q} attachTo={id} />}</main>
}
