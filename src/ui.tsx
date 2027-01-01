import { signal } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { back, go, route } from './router.ts'
import { films, remove, save, setStatus, unsaved } from './store.ts'
import { poster } from './tmdb.ts'
import type { Movie, Status } from './types.ts'

const PATHS = {
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  bookmark: 'M6.5 4h11v16L12 16l-5.5 4Z',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M15.5 8.5l-2 5-5 2 2-5Z',
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z M16 16l4 4',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4Z M12 10a3.2 3.2 0 1 0 0 6.400 3.2 3.2 0 0 0 0-6.400Z',
  back: 'M19 12H5 M11 6l-6 6 6 6',
  gear: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  check: 'M5 12.5l4.500 4.500L19 7.500',
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export function Poster({ film, mark }: { film: Movie; mark?: boolean }) {
  const [broken, setBroken] = useState(false)
  const status = mark ? films.value.get(film.id)?.status : undefined
  return (
    <span class="poster">
      {film.poster && !broken
        ? <img src={poster(film.poster)} alt="" loading="lazy" crossorigin="anonymous" onError={() => setBroken(true)} />
        : <span class="poster-text">{film.title}</span>}
      {status && <span class="mark"><Icon name={status === 'seen' ? 'check' : 'bookmark'} /></span>}
    </span>
  )
}

const fullDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const frDate = (d: string) => fullDate.format(new Date(d))
export const frShort = (d: string) => shortDate.format(new Date(d))
export const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`)
export const plural = (n: number, one: string, many: string) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

export const Tile = ({ film, mark, note }: { film: Movie; mark?: boolean; note?: string | null }) => (
  <a class="tile" href={`#/film/${film.id}`} onClick={(e) => { e.preventDefault(); go(`film/${film.id}`) }} aria-label={`${film.title}${film.year ? `, ${film.year}` : ''}`}>
    <Poster film={film} mark={mark} />
    {note && <span class="tile-note">{note}</span>}
  </a>
)

export const Bar = ({ title, children }: { title: string; children?: ComponentChildren }) => (
  <header class="bar">
    <button class="round" onClick={back} aria-label="Retour"><Icon name="back" /></button>
    <h1>{title}</h1>
    {children}
  </header>
)

export const GearButton = () => {
  const due = unsaved.value >= 15
  return <button class={due ? 'round due' : 'round'} onClick={() => go('reglages')} aria-label={due ? 'Réglages, sauvegarde conseillée' : 'Réglages et sauvegarde'}><Icon name="gear" /></button>
}

export const Notice = ({ title, children }: { title: string; children?: ComponentChildren }) => (
  <div class="notice"><h2>{title}</h2>{children}</div>
)

// --- Message bref avec action ---
interface Toast { text: string; action?: string; run?: () => void }
export const toast = signal<Toast | null>(null)
let timer = 0
let shownAt = 0
export function say(text: string, action?: string, run?: () => void, ms = 5000) {
  clearTimeout(timer)
  shownAt = performance.now()
  toast.value = { text, action, run }
  if (ms) timer = window.setTimeout(() => { toast.value = null }, ms)
}
const TABS = ['films', 'recherche', 'vus', 'avoir']
// Changer de page fait disparaître un simple message, mais pas une action encore utile.
route.subscribe(() => { if (toast.peek() && !toast.peek()!.action && performance.now() - shownAt > 1500) toast.value = null })
export const ToastView = () => {
  const t = toast.value
  return (
    <div class={TABS.includes(route.value) ? 'toast-zone' : 'toast-zone low'} role="status">
      {t && (
        <div class="toast"><span>{t.text}</span>
          {t.action && <button onClick={() => { toast.value = null; t.run?.() }}>{t.action}</button>}
        </div>
      )}
    </div>
  )
}

/** Range un film dans une liste, ou l'en retire s'il y est déjà, avec annulation. */
export async function toggle(m: Movie, status: Status) {
  const old = films.value.get(m.id)
  const undo = () => void (old ? save([old]) : remove(m.id))
  if (old?.status === status) {
    await remove(m.id)
    say('Retiré de ma collection', 'Annuler', undo)
  } else {
    await setStatus(m, status)
    say(status === 'seen' ? 'Ajouté aux films vus' : 'Ajouté aux films à voir', 'Annuler', undo)
  }
}

export function Actions({ film, compact }: { film: Movie; compact?: boolean }) {
  const status = films.value.get(film.id)?.status
  return (
    <div class={compact ? 'actions compact' : 'actions'}>
      <button class="act" aria-pressed={status === 'seen'} onClick={() => toggle(film, 'seen')}>
        <Icon name={status === 'seen' ? 'check' : 'eye'} />Vu
      </button>
      <button class="act" aria-pressed={status === 'wish'} onClick={() => toggle(film, 'wish')}>
        <Icon name="bookmark" />À voir
      </button>
    </div>
  )
}

export const Row = ({ film, children }: { film: Movie; children?: ComponentChildren }) => (
  <li class="row">
    <button class="row-main" onClick={() => go(`film/${film.id}`)}>
      <Poster film={film} />
      <span><strong>{film.title}</strong><small>{[film.year, film.genres[0]].filter(Boolean).join(' · ')}</small></span>
    </button>
    {children ?? <Actions film={film} compact />}
  </li>
)
