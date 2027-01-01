import { useEffect, useRef, useState } from 'preact/hooks'
import { extract } from '../extract.ts'
import { Review, type Item } from '../review.tsx'
import { swap } from '../router.ts'
import { enrich, films, makeFilm, save } from '../store.ts'
import { ApiError, apiKey, search } from '../tmdb.ts'
import type { Status } from '../types.ts'
import { Bar, Notice, plural, say } from '../ui.tsx'
import { Problem } from './discover.tsx'

/** Écrire ou dicter plusieurs films d'un coup. Le brouillon est gardé jusqu'à l'ajout. */
export function Bulk() {
  const [text, setText] = useState(localStorage.getItem('liste') ?? '')
  const [status, setStatus] = useState<Status>('seen')
  const [items, setItems] = useState<Item[] | null>(null)
  const [known, setKnown] = useState(0)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])
  const write = (v: string) => { setText(v); localStorage.setItem('liste', v) }

  const run = async () => {
    setError(null)
    setProgress([0, 1])
    try {
      if (!apiKey.value) throw new ApiError('key', 'Le catalogue est nécessaire pour reconnaître les titres.')
      const r = await extract(text, search, (d, t) => setProgress([d, t]), () => live.current)
      if (!live.current) return
      const has = (id: number) => { const s = films.value.get(id)?.status; return s === 'seen' || s === status }
      const fresh = r.found.filter((f) => !(f.sure && has(f.options[0].id)))
      setKnown(r.found.length - fresh.length)
      setItems([
        ...fresh.map((f) => ({ label: f.text, options: f.options, sure: f.sure, multi: f.multi, choices: f.sure ? [f.options[0].id] : [] })),
        ...r.unknown.map((u) => ({ label: u, options: [], choices: [], sure: false })),
      ])
      scrollTo(0, 0)
    } catch (e) { if (live.current) setError(e as Error) }
    setProgress(null)
  }
  const confirm = async () => {
    const add = new Map(items!.flatMap((i) => i.options.filter((o) => i.choices.includes(o.id))).map((m) => {
      const old = films.value.get(m.id)
      return [m.id, makeFilm(m, old?.status === 'seen' ? 'seen' : status)] as const
    }))
    await save([...add.values()])
    void enrich()
    write('')
    say(plural(add.size, 'film ajouté', 'films ajoutés'))
    swap(status === 'seen' ? 'vus' : 'avoir')
  }

  if (progress) return <main><Bar title="Plusieurs films" /><Notice title="Recherche des titres"><p role="status">{Math.round((100 * progress[0]) / progress[1])} %</p><progress value={progress[0]} max={progress[1]} /></Notice></main>
  if (items) {
    return (
      <main>
        <Bar title="Est-ce bien ça ?" />
        <button class="btn" onClick={() => setItems(null)}>Modifier le texte</button>
        {known > 0 && <p class="hint">{plural(known, 'film déjà dans votre collection', 'films déjà dans votre collection')}.</p>}
        {!items.length && <Notice title={known ? 'Rien de nouveau à ajouter' : 'Aucun titre reconnu'}><p>Un film par ligne donne les meilleurs résultats.</p></Notice>}
        <Review items={items} change={setItems} unknownHelp="Ces mots ne correspondent à aucun titre. Vérifiez l’orthographe dans « Modifier le texte »." onConfirm={confirm} />
      </main>
    )
  }
  return (
    <main>
      <Bar title="Plusieurs films" />
      <div class="switch" role="group" aria-label="Ajouter à">
        <button aria-pressed={status === 'seen'} onClick={() => setStatus('seen')}>Je les ai vus</button>
        <button aria-pressed={status === 'wish'} onClick={() => setStatus('wish')}>Je veux les voir</button>
      </div>
      <label class="label" for="liste">Écrivez ou dictez les titres en vrac</label>
      <textarea id="liste" rows={8} value={text} onInput={(e) => write(e.currentTarget.value)} placeholder="J’ai vu Titanic, Avatar, Le Grand Bleu et tous les Harry Potter" />
      <p class="hint">Pour dicter, touchez le micro de votre clavier. Une virgule ou un retour à la ligne entre les titres aide, sans être obligatoire.</p>
      {error && <Problem error={error} />}
      <div class="stack"><button class="btn main" disabled={!text.trim()} onClick={run}>Trouver les films</button></div>
    </main>
  )
}
