import { expect, test } from 'vitest'
import { parseCsv, toCsv } from '../src/csv'
import { findSeries, parseDates, rank, readImport, similarity, titleGuesses, type Candidate } from '../src/match'
import { fromJson, toCsvExport, toJson, toMerge } from '../src/backup'
import { canon, extract } from '../src/extract'
import { pickSeeds, recommend } from '../src/reco'
import type { Film } from '../src/types'

const cand = (id: number, title: string, year: number, votes = 100, originalTitle = title): Candidate => ({
  id, title, originalTitle, year, votes, release: null, poster: null, backdrop: null, genres: [], runtime: null,
  overview: '', directors: [], cast: [], detailsAt: 0,
})
const film = (id: number, p: Partial<Film> = {}): Film => ({
  ...cand(id, 'Le "Grand", bleu', 1988), status: 'seen', watchedOn: null, rating: null, addedAt: 1, updatedAt: 1, ...p,
})

test('csv : guillemets, point-virgule, aller-retour', () => {
  expect(parseCsv('\uFEFFTitle,Date\r\n"A, ""b""",1\r\n')).toEqual([['Title', 'Date'], ['A, "b"', '1']])
  expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']])
  expect(parseCsv('Title')).toEqual([['Title']])
  expect(parseCsv(toCsv([['x\ny', null, 3]]))).toEqual([['x\ny', '', '3']])
})
test('dates : ordre français ou américain déduit du fichier', () => {
  expect(parseDates(['03/04/2023', '25/12/2022'])).toEqual(['2023-04-03', '2022-12-25'])
  expect(parseDates(['3/4/23', '12/25/22'])).toEqual(['2023-03-04', '2022-12-25'])
  expect(parseDates(['2020-01-31', '', '31/02/2020'])).toEqual(['2020-01-31', null, null])
})
test('netflix : séries écartées, films à deux-points gardés', () => {
  const t = ['Dark: Saison 1: Secrets', 'Kill Bill: Volume 2', 'Lupin: Partie 2: Chapitre 6', 'Mission: Impossible', 'The Crown: Season 4: Fairytale',
    'Glass Onion: Une histoire à couteaux tirés', 'Show: A: 1', 'Show: A: 2', 'Show: B: 3', 'Black Mirror: Saison 3: San Junipero']
  expect([...findSeries(t)]).toEqual([t[0], t[2], t[4], t[6], t[7], t[8], t[9]])
})
test('netflix : doublons regroupés avec la date la plus récente', () => {
  const r = readImport('Title,Date\n"Roma","01/02/2020"\n"Roma","15/03/2021"\n"Dark: Saison 1: X","01/01/2020"')
  expect(r).toMatchObject({ source: 'netflix', series: 1, rows: [{ title: 'Roma', date: '2021-03-15', status: 'seen' }] })
})
test('letterboxd : notes sur 5 converties, liste à voir reconnue', () => {
  expect(readImport('Date,Name,Year,Letterboxd URI,Rating\n2024-01-01,Heat,1995,x,4.5').rows[0]).toMatchObject({ title: 'Heat', year: 1995, rating: 9, date: null })
  expect(readImport('Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1995,x', 'watchlist.csv').rows[0].status).toBe('wish')
})
test('rapprochement : exact = sûr, homonymes crédibles = à vérifier', () => {
  expect(similarity('Amélie', 'AMELIE')).toBe(1)
  expect(rank('Roma', null, [cand(1, 'Roma', 2018, 9000), cand(2, 'Roma', 1972, 300)])).toMatchObject({ sure: true, candidates: [{ id: 1 }, { id: 2 }] })
  expect(rank('Dune', null, [cand(1, 'Dune', 2021, 9000), cand(2, 'Dune', 1984, 3000)]).sure).toBe(false)
  expect(rank('Dune', 1984, [cand(1, 'Dune', 2021, 9000), cand(2, 'Dune', 1984, 3000)])).toMatchObject({ sure: true, candidates: [{ id: 2 }, { id: 1 }] })
  expect(rank('Roma', null, [cand(1, 'Roma', 2018, 9000), cand(2, 'Roma', 1972, 300)], '2010-01-01').candidates[0].id).toBe(2)
  expect(rank('Zzz', null, [cand(1, 'Roma', 2018)]).candidates).toEqual([])
})
test('ocr : gros texte en premier, lignes voisines recollées', () => {
  const g = titleGuesses([{ text: 'LE GRAND', height: 90, confidence: 90 }, { text: 'BLEU', height: 92, confidence: 92 }, { text: 'Regarder maintenant', height: 20, confidence: 95 }, { text: '|~', height: 200, confidence: 90 }])
  expect(g.slice(0, 3)).toContain('LE GRAND BLEU')
  expect(g[g.length - 1]).toBe('Regarder maintenant')
})
test('sauvegarde : aller-retour JSON et CSV, fusion', () => {
  const f = film(5, { watchedOn: '2020-01-02', rating: 8 })
  const { votes, ...clean } = f as any
  expect(fromJson(toJson([f]))).toEqual([clean])
  expect(readImport(toCsvExport([f])).rows).toEqual([{ title: f.title, year: 1988, date: '2020-01-02', rating: 8, status: 'seen', tmdbId: 5 }])
  expect(() => fromJson('{}')).toThrow()
  const cur = new Map([[1, film(1, { updatedAt: 5 })]])
  expect(toMerge([film(1, { updatedAt: 3 }), film(2)], cur).map((x) => x.id)).toEqual([2])
})

