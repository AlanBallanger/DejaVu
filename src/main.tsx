import '@fontsource-variable/bricolage-grotesque/wght.css'
import '@fontsource-variable/instrument-sans/wght.css'
import './styles.css'
import { render } from 'preact'
import { useEffect } from 'preact/hooks'
import { go, route, swap } from './router.ts'
import { sharedKind } from './shared.ts'
import { enrich, films, load } from './store.ts'
import { Icon, say, ToastView } from './ui.tsx'
import { Library, Pick } from './pages/library.tsx'
import { BrowsePage, Discover, Search } from './pages/discover.tsx'
import { FilmPage } from './pages/film.tsx'
import { Photo } from './pages/photo.tsx'
import { Import } from './pages/import.tsx'
import { Key, Settings } from './pages/settings.tsx'
import type { Browse } from './tmdb.ts'

const TABS = [['vus', 'Vus', 'eye'], ['avoir', 'À voir', 'bookmark'], ['decouvrir', 'Découvrir', 'compass']] as const

function Shared() {
  useEffect(() => { void sharedKind().then((k) => swap(k ?? 'vus')) }, [])
  return null
}

function Page({ path }: { path: string }) {
  const [page, a, b] = path.split('/')
  switch (page) {
    case 'avoir': return <Library key="wish" status="wish" />
    case 'decouvrir': return <Discover />
    case 'film': return <FilmPage key={a} id={Number(a)} />
    case 'ajouter': return <Search />
    case 'relier': return <Search key={a} attachTo={Number(a)} initial={films.value.get(Number(a))?.title} />
    case 'parcourir': return <BrowsePage key={path} kind={a as Browse['kind']} value={b && decodeURIComponent(b)} />
    case 'choisir': return <Pick />
    case 'photo': return <Photo />
    case 'import': return <Import />
    case 'reglages': return <Settings />
    case 'cle': return <Key />
    case 'partage': return <Shared />
    default: return <Library key="seen" status="seen" />
  }
}

function App() {
  const path = route.value
  const tab = TABS.some((t) => t[0] === path)
  return (
    <>
      <Page path={path} />
      {tab && (
        <nav>
          {TABS.map(([id, label, icon]) => (
            <button aria-current={path === id ? 'page' : undefined} onClick={() => (path === id ? scrollTo({ top: 0, behavior: 'smooth' }) : swap(id))}>
              <Icon name={icon} />{label}
            </button>
          ))}
          <button class="add" onClick={() => go('ajouter')} aria-label="Ajouter un film"><Icon name="plus" /></button>
        </nav>
      )}
      <ToastView />
    </>
  )
}

void load().then(() => {
  render(<App />, document.getElementById('app')!)
  setTimeout(() => void enrich(), 1500)
})
addEventListener('online', () => void enrich())

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload() })
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (!reg) return
    const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) say('Une nouvelle version est prête', 'Actualiser', () => w.postMessage('update'), 0) }
    offer(reg.waiting)
    reg.addEventListener('updatefound', () => {
      const w = reg.installing
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w) })
    })
  })
}
