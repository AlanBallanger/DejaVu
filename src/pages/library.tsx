import { useMemo, useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { normalize } from '../match.ts'
import { go } from '../router.ts'
import { films, ready, seen, unsaved, wish } from '../store.ts'
import { apiKey } from '../tmdb.ts'
import { Bar, duration, frShort, Icon, Notice, plural, Poster, Tile } from '../ui.tsx'
import type { Film, Status } from '../types.ts'

type Sort = 'added' | 'date' | 'rating' | 'title' | 'year' | 'runtime'
const SORTS: Record<Status, [Sort, string][]> = {
  seen: [['added', 'Derniers ajouts'], ['date', 'Date de visionnage'], ['rating', 'Mes notes'], ['title', 'Titre'], ['year', 'Année de sortie']],
  wish: [['added', 'Derniers ajouts'], ['runtime', 'Les plus courts'], ['title', 'Titre'], ['year', 'Année de sortie']],
}
const compare: Record<Sort, (a: Film, b: Film) => number> = {
  added: (a, b) => b.addedAt - a.addedAt,
  date: (a, b) => (b.watchedOn ?? '').localeCompare(a.watchedOn ?? '') || b.addedAt - a.addedAt,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.addedAt - a.addedAt,
  title: (a, b) => a.title.localeCompare(b.title, 'fr'),
  year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
  runtime: (a, b) => (a.runtime ?? 9999) - (b.runtime ?? 9999),
}
// Gardés hors du composant : les filtres survivent à l'ouverture d'une fiche.
const state = {
  seen: { q: signal(''), sort: signal<Sort>('added'), genre: signal('') },
  wish: { q: signal(''), sort: signal<Sort>('added'), genre: signal('') },
}

export const genresOf = (list: Film[]) => [...new Set(list.flatMap((f) => f.genres))].sort((a, b) => a.localeCompare(b, 'fr'))

function caption(f: Film, sort: Sort) {
  if (sort === 'rating') return f.rating ? `${f.rating}/10` : 'Sans note'
  if (sort === 'date') return f.watchedOn ? `${frShort(f.watchedOn)} ${f.watchedOn.slice(0, 4)}` : 'Sans date'
  if (sort === 'year') return f.year ? String(f.year) : null
  if (sort === 'runtime') return f.runtime ? duration(f.runtime) : null
  return null
}

export function Library({ status }: { status: Status }) {
  const list = status === 'seen' ? seen.value : wish.value
  const { q, sort, genre } = state[status]
  const genres = useMemo(() => genresOf(list), [list])
  const shown = useMemo(() => {
    const n = normalize(q.value)
    return list
      .filter((f) => (!genre.value || f.genres.includes(genre.value)) &&
        (!n || normalize([f.title, f.originalTitle, f.year, ...f.directors, ...f.cast].join(' ')).includes(n)))
      .sort(compare[sort.value])
  }, [list, q.value, sort.value, genre.value])

  return (
    <main>
      <header class="top">
        <h1>{status === 'seen' ? 'Vus' : 'À voir'}</h1>
        {list.length > 0 && <p class="count">{plural(list.length, 'film', 'films')}</p>}
        <button class={unsaved.value >= 15 ? 'round due' : 'round'} onClick={() => go('reglages')} aria-label={unsaved.value >= 15 ? 'Réglages, sauvegarde conseillée' : 'Réglages et sauvegarde'}><Icon name="gear" /></button>
      </header>
      {ready.value && !list.length && <Empty status={status} />}
      {status === 'wish' && list.length > 1 && (
        <button class="pick" onClick={() => go('choisir')}><strong>On regarde quoi ?</strong><span>Choisir un film dans ma liste</span></button>
      )}
      {list.length > 5 && (
        <div class="tools">
          <label class="field"><Icon name="search" />
            <input type="search" placeholder="Titre, cinéaste, acteur" aria-label="Chercher dans ma liste" value={q.value} onInput={(e) => { q.value = e.currentTarget.value }} />
          </label>
          <div class="selects">
            <select aria-label="Trier" value={sort.value} onChange={(e) => { sort.value = e.currentTarget.value as Sort }}>
              {SORTS[status].map(([v, l]) => <option value={v}>{l}</option>)}
            </select>
            {genres.length > 1 && (
              <select aria-label="Genre" value={genre.value} onChange={(e) => { genre.value = e.currentTarget.value }}>
                <option value="">Tous les genres</option>
                {genres.map((g) => <option value={g}>{g}</option>)}
              </select>
            )}
          </div>
        </div>
      )}
      {list.length > 0 && !shown.length && (
        <Notice title="Aucun film ne correspond">
          <button class="btn" onClick={() => { q.value = ''; genre.value = '' }}>Effacer les filtres</button>
        </Notice>
      )}
      <div class="grid">{shown.map((f) => <Tile key={f.id} film={f} note={caption(f, sort.value)} />)}</div>
    </main>
  )
}

const Empty = ({ status }: { status: Status }) => (
  <Notice title={status === 'seen' ? 'Quel est le dernier film que vous avez vu ?' : 'Un film vous fait envie ?'}>
    <p>{status === 'seen'
      ? 'Ajoutez-le en deux touches. La date et la note sont facultatives.'
      : 'Gardez-le ici pour le retrouver le soir où vous chercherez quoi regarder.'}</p>
    {apiKey.value
      ? <button class="btn main" onClick={() => go('ajouter')}>Ajouter un film</button>
      : <button class="btn main" onClick={() => go('cle')}>Connecter le catalogue</button>}
    {status === 'seen' && apiKey.value && <button class="btn" onClick={() => go('import')}>Importer depuis Netflix</button>}
  </Notice>
)

const LENGTHS: [number, string][] = [[0, 'Peu importe'], [100, 'Moins de 1 h 40'], [125, 'Moins de 2 h 05']]

export function Pick() {
  const [max, setMax] = useState(0)
  const [genre, setGenre] = useState('')
  const [id, setId] = useState<number | null>(null)
  const pool = wish.value.filter((f) => (!max || (f.runtime && f.runtime < max)) && (!genre || f.genres.includes(genre)))
  const draw = (from = pool) => {
    const others = from.filter((f) => f.id !== id)
    const next = (others.length ? others : from)[Math.floor(Math.random() * (others.length || from.length))]
    setId(next?.id ?? null)
  }
  const film = pool.find((f) => f.id === id) ?? pool[0]
  const current = film && films.value.get(film.id)
  return (
    <main>
      <Bar title="On regarde quoi ?" />
      <div class="chips" role="group" aria-label="Durée">
        {LENGTHS.map(([v, l]) => <button class="chip" aria-pressed={max === v} onClick={() => setMax(v)}>{l}</button>)}
      </div>
      <div class="chips" role="group" aria-label="Genre">
        {['', ...genresOf(wish.value)].map((g) => <button class="chip" aria-pressed={genre === g} onClick={() => setGenre(g)}>{g || 'Tous les genres'}</button>)}
      </div>
      {current ? (
        <div class="picked">
          <button class="echo" onClick={() => go(`film/${current.id}`)} aria-label={`Ouvrir la fiche de ${current.title}`}><Poster key={current.id} film={current} /></button>
          <h2>{current.title}</h2>
          <p>{[current.year, current.runtime && duration(current.runtime), current.genres[0]].filter(Boolean).join(' · ')}</p>
          {pool.length > 1 && <button class="btn main" onClick={() => draw()}>Proposer un autre film</button>}
        </div>
      ) : <Notice title="Rien dans votre liste avec ces critères"><p>Essayez une durée plus longue ou un autre genre.</p></Notice>}
    </main>
  )
}