test('recommandations : notes, genres, films connus ou écartés, variété', () => {
  const loved = film(1, { title: 'Aimé', rating: 10, genres: ['Drame'] })
  const hated = film(2, { title: 'Détesté', rating: 2, genres: ['Horreur'] })
  const ok = film(3, { title: 'Correct', rating: 6, genres: ['Comédie'] })
  const lib = [loved, hated, ok]
  expect(pickSeeds(lib).map((f) => f.id)).toEqual([1, 3])
  const c = (id: number, genres: string[], average = 7) => ({ ...cand(id, 'F' + id, 2000, 2000), genres, average })
  const near = [{ seed: loved, list: [c(3, []), c(10, ['Drame']), c(11, ['Horreur']), c(12, ['Drame'], 4), c(99, ['Drame'])] }, { seed: ok, list: [c(20, ['Comédie']), c(10, ['Drame'])] }]
  const r = recommend(lib, near, new Set([99]))
  const ids = r.map((x) => x.film.id)
  expect(r[0]).toMatchObject({ film: { id: 10 }, because: 'Aimé' })
  expect(ids).not.toContain(3)
  expect(ids).not.toContain(99)
  expect(ids.indexOf(11)).toBeGreaterThan(0)
  expect(ids.indexOf(12)).toBeGreaterThan(ids.indexOf(11))
  expect(recommend(lib, [], new Set())).toEqual([])
})

const CATALOG = [['Titanic', 1997, 25000], ['Avatar', 2009, 31000], ["Avatar : La Voie de l'eau", 2022, 12000], ['Le Grand Bleu', 1988, 1900], ['Bleu', 1993, 900], ['Le Bon, la Brute et le Truand', 1966, 9000],
  ["Harry Potter à l'école des sorciers", 2001, 27000], ['Harry Potter et la Chambre des secrets', 2002, 22000], ['Rocky II', 1979, 4000], ['Rocky', 1976, 8000], ['Dune', 2021, 12000], ['Dune', 1984, 3000],
  ['La vie est belle', 1997, 13000], ['La Haine', 1995, 4000], ['Heat', 1995, 7000], ['Hier', 2018, 5], ['Intouchables', 2011, 17000], ['Vu', 2000, 9]].map(([t, y, v], i) => cand(i + 1, t as string, y as number, v as number))
// Comme TMDB : tous les mots de la requête doivent figurer dans le titre.
const fakeSearch = async (q: string) => {
  const y = q.match(/^(.+) ((?:19|20)\d\d)$/)
  const w = canon(y ? y[1] : q).split(' ')
  return CATALOG.filter((m) => (!y || m.year === +y[2]) && w.every((x) => canon(m.title).split(' ').some((t) => t.startsWith(x))))
}
const titles = async (t: string) => (await extract(t, fakeSearch)).found.map((f) => f.options[0].title + (f.sure ? '' : '?'))
test('texte libre : dictée sans ponctuation', async () => {
  expect(await titles("alors j'ai vu titanic avatar le grand bleu et la haine puis intouchables")).toEqual(['Titanic', 'Avatar', 'Le Grand Bleu', 'La Haine', 'Intouchables'])
  expect(await titles('hier la vie est belle heat rocky deux')).toEqual(['La vie est belle', 'Heat', 'Rocky II'])
})
test('texte libre : virgules, sagas, années, doublons, inconnus', async () => {
  expect(await titles('Le bon, la brute et le truand, Heat')).toEqual(['Le Bon, la Brute et le Truand', 'Heat'])
  expect(await titles("avatar la voie de l'eau")).toEqual(["Avatar : La Voie de l'eau"])
  expect(await titles('dune 1984\nDune')).toEqual(['Dune', 'Dune?'])
  const r = await extract('- Titanic\n- titanic\n2. tous les harry potter\n- Zorglub infernal', fakeSearch)
  expect(r.found.map((f) => [f.options.length, f.multi])).toEqual([[1, false], [2, true]])
  expect(r.unknown).toEqual(['Zorglub infernal'])
  expect(await extract(' , \n', fakeSearch)).toEqual({ found: [], unknown: [] })
})
