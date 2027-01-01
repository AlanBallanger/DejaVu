import { normalize, similarity, type Candidate } from './match.ts'

/**
 * Retrouve des titres de films dans un texte libre, écrit ou dicté, sans IA :
 * chaque suite de mots est cherchée dans le catalogue, puis on garde le découpage
 * qui couvre le mieux le texte avec de vrais titres.
 */
export interface Found { text: string; options: Candidate[]; sure: boolean; /** Saga : plusieurs films peuvent être cochés. */ multi: boolean }
export interface Extraction { found: Found[]; unknown: string[] }

const FILLER = new RegExp(
  '(?<![\\p{L}\\p{N}])(?:' + [
    "j['’ ]ai (?:aussi |déjà |bien |pas mal |beaucoup )*(?:vu|regardé|revu|adoré|aimé|maté)(?: aussi)?", "j['’ ]avais (?:vu|regardé)", "on a (?:vu|regardé)",
    "j['’ ]ai dû voir", "je (?:crois|pense) (?:avoir vu|que j['’ ]ai vu)", 'je (?:crois|pense)', 'je me souviens (?:de|du|des)', 'il y a (?:aussi|eu)', 'y a (?:aussi|eu)', "(?:et )?(?:puis|ensuite|après|aussi|également)",
    "peut[- ]être", "c['’ ]était", 'les films?', 'le film', 'euh+', 'heu+', 'bah', 'ben', 'voilà', 'du coup', 'et cetera', 'etc',
  ].join('|') + ')(?![\\p{L}\\p{N}])', 'giu')
const STOP = new Set(('a ai alors après as au aussi autre autres aux avec avoir beaucoup bien bon car ce ces cet cette ceux chez comme d dans de déjà des deux du elle en encore est et était eu eux fait film films ' +
  'hier il ils j je l la là le les leur lui ma mais me même mes moi mon ne non nous on ou où oui par pas petit peu plus pour qu quand que qui s sa sans se ses si son sont sur ta te tes toi ton tous tout toute très ' +
  'trop tu un une vers vos vous vu y the of and in an to').split(' ').map(normalize))

const NUMBERS: Record<string, string> = {
  ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', deux: '2', trois: '3', quatre: '4', cinq: '5',
  six: '6', sept: '7', huit: '8', neuf: '9', dix: '10', '1er': '1', '1re': '1', '2e': '2', '3e': '3', '4e': '4', '5e': '5',
}
/** Forme commune à « Rocky II », « rocky 2 » et « rocky deux ». */
export const canon = (s: string) => normalize(s.normalize('NFKC')).split(' ').map((w) => NUMBERS[w] ?? w).join(' ')

interface Word { text: string; /** Une virgule ou équivalent suit ce mot. */ end: boolean }
const MAX_WORDS = 8

export function toLines(text: string): Word[][] {
  return text.replace(/\r/g, '').split(/\n|•|;/).map((line) => {
    const words: Word[] = []
    const cleaned = line.replace(FILLER, ' , ').replace(/^\s*(?:[-*–—]|\d{1,3}[.)])\s+/, '').replace(/[.!?…]+(?=\s|$)/g, ' , ').replace(/,/g, ' , ')
    for (const t of cleaned.split(/\s+/)) {
      if (t === ',') { if (words.length) words[words.length - 1].end = true }
      else if (normalize(t)) words.push({ text: t.replace(/^["«“(]+|["»”)]+$/g, ''), end: false })
    }
    if (words.length) words[words.length - 1].end = true
    return words
  }).filter((l) => l.length)
}

interface Span extends Found { from: number; to: number; value: number }

