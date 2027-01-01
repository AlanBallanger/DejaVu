import type { Movie } from './types.ts'
import { plural, Poster } from './ui.tsx'

export interface Item { label: string; note?: string; options: Movie[]; choices: number[]; sure: boolean; multi?: boolean }

/** Liste à valider avant d'ajouter des films : douteux d'abord, puis reconnus, puis introuvables. */
export function Review({ items, change, unknownHelp, onConfirm }: { items: Item[]; change: (i: Item[]) => void; unknownHelp: string; onConfirm: () => void }) {
  const set = (i: number, choices: number[]) => change(items.map((x, k) => (k === i ? { ...x, choices } : x)))
  const toggle = (it: Item, i: number, id: number) =>
    set(i, it.choices.includes(id) ? it.choices.filter((c) => c !== id) : it.multi ? [...it.choices, id] : [id])
  const groups: [string, string, { it: Item; i: number }[]][] = [
    ['À vérifier', 'Plusieurs films possibles, ou un titre différent. Touchez le bon, ou laissez de côté.', []],
    ['Reconnus', 'Décochez ceux que vous ne voulez pas ajouter.', []],
    ['Introuvables', unknownHelp, []],
  ]
  items.forEach((it, i) => groups[it.sure ? 1 : it.options.length ? 0 : 2][2].push({ it, i }))
  const n = new Set(items.flatMap((i) => i.choices)).size
  return (
    <>
      {groups.filter((g) => g[2].length).map(([title, help, list]) => (
        <section key={title}>
          <h2>{title} <small>{list.length}</small></h2><p class="hint">{help}</p>
          <ul class="rows">
            {list.map(({ it, i }) => title === 'Introuvables' ? <li key={i} class="row plain">{it.label}</li> : title === 'Reconnus' ? (
              <li key={i} class="row"><label class="row-main">
                <Poster film={it.options[0]} />
                <span><strong>{it.options[0].title}</strong><small>{[it.options[0].year, it.note].filter(Boolean).join(' · ')}</small></span>
                <input type="checkbox" checked={it.choices.length > 0} onChange={(e) => set(i, e.currentTarget.checked ? [it.options[0].id] : [])} />
              </label></li>
            ) : (
              <li key={i} class="verify"><strong>{it.label}{it.multi && <small> (plusieurs choix possibles)</small>}</strong>
                <div class="shelf">{it.options.map((o) => (
                  <button key={o.id} class="option" aria-pressed={it.choices.includes(o.id)} onClick={() => toggle(it, i, o.id)}>
                    <Poster film={o} /><small>{o.title}{o.year ? ` (${o.year})` : ''}</small>
                  </button>
                ))}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {n > 0 && <div class="footer"><button class="btn main" onClick={onConfirm}>Ajouter {plural(n, 'film', 'films')}</button></div>}
    </>
  )
}
