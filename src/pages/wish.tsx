import { signal } from '@preact/signals'
import { useEffect, useState } from 'preact/hooks'
import { pickSeeds, recommend, taste, type Suggestion } from '../reco.ts'
import { swap } from '../router.ts'
import { films, getMeta, hidden, ready, seen, setMeta, wish } from '../store.ts'
import { ApiError, apiKey, similar } from '../tmdb.ts'
import { GearButton, Notice, plural, Tile } from '../ui.tsx'
import { Problem } from './discover.tsx'
import { Library } from './library.tsx'

const view = signal<'reco' | 'list'>('reco')
const recos = signal<Suggestion[] | null>(null)
let computedFor = ''

export function WishPage() {
  return (
    <main>
      <header class="top"><h1>À voir</h1><GearButton /></header>
      <div class="switch" role="group" aria-label="Affichage">
        <button aria-pressed={view.value === 'reco'} onClick={() => { view.value = 'reco' }}>Pour moi</button>
        <button aria-pressed={view.value === 'list'} onClick={() => { view.value = 'list' }}>Ma liste{wish.value.length ? ` (${wish.value.length})` : ''}</button>
      </div>
      {view.value === 'reco' ? <Recos /> : <Library status="wish" bare />}
    </main>
  )
}

function Recos() {
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const all = [...films.value.values()]
  const base = seen.value.filter((f) => f.id > 0)
  const signature = all.map((f) => `${f.id}:${taste(f)}`).sort().join()

  const run = async () => {
    if (!base.length || !apiKey.value) return
    setError(null)
    if (!recos.value) recos.value = (await getMeta<Suggestion[]>('recos')) ?? null
    if (computedFor === signature) return
    setBusy(true)
    try {
      const seeds = pickSeeds(all)
      const near = await Promise.all(seeds.map(async (seed) => ({ seed, list: await similar(seed.id) })))
      recos.value = recommend(all, near, hidden.value)
      computedFor = signature
      await setMeta('recos', recos.value)
    } catch (e) { setError(e as Error) }
    setBusy(false)
  }
  useEffect(() => { void run() }, [signature, apiKey.value])

  if (!ready.value) return null
  if (!apiKey.value) return <Problem error={new ApiError('key', 'Les recommandations s’appuient sur le catalogue TMDB.')} />
  if (!base.length) {
    return (
      <Notice title="Dites-moi ce que vous avez vu">
        <p>Marquez quelques films comme vus, et notez ceux que vous avez aimés. Les recommandations apparaîtront ici.</p>
        <button class="btn main" onClick={() => swap('films')}>Parcourir les films</button>
      </Notice>
    )
  }
  const shown = (recos.value ?? []).filter((r) => !films.value.has(r.film.id) && !hidden.value.has(r.film.id))
  const rated = base.filter((f) => f.rating).length
  return (
    <>
      <p class="hint lead">{`D’après ${plural(base.length, 'film vu', 'films vus')}${rated ? `, dont ${plural(rated, 'noté', 'notés')}` : ''}. `}{rated < 5 && 'Notez vos films pour affiner.'}</p>
      {error && !shown.length && <Problem error={error} retry={run} />}
      {!error && !busy && recos.value && !shown.length && <Notice title="Pas encore de suggestion"><p>Ajoutez d’autres films vus pour en obtenir.</p></Notice>}
      <div class="grid large">
        {shown.map((r) => <Tile key={r.film.id} film={r.film} note={`Comme ${r.because}`} />)}
        {busy && !shown.length && Array.from({ length: 6 }, () => <span class="tile"><span class="poster wait" /></span>)}
      </div>
    </>
  )
}