/** Juge si une suite de mots correspond à un titre. `alone` : elle est isolée par la ponctuation. */
export function judge(text: string, results: Candidate[], alone: boolean, crosses: boolean): { value: number; options: Candidate[]; sure: boolean; multi: boolean } | null {
  const year = text.match(/\s\(?((?:19|20)\d\d)\)?$/)
  const full = canon(text)
  const bare = year ? canon(text.slice(0, year.index)) : full
  const words = full.split(' ')
  const meaty = words.filter((w) => !STOP.has(w))
  if (!meaty.length && (words.length < 2 || !alone)) return null
  const titles = (m: Candidate) => [canon(m.title), canon(m.originalTitle)]
  const byVotes = (a: Candidate, b: Candidate) => b.votes - a.votes
  const worth = (m: Candidate) => words.length ** 1.5 * Math.log10(m.votes + 10)

  const exact = results.filter((m) => titles(m).includes(full) || (year && m.year === Number(year[1]) && titles(m).includes(bare))).sort(byVotes)
  const floor = alone ? 0 : words.length === 1 ? 300 : 30
  if (exact.length && exact[0].votes >= floor) {
    const rival = exact[1] && exact[1].votes * 5 > exact[0].votes
    const vague = words.length === 1 && !alone && exact[0].votes < 1000
    return { value: worth(exact[0]), options: exact.slice(0, 5), sure: !rival && !vague, multi: false }
  }
  // Au-delà d'une virgule, seul un titre exact est crédible (« Le Bon, la Brute et le Truand »).
  if (crosses) return null
  const big = meaty.some((w) => w.length >= 4) || (words.length > 1 && /\d/.test(full) && meaty.length > 1)
  const saga = results.filter((m) => titles(m).some((t) => t.startsWith(full + ' ')) && m.votes >= (alone ? 50 : words.length === 1 ? 3000 : 1000)).sort(byVotes)
  if (big && saga.length) return { value: worth(saga[0]) * 0.8, options: saga.slice(0, 10), sure: false, multi: saga.length > 1 }
  const near = results.map((m) => ({ m, s: Math.max(similarity(text, m.title), similarity(text, m.originalTitle)) }))
    .filter((x) => x.s >= (alone ? 0.6 : 0.82) && (alone || (words.length > 1 && x.m.votes >= 300))).sort((a, b) => b.s - a.s || b.m.votes - a.m.votes)
  if (near.length) return { value: worth(near[0].m) * 0.5, options: near.slice(0, 5).map((x) => x.m), sure: false, multi: false }
  return null
}

export async function extract(text: string, search: (q: string) => Promise<Candidate[]>, onProgress: (done: number, total: number) => void = () => {}, live = () => true): Promise<Extraction> {
  const lines = toLines(text)
  const total = lines.reduce((n, l) => n + l.length, 0)
  const spans: Span[][] = lines.map(() => [])
  const jobs = lines.flatMap((l, li) => l.map((_, from) => ({ li, from })))
  let next = 0
  let done = 0
  const work = async () => {
    while (next < jobs.length && live()) {
      const { li, from } = jobs[next++]
      const line = lines[li]
      for (let to = from; to < line.length && to - from < MAX_WORDS; to++) {
        const part = line.slice(from, to + 1)
        const q = part.map((w) => w.text).join(' ')
        const alone = (from === 0 || line[from - 1].end) && line[to].end
        if (part.length === 1 && !alone && STOP.has(normalize(q))) continue
        const results = await search(q)
        const hit = judge(q, results, alone, part.slice(0, -1).some((w) => w.end))
        if (hit) spans[li].push({ ...hit, text: q, from, to })
        // Le catalogue exige tous les mots : rien ici veut dire rien non plus avec un mot de plus.
        if (!results.length) break
      }
      onProgress(++done, total)
    }
  }
  await Promise.all(Array.from({ length: 8 }, work))

  const found: Found[] = []
  const unknown: string[] = []
  const seen = new Set<number>()
  lines.forEach((line, li) => {
    // Découpage optimal, de droite à gauche.
    const best = new Array<number>(line.length + 1).fill(0)
    const take = new Array<Span | null>(line.length).fill(null)
    for (let i = line.length - 1; i >= 0; i--) {
      best[i] = best[i + 1]
      for (const s of spans[li]) if (s.from === i && s.value + best[s.to + 1] > best[i]) { best[i] = s.value + best[s.to + 1]; take[i] = s }
    }
    let rest: string[] = []
    const flush = () => {
      while (rest.length && STOP.has(normalize(rest[0]))) rest.shift()
      while (rest.length && STOP.has(normalize(rest[rest.length - 1]))) rest.pop()
      if (rest.join('').length > 2) unknown.push(rest.join(' '))
      rest = []
    }
    for (let i = 0; i < line.length;) {
      const s = take[i]
      if (s) {
        flush()
        if (!seen.has(s.options[0].id)) { seen.add(s.options[0].id); found.push({ text: s.text, options: s.options, sure: s.sure, multi: s.multi }) }
        i = s.to + 1
      } else {
        rest.push(line[i].text)
        if (line[i].end) flush()
        i++
      }
    }
    flush()
  })
  return { found, unknown }
}
