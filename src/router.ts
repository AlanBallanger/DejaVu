import { signal } from '@preact/signals'

const read = () => location.hash.replace(/^#\/?/, '') || 'films'
export const route = signal(read())
const scrolls = new Map<string, number>()
let current = location.hash
let depth = 0

addEventListener('hashchange', () => {
  scrolls.set(current, scrollAt)
  current = location.hash
  route.value = read()
  const y = scrolls.get(current) ?? 0
  requestAnimationFrame(() => scrollTo(0, y))
})
let scrollAt = 0
addEventListener('scroll', () => { scrollAt = scrollY }, { passive: true })

export function go(path: string) {
  // Une nouvelle page s'ouvre en haut ; seul le retour restaure la position.
  scrolls.delete('#/' + path)
  depth++
  location.hash = '/' + path
}
/** Change d'onglet ou d'étape sans empiler d'historique. */
export function swap(path: string) {
  location.replace('#/' + path)
}
export function back() {
  if (depth > 0) { depth--; history.back() } else swap('films')
}
