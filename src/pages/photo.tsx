import { useEffect, useRef, useState } from 'preact/hooks'
import { titleGuesses, titleScore, type Candidate } from '../match.ts'
import { readText } from '../ocr.ts'
import { takeShared } from '../shared.ts'
import { search } from '../tmdb.ts'
import { Bar, Icon, Notice, Row } from '../ui.tsx'
import { Problem } from './discover.tsx'

let kept: { url: string; guesses: string[]; results: Candidate[] } | null = null

export function Photo() {
  const [url, setUrl] = useState(kept?.url ?? '')
  const [step, setStep] = useState<'idle' | 'read' | 'search' | 'done'>(kept ? 'done' : 'idle')
  const [progress, setProgress] = useState(0)
  const [guesses, setGuesses] = useState<string[]>(kept?.guesses ?? [])
  const [results, setResults] = useState<Candidate[]>(kept?.results ?? [])
  const [text, setText] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const turn = useRef(0)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)

  const find = async (queries: string[], u: string, g: string[]) => {
    setStep('search')
    const best = new Map<number, { m: Candidate; s: number }>()
    const found = await Promise.all(queries.map((q) => search(q)))
    found.forEach((list, i) => list.slice(0, 8).forEach((m) => {
      // Le texte le plus gros compte davantage ; la notoriété départage les homonymes.
      const s = titleScore(queries[i], m) - i * 0.03 + Math.min(0.1, Math.log10(m.votes + 1) / 50)
      if (s > (best.get(m.id)?.s ?? 0)) best.set(m.id, { m, s })
    }))
    const all = [...best.values()].sort((a, b) => b.s - a.s)
    const close = all.filter((x) => x.s > 0.55)
    return { url: u, guesses: g, results: (close.length ? close : all).slice(0, 6).map((x) => x.m) }
  }

  const run = async (file: Blob) => {
    const id = ++turn.current
    const u = URL.createObjectURL(file)
    setUrl(u); setError(null); setResults([]); setGuesses([]); setProgress(0); setStep('read')
    try {
      const g = titleGuesses(await readText(file, setProgress))
      if (id !== turn.current) return
      setGuesses(g)
      const r = await find(g.slice(0, 5), u, g)
      if (id !== turn.current) return
      kept = r
      setResults(r.results)
    } catch (e) { setError(e instanceof Error ? e : new Error('Cette image est illisible. Essayez-en une autre.')) }
    if (id === turn.current) setStep('done')
  }
  const retry = async (q: string) => {
    if (!q.trim()) return
    const id = ++turn.current
    setError(null); setText(q)
    try {
      const r = await find([q], url, guesses)
      if (id !== turn.current) return
      kept = r
      setResults(r.results)
    } catch (e) { setError(e as Error) }
    setStep('done')
  }
  useEffect(() => { void takeShared('image/').then((f) => f && run(f)) }, [])
  const pick = (e: { currentTarget: HTMLInputElement }) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void run(f) }

  return (
    <main>
      <Bar title="Reconnaître un titre" />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} data-test="gallery" />
      {url && <div class="shot"><img src={url} alt="Image analysée" />{step === 'read' && <progress value={progress || undefined} aria-label="Lecture du texte" />}</div>}
      {step === 'idle' && <p class="hint">Cadrez le titre de près, bien net et de face. L’image est lue sur le téléphone et n’est envoyée nulle part.</p>}
      {step === 'read' && <p class="status" role="status">Lecture du texte…</p>}
      {step === 'search' && <p class="status" role="status">Recherche du film…</p>}
      {error && <Problem error={error} />}
      {step === 'done' && !error && (results.length
        ? <><h2 class="ask">Est-ce bien ce film ?</h2><ul class="rows">{results.map((f) => <Row key={f.id} film={f} />)}</ul></>
        : <Notice title={guesses.length ? 'Aucun film trouvé' : 'Aucun texte lisible'}><p>Corrigez le titre ci-dessous ou reprenez la photo de plus près.</p></Notice>)}
      {step === 'done' && (
        <section>
          {guesses.length > 0 && <><h2>Textes lus</h2><div class="chips wrap">{guesses.map((g) => <button class="chip" aria-pressed={g === text} onClick={() => retry(g)}>{g}</button>)}</div></>}
          <form class="searchbar" onSubmit={(e) => { e.preventDefault(); void retry(text) }}>
            <label class="field"><input placeholder="Corriger le titre" aria-label="Corriger le titre" value={text} onInput={(e) => setText(e.currentTarget.value)} /></label>
            <button class="round solid" aria-label="Chercher"><Icon name="search" /></button>
          </form>
        </section>
      )}
      <div class="stack">
        <button class={step === 'idle' ? 'btn main' : 'btn'} onClick={() => camera.current?.click()}>{url ? 'Reprendre une photo' : 'Prendre une photo'}</button>
        <button class="btn" onClick={() => gallery.current?.click()}>Choisir une image</button>
      </div>
    </main>
  )
}
