import { useEffect, useRef, useState } from 'preact/hooks'
import { fromJson, toMerge } from '../backup.ts'
import { normalize, rank, readImport, type Candidate, type ImportRow } from '../match.ts'
import { Review, type Item } from '../review.tsx'
import { swap } from '../router.ts'
import { enrich, films, getMeta, makeFilm, save, setMeta } from '../store.ts'
import { takeShared } from '../shared.ts'
import { ApiError, apiKey, details, search } from '../tmdb.ts'
import type { Film, Movie } from '../types.ts'
import { Bar, frDate, Notice, plural, say } from '../ui.tsx'
import { Problem } from './discover.tsx'

interface Row extends Item { row: ImportRow }
const entry = (row: ImportRow, options: Movie[], sure: boolean): Row => ({
  row, options, sure, label: row.title, note: row.date ? `vu le ${frDate(row.date)}` : undefined, choices: sure ? [options[0].id] : [],
})

export function Import() {
  const [items, setItems] = useState<Row[] | null>(null)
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
      const out: Row[] = new Array(rows.length)
      let next = 0
      let count = 0
      const work = async () => {
        while (next < rows.length && live.current) {
          const i = next++
          const row = rows[i]
          if (row.tmdbId) {
            try {
              const m = await details(row.tmdbId)
              out[i] = entry(row, [m], true)
            } catch (e) {
              if (e instanceof ApiError && e.kind !== 'server') throw e
            }
          }
          if (!out[i]) {
            const r = rank(row.title, row.year, await search(row.title, row.year), row.date)
            out[i] = entry(row, r.candidates, r.sure)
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
    for (const { row, options, choices } of items!) {
      const m = options.find((o) => o.id === choices[0])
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
      await setMeta('netflix', [...new Set([...known, ...items!.filter((i) => i.choices.length).map((i) => normalize(i.row.title))])])
    }
    void enrich()
    say(add.size ? `${plural(add.size, 'film ajouté ou complété', 'films ajoutés ou complétés')}` : 'Rien de nouveau à ajouter')
    swap('vus')
  }

  if (error) return <main><Bar title="Importer" /><Problem error={error} /><div class="stack"><button class="btn" onClick={() => { setError(null); setItems(null) }}>Choisir un autre fichier</button></div></main>
  if (done) return <main><Bar title="Importer" /><Notice title="Recherche des films"><p role="status">{done[0]} sur {done[1]}</p><progress value={done[0]} max={done[1] || 1} /></Notice></main>
  if (items) {
    const ignored = [skipped.series && plural(skipped.series, 'épisode de série ignoré', 'épisodes de séries ignorés'), skipped.known && plural(skipped.known, 'film déjà importé', 'films déjà importés')].filter(Boolean)
    return (
      <main>
        <Bar title="Vérifier l’import" />
        {ignored.length > 0 && <p class="hint">{ignored.join(', ')}.</p>}
        {!items.length && <Notice title="Aucun nouveau film dans ce fichier" />}
        <Review items={items} change={(x) => setItems(x as Row[])} unknownHelp="Souvent des séries ou des spectacles. Ils ne seront pas ajoutés." onConfirm={confirm} />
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
