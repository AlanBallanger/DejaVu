import { useState } from 'preact/hooks'
import { signal } from '@preact/signals'
import { toCsvExport, toJson } from '../backup.ts'
import { back, go } from '../router.ts'
import { enrich, exportedAt, films, markExported, unsaved } from '../store.ts'
import { apiKey, setApiKey, testKey } from '../tmdb.ts'
import { Bar, frDate, plural, say, today } from '../ui.tsx'

export const installer = signal<any>(null)
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer.value = e })
addEventListener('appinstalled', () => { installer.value = null })

async function exportAs(kind: 'json' | 'csv') {
  const all = [...films.value.values()].sort((a, b) => a.addedAt - b.addedAt)
  const file = kind === 'json'
    ? new File([toJson(all)], `dejavu-${today()}.json`, { type: 'application/json' })
    : new File(['\uFEFF' + toCsvExport(all)], `dejavu-${today()}.csv`, { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  if (kind === 'json') await markExported()
  say(`${file.name} enregistré dans vos téléchargements`)
}

export function Settings() {
  const at = exportedAt.value
  const n = films.value.size
  return (
    <main>
      <Bar title="Réglages" />
      {installer.value && (
        <section><h2>Installer Dejavu</h2><p>Pour l’ouvrir depuis l’écran d’accueil et lui partager des captures.</p>
          <button class="btn main" onClick={() => installer.value.prompt()}>Installer l’application</button></section>
      )}
      <section>
        <h2>Sauvegarde</h2>
        <p>Votre collection ({plural(n, 'film', 'films')}) n’existe que sur ce téléphone. Effacer les données du navigateur la supprimerait : exportez-la de temps en temps.</p>
        <p class="hint">{at ? `Dernière sauvegarde complète : ${frDate(new Date(at).toISOString().slice(0, 10))}${unsaved.value ? `, ${plural(unsaved.value, 'film modifié', 'films modifiés')} depuis` : ''}.` : 'Aucune sauvegarde complète pour le moment.'}</p>
        <div class="stack">
          <button class="btn main" disabled={!n} onClick={() => exportAs('json')}>Exporter la sauvegarde complète</button>
          <button class="btn" disabled={!n} onClick={() => exportAs('csv')}>Exporter pour un tableur (CSV)</button>
          <button class="btn" onClick={() => go('import')}>Importer Netflix ou une sauvegarde</button>
        </div>
      </section>
      <section>
        <h2>Catalogue</h2>
        <p>{apiKey.value ? 'Connecté à TMDB.' : 'Non connecté. La recherche et les affiches demandent une clé gratuite.'}</p>
        <button class="btn" onClick={() => go('cle')}>{apiKey.value ? 'Changer de clé' : 'Connecter le catalogue'}</button>
      </section>
      <p class="hint">Version du {__BUILD__}.</p>
      <p class="hint">Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB. Disponibilités en streaming : JustWatch.</p>
    </main>
  )
}

export function Key() {
  const [key, setKey] = useState(apiKey.value)
  const [state, setState] = useState<'idle' | 'busy'>('idle')
  const [error, setError] = useState('')
  const submit = async (e: Event) => {
    e.preventDefault()
    const k = key.trim()
    if (!k) return setError('Collez votre clé TMDB.')
    setState('busy'); setError('')
    try {
      await testKey(k)
      setApiKey(k)
      say('Catalogue connecté')
      void enrich()
      back()
    } catch (err) {
      setError((err as Error).message.replace(' dans les réglages', ''))
      setState('idle')
    }
  }
  return (
    <main>
      <Bar title="Connecter le catalogue" />
      <p>Les films, affiches et dates viennent de TMDB, gratuit pour un usage personnel. Il faut une clé, une seule fois.</p>
      <ol class="steps">
        <li>Créez un compte gratuit sur <a href="https://www.themoviedb.org/signup" target="_blank" rel="noreferrer">themoviedb.org</a>.</li>
        <li>Ouvrez la page <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">API de votre compte</a> et demandez une clé pour un usage personnel.</li>
        <li>Copiez la « Clé d’API » et collez-la ici.</li>
      </ol>
      <form onSubmit={submit}>
        <label class="label" for="key">Clé d’API TMDB</label>
        <div class="field"><input id="key" autocomplete="off" autocapitalize="off" spellcheck={false} value={key} onInput={(e) => setKey(e.currentTarget.value)} aria-describedby="key-error" /></div>
        <p class="error" id="key-error" role="alert">{error}</p>
        <button class="btn main" disabled={state === 'busy'}>{state === 'busy' ? 'Vérification…' : 'Connecter'}</button>
      </form>
      <p class="hint">La clé reste sur ce téléphone et n’apparaît pas dans vos exports.</p>
    </main>
  )
}
