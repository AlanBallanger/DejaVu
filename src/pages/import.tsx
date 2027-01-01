import { useEffect, useRef, useState } from 'preact/hooks'
import { fromJson, toMerge } from '../backup.ts'
import { normalize, rank, readImport, type Candidate, type ImportRow } from '../match.ts'
import { swap } from '../router.ts'
import { enrich, films, getMeta, makeFilm, save, setMeta } from '../store.ts'
import { takeShared } from '../shared.ts'
import { ApiError, apiKey, details, search } from '../tmdb.ts'
import type { Film, Movie } from '../types.ts'
import { Bar, frDate, Notice, plural, Poster, say } from '../ui.tsx'
import { Problem } from './discover.tsx'

interface Item { row: ImportRow; options: Movie[]; choice: number | null; sure: boolean }

export function Import() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [done, setDone] = useState<[number, number] | null>(null)
  const [skipped, setSkipped] = useState({ series: 0, known: 0 })
  const [source, setSource] = useState<'netflix' | 'liste'>('liste')
  const [error, setError] = useState<Error | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)

  const read = async (file: File) => {
    setError(null)
    try {
      const text = await file.text()
      if (text.trimStart().startsWith('{')) {
        const all = fromJson(text)
        const fresh = toMerge(all, films.value)
        await save(fresh)
        void enrich()
        say(fresh.length ? `${plural(fresh.length, 'film restauré', 'films restaurés')}` : 'Votre collection est déjà à jour')
        swap('vus')
        return
      }
      const data = readImport(text, file.name)
      if (!apiKey.value) throw new ApiError('key', 'Le catalogue est nécessaire pour retrouver les films de ce fichier.')
      const handled = new Set(data.source === 'netflix' ? (await getMeta<string[]>('netflix')) ?? [] : [])
      const rows = data.rows.filter((r) => !handled.has(normalize(r.title)))
      setSource(data.source)
      setSkipped({ series: data.series, known: data.rows.length - rows.length })
      setDone([0, rows.length])
      const out: Item[] = new Array(rows.length)
      let next = 0
      let count = 0
      const work = async () => {
        while (next < rows.length && live.current) {
          const i = next++
          const row = rows[i]
          if (row.tmdbId) {
            try {
              const m = await details(row.tmdbId)
              out[i] = { row, options: [m], choice: m.id, sure: true }
            } catch (e) {
              if (e instanceof ApiError && e.kind !== 'server') throw e
            }
          }
          if (!out[i]) {
            const r = rank(row.title, row.year, await search(row.title, row.year), row.date)
            out[i] = { row, options: r.candidates, choice: r.sure ? r.candidates[0].id : null, sure: r.sure }
          }
          setDone([++count, rows.length])
        }
      }
      await Promise.all(Array.from({ length: 6 }, work))
      if (live.current) setItems(out)
    } catch (e) { setError(e as Error) }
    setDone(null)
  }
  useEffect(() => { void takeShared().then((f) => f && read(f)); return () => { live.current = false } }, [])

  const confirm = async () => {
    const add = new Map<number, Film>()
    for (const { row, options, choice } of items!) {
      const m = options.find((o) => o.id === choice)
      if (!m) continue
      const old = films.value.get(m.id)
      // Un import complète sans jamais écraser une date ou une note saisie dans Dejavu.
      const status = old?.status === 'seen' ? 'seen' : row.status
      if (old && old.status === status && (old.watchedOn || !row.date) && (old.rating || !row.rating)) continue
      add.set(m.id, makeFilm(m, status, { watchedOn: old?.watchedOn ?? row.date, rating: old?.rating ?? row.rating }))
    }
    await save([...add.values()])
    if (source === 'netflix') {
      const known = (await getMeta<string[]>('netflix')) ?? []
      await setMeta('netflix', [...new Set([...known, ...items!.filter((i) => i.choice).map((i) => normalize(i.row.title))])])
    }
    void enrich()
    say(add.size ? `${plural(add.size, 'film ajouté ou complété', 'films ajoutés ou complétés')}` : 'Rien de nouveau à ajouter')
    swap('vus')
  }
  const choose = (i: number, id: number | null) => setItems(items!.map((x, k) => (k === i ? { ...x, choice: id } : x)))

  if (error) return <main><Bar title="Importer" /><Problem error={error} /><div class="stack"><button class="btn" onClick={() => { setError(null); setItems(null) }}>Choisir un autre fichier</button></div></main>
  if (done) return <main><Bar title="Importer" /><Notice title="Recherche des films"><p role="status">{done[0]} sur {done[1]}</p><progress value={done[0]} max={done[1] || 1} /></Notice></main>
  if (items) {
    const groups: [string, string, { it: Item; i: number }[]][] = [
      ['À vérifier', 'Plusieurs films possibles, ou un titre différent. Choisissez le bon, ou laissez de côté.', []],
      ['Reconnus', 'Décochez ceux que vous ne voulez pas ajouter.', []],
      ['Introuvables', 'Souvent des séries ou des spectacles. Ils ne seront pas ajoutés.', []],
    ]
    items.forEach((it, i) => groups[it.sure ? 1 : it.options.length ? 0 : 2][2].push({ it, i }))
    const n = items.filter((i) => i.choice).length
    const ignored = [skipped.series && plural(skipped.series, 'épisode de série ignoré', 'épisodes de séries ignorés'), skipped.known && plural(skipped.known, 'film déjà importé', 'films déjà importés')].filter(Boolean)
    return (
      <main class="with-footer">
        <Bar title="Vérifier l’import" />
        {ignored.length > 0 && <p class="hint">{ignored.join(', ')}.</p>}
        {!items.length && <Notice title="Aucun nouveau film dans ce fichier" />}
        {groups.filter((g) => g[2].length).map(([title, help, list]) => (
          <section>
            <h2>{title} <small>{list.length}</small></h2><p class="hint">{help}</p>
            <ul class="rows">
              {list.map(({ it, i }) => title === 'Introuvables' ? <li class="row plain">{it.row.title}</li> : title === 'Reconnus' ? (
                <li class="row"><label class="row-main">
                  <Poster film={it.options[0]} />
                  <span><strong>{it.options[0].title}</strong><small>{[it.options[0].year, it.row.date && `vu le ${frDate(it.row.date)}`].filter(Boolean).join(' · ')}</small></span>
                  <input type="checkbox" checked={it.choice != null} onChange={(e) => choose(i, e.currentTarget.checked ? it.options[0].id : null)} />
                </label></li>
              ) : (
                <li class="verify"><strong>{it.row.title}</strong>
                  <div class="shelf">{it.options.map((o) => (
                    <button class="option" aria-pressed={it.choice === o.id} onClick={() => choose(i, it.choice === o.id ? null : o.id)}>
                      <Poster film={o} /><small>{o.title}{o.year ? ` (${o.year})` : ''}</small>
                    </button>
                  ))}</div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {n > 0 && <div class="footer"><button class="btn main" onClick={confirm}>Ajouter {plural(n, 'film', 'films')}</button></div>}
      </main>
    )
  }
  return (
    <main>
      <Bar title="Importer" />
      <input ref={input} type="file" hidden data-test="import" accept=".csv,.json,text/csv,text/comma-separated-values,text/plain,application/json"
        onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void read(f) }} />
      <section>
        <h2>Historique Netflix</h2>
        <ol class="steps">
          <li>Ouvrez <a href="https://www.netflix.com/viewingactivity" target="_blank" rel="noreferrer">votre activité Netflix</a> et choisissez votre profil.</li>
          <li>Tout en bas de la page, touchez « Tout télécharger ».</li>
          <li>Choisissez ce fichier ici, ou partagez-le vers Dejavu depuis vos téléchargements.</li>
        </ol>
        <p class="hint">Les séries sont écartées. Aux prochains imports, seuls les nouveaux films vous seront proposés.</p>
      </section>
      <section><h2>Autres fichiers</h2><p class="hint">Sauvegarde Dejavu (JSON ou CSV) et exports Letterboxd (CSV).</p></section>
      <div class="stack"><button class="btn main" onClick={() => input.current?.click()}>Choisir un fichier</button></div>
    </main>
  )
}
