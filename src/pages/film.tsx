import { useEffect, useState } from 'preact/hooks'
import { back, go } from '../router.ts'
import { films, hidden, movieOnly, patch, save, setHidden } from '../store.ts'
import { backdrop, details, type Details } from '../tmdb.ts'
import type { Movie } from '../types.ts'
import { Actions, duration, frDate, Icon, Poster, today } from '../ui.tsx'
import { Problem } from './discover.tsx'

export function FilmPage({ id }: { id: number }) {
  const mine = films.value.get(id)
  const [info, setInfo] = useState<Details | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const load = () => {
    if (id < 0) return
    setError(null)
    details(id).then(async (d) => {
      setInfo(d)
      const f = films.value.get(id)
      if (f) await save([{ ...f, ...movieOnly(d) }])
    }, setError)
  }
  useEffect(load, [id])
  const film: Movie | undefined = info ?? mine
  if (!film) {
    return (
      <main class="film">
        <button class="round over" onClick={back} aria-label="Retour"><Icon name="back" /></button>
        {error ? <Problem error={error} retry={load} /> : <div class="film-head"><span class="poster wait" /></div>}
      </main>
    )
  }
  const facts: [string, string][] = []
  if (film.cast.length) facts.push(['Avec', film.cast.join(', ')])
  if (film.release) facts.push(['Sortie en France', frDate(film.release)])
  if (film.originalTitle && film.originalTitle !== film.title) facts.push(['Titre original', film.originalTitle])
  if (info?.providers.length) facts.push(['En streaming', info.providers.join(', ')])
  return (
    <main class="film">
      {film.backdrop && <img class="backdrop" src={backdrop(film.backdrop)} alt="" crossorigin="anonymous" onError={(e) => { e.currentTarget.hidden = true }} />}
      <button class="round over" onClick={back} aria-label="Retour"><Icon name="back" /></button>
      <div class="film-head">
        <Poster film={film} />
        <div>
          <h1>{film.title}</h1>
          {film.directors.length > 0 && <p class="by">{film.directors.join(', ')}</p>}
          <p class="meta">{[film.year, film.runtime && duration(film.runtime)].filter(Boolean).join(' · ')}</p>
          <p class="meta">{film.genres.slice(0, 3).join(', ')}</p>
        </div>
      </div>
      <Actions film={film} />
      {!mine && id > 0 && (
        <button class="link quiet" onClick={() => setHidden(id, !hidden.value.has(id))}>
          {hidden.value.has(id) ? 'Me le recommander à nouveau' : 'Ne pas me le recommander'}
        </button>
      )}
      {mine?.status === 'seen' && (
        <section class="mine">
          <div class="date-line">
            <label for="d">Vu le</label>
            <input id="d" type="date" max={today()} value={mine.watchedOn ?? ''} onChange={(e) => patch(id, { watchedOn: e.currentTarget.value || null })} />
            {mine.watchedOn
              ? <button class="link" onClick={() => patch(id, { watchedOn: null })}>Effacer</button>
              : <button class="link" onClick={() => patch(id, { watchedOn: today() })}>Aujourd’hui</button>}
          </div>
          <p class="label" id="note">Ma note{mine.rating ? ` : ${mine.rating} sur 10` : ''}</p>
          <div class="rating" role="group" aria-labelledby="note">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button class={mine.rating && n <= mine.rating ? 'on' : ''} aria-pressed={mine.rating === n} aria-label={`${n} sur 10`}
                onClick={() => patch(id, { rating: mine.rating === n ? null : n })}>{n}</button>
            ))}
          </div>
        </section>
      )}
      {id < 0 && (
        <section><p>Ce film a été ajouté sans fiche.</p>
          <button class="btn" onClick={() => go(`relier/${id}`)}>Retrouver sa fiche</button></section>
      )}
      {film.overview && <p class="overview">{film.overview}</p>}
      {facts.length > 0 && <dl class="facts">{facts.map(([k, v]) => <div><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {info && info.providers.length > 0 && <p class="hint">Disponibilités fournies par JustWatch.</p>}
    </main>
  )
}
