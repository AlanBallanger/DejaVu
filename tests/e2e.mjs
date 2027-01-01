// Parcours complet dans Chromium, avec un faux catalogue. Usage : npm run build && npm run e2e
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')

const DIST = new URL('../dist/', import.meta.url).pathname
const SHOTS = new URL('../.shots/', import.meta.url).pathname
mkdirSync(SHOTS, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.gz': 'application/gzip' }
// Servi dans un sous-dossier, comme sur GitHub Pages.
const server = createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname
  const f = join(DIST, p.replace(/^\/DejaVu\//, '') || 'index.html')
  if (!p.startsWith('/DejaVu/') || !existsSync(f)) { s.writeHead(404).end(); return }
  s.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'text/plain' }).end(readFileSync(f))
}).listen(0)
const BASE = `http://localhost:${server.address().port}/DejaVu/`

const T = ['Le Grand Bleu|1988', 'Dune|2021', 'Dune|1984', 'Roma|2018', 'La Haine|1995', 'Parasite|2019', 'Le Fabuleux Destin d’Amélie Poulain|2001', 'Heat|1995', 'Portrait de la jeune fille en feu|2019', 'Interstellar|2014',
  'Les Demoiselles de Rochefort|1967', 'Playtime|1967', 'Anatomie d’une chute|2023', 'Le Samouraï|1967', 'Mad Max : Fury Road|2015', 'Persepolis|2007', 'In the Mood for Love|2000', 'La Jetée|1962', 'Un prophète|2009', 'Whiplash|2014', 'Alien|1979']
const G = [18, 878, 28, 35, 53, 80, 16]
const MOVIES = T.map((t, i) => { const [title, y] = t.split('|'); return { id: i + 1, title, original_title: title, release_date: `${y}-05-11`, poster_path: `/${i + 1}.jpg`, backdrop_path: `/b${i + 1}.jpg`, genre_ids: [G[i % 7], G[(i + 2) % 7]], overview: 'Deux amis d’enfance, séparés puis réunis par la même passion, se défient jusqu’aux limites du raisonnable. Un récit ample sur la rivalité, la mer et ce que l’on choisit de laisser derrière soi.', vote_average: 7.5, vote_count: 9000 - i * 300 } })
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const soon = new Date(Date.now() + 9 * 864e5).toISOString()
const releases = (date) => ({ results: [{ iso_3166_1: 'FR', release_dates: [{ type: 3, release_date: date }] }] })
let calls = []
function api(u) {
  const p = u.pathname.replace('/3', '')
  calls.push(u.href)
  if (u.searchParams.get('api_key') !== 'bonne') return [401, {}]
  if (p === '/search/movie') {
    const q = norm(u.searchParams.get('query')); const y = u.searchParams.get('year')
    return [200, { results: MOVIES.filter((m) => q && norm(m.title).includes(q) && (!y || m.release_date.startsWith(y))) }]
  }
  if (p === '/search/keyword') return [200, { results: [{ id: 99, name: u.searchParams.get('query') }] }]
  if (p === '/discover/movie') { const n = Number(u.searchParams.get('page')); return [200, { results: n === 1 ? MOVIES : [], total_pages: 1 }] }
  const rec = p.match(/^\/movie\/(\d+)\/recommendations$/)
  if (rec) return [200, { results: [1, 2, 3, 4, 5].map((k) => MOVIES[(Number(rec[1]) + k * 2) % MOVIES.length]) }]
  const m = p.match(/^\/movie\/(\d+)(\/release_dates)?$/)
  if (m?.[2]) return [200, releases(soon)]
  if (m) {
    const f = MOVIES[m[1] - 1]
    return [200, { ...f, genre_ids: undefined, genres: f.genre_ids.map((id) => ({ id, name: 'x' })), runtime: 85 + f.id * 6, release_dates: releases(f.release_date + 'T00:00:00.000Z'), credits: { cast: [{ name: 'Jean Reno' }, { name: 'Rosanna Arquette' }], crew: [{ job: 'Director', name: 'Luc Besson' }] }, 'watch/providers': { results: { FR: { flatrate: [{ provider_name: 'Canal+' }] } } } }]
  }
  return [200, {}]
}
const art = (u) => {
  const back = /\/b(\d+)/.exec(u); const id = Number(/(\d+)\.jpg/.exec(u)[1]); const h = (id * 67) % 360
  const [w, hh] = back ? [780, 439] : [342, 513]
  const words = T[id - 1].split('|')[0].split(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}"><defs><linearGradient id="g" x2=".4" y2="1"><stop stop-color="hsl(${h} 55% 52%)"/><stop offset="1" stop-color="hsl(${h + 50} 55% 18%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * .65}" cy="${hh * .35}" r="${w * .22}" fill="hsl(${h + 180} 60% 70%)" opacity=".8"/>${back ? '' : words.map((x, i) => `<text x="24" y="${470 - (words.length - 1 - i) * 42}" font-family="sans-serif" font-weight="800" font-size="38" fill="#fff">${x.replace('&', '')}</text>`).join('')}</svg>`
}
async function mock(ctx) {
  await ctx.route('https://api.themoviedb.org/**', (r) => { const [status, json] = api(new URL(r.request().url())); return r.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } }) })
  await ctx.route('https://image.tmdb.org/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: art(r.request().url()), headers: { 'access-control-allow-origin': '*' } }))
}

const browser = await chromium.launch()
const device = { viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'fr-FR', acceptDownloads: true }
const errors = []
const ok = (s) => console.log('✓', s)
// Collection de départ pour les parties qui ne testent pas l'ajout.
const SEED = Buffer.from(JSON.stringify({ format: 'dejavu', version: 1, films: MOVIES.slice(0, 16).map((m, i) => ({
  id: m.id, title: m.title, originalTitle: m.title, year: Number(m.release_date.slice(0, 4)), poster: m.poster_path, backdrop: m.backdrop_path, genres: ['Drame', 'Comédie'].slice(i % 2),
  overview: m.overview, directors: ['Luc Besson'], cast: [], runtime: 120, detailsAt: 1, status: i % 2 ? 'wish' : 'seen', addedAt: i, updatedAt: 1 })) }))
async function open(seeded) {
  const ctx = await browser.newContext({ ...device, serviceWorkers: 'block' })
  await mock(ctx)
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = async (n) => {
    await page.waitForTimeout(350)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `débordement horizontal : ${n}`)
    await page.screenshot({ path: `${SHOTS}${n}.png` })
  }
  const btn = (name, exact = true) => page.getByRole('button', { name, exact })
  const step = async (name, fn) => { try { await fn(); ok(name) } catch (e) { await page.screenshot({ path: SHOTS + 'echec.png' }); console.error('✗', name); throw e } }
  if (seeded) {
    await page.addInitScript(() => localStorage.setItem('tmdb', 'bonne'))
    await page.goto(BASE + '#/import')
    await page.locator('[data-test=import]').setInputFiles({ name: 'd.json', mimeType: 'application/json', buffer: SEED })
    await page.locator('.grid .tile').first().waitFor()
  }
  return { ctx, page, shot, btn, step }
}
async function collection() {
  const { page, shot, btn, step } = await open(false)
  await step('premier lancement et clé', async () => {
    await page.goto(BASE)
    await shot('01-accueil-vide')
    await btn('Connecter le catalogue').click()
    await page.getByLabel('Clé d’API TMDB').fill('mauvaise')
    await btn('Connecter').click()
    await page.getByText('TMDB refuse cette clé').waitFor()
    await shot('02-cle')
    await page.getByLabel('Clé d’API TMDB').fill('bonne')
    await btn('Connecter').click()
    await page.locator('.grid a.tile').nth(5).waitFor()
    await shot('03-films')
  })
  await step('ajout en une touche, annulation, fiche complétée', async () => {
    await page.getByLabel('Chercher un film').fill('dune 2021')
    const row = page.locator('.row').filter({ hasText: '2021' })
    await row.getByRole('button', { name: 'Vu', exact: true }).click()
    assert.equal(await page.locator('.row').count(), 1)
    await shot('04-recherche')
    await btn('Annuler').click()
    await page.locator('.act[aria-pressed=false]').first().waitFor()
    await page.getByLabel('Chercher un film').fill('grand')
    await page.locator('.row').filter({ hasText: 'Grand Bleu' }).getByRole('button', { name: 'Vu', exact: true }).click()
    await page.goBack()
    await page.waitForFunction(() => document.querySelector('.searchbar input').value === '')
    await page.getByLabel('Chercher un film').fill('grand')
    await page.locator('.row-main').first().click()
    await page.getByText('11 mai 1988').waitFor()
    await page.getByText('Canal+').waitFor()
  })
  await step('note et date facultatives', async () => {
    await btn('8 sur 10').click()
    await page.getByText('Ma note : 8 sur 10').waitFor()
    await btn('Aujourd’hui').click()
    await btn('Effacer').waitFor()
    await shot('05-fiche')
    await page.reload()
    await page.getByText('Ma note : 8 sur 10').waitFor()
  })
  await step('découverte : sorties, genre, thème, retour', async () => {
    await page.goto(BASE + '#/films')
    await page.locator('.shelf .tile-note').first().waitFor()
    await btn('Science-fiction').click()
    await page.getByRole('heading', { name: 'Science-fiction' }).waitFor()
    await page.locator('.grid a.tile').nth(5).waitFor()
    await shot('06-genre')
    await btn('Retour').click()
    await btn('Voyage dans le temps').click()
    await page.getByRole('heading', { name: 'Voyage dans le temps' }).waitFor()
    await page.locator('.grid a.tile').first().waitFor()
    assert.ok(calls.some((c) => c.includes('with_keywords=99')))
    await page.evaluate(() => scrollTo(0, 300)); await page.waitForTimeout(100)
    await page.locator('.grid a.tile').nth(10).click()
    await page.locator('.film-head h1').waitFor()
    assert.equal(await page.evaluate(() => scrollY), 0)
    await btn('Retour').click()
    await page.locator('.grid a.tile').nth(10).waitFor()
    await page.waitForTimeout(150)
    assert.ok((await page.evaluate(() => scrollY)) > 200, 'position restaurée')
  })
  await step('import Netflix', async () => {
    await page.goto(BASE + '#/import')
    await shot('07-import')
    const csv = 'Title,Date\n"Dark: Saison 1: Secrets","25/12/2020"\n"Roma","13/02/2019"\n"Dune","02/01/2022"\n"Le Grand Bleu","01/01/2015"\n"Heat","03/03/2020"\n"La Haine","03/03/2021"\n"Persepolis","03/03/2021"\n"Alien","04/03/2021"\n"Truc inconnu","03/03/2021"'
    await page.locator('[data-test=import]').setInputFiles({ name: 'NetflixViewingHistory.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await page.getByText('1 épisode de série ignoré').waitFor()
    await shot('08-verifier')
    await page.locator('.option').first().click()
    await btn('Ajouter 7 films').click()
    await page.getByText('6 films ajoutés ou complétés').waitFor()
    await page.goto(BASE + '#/film/1')
    await page.getByText('Ma note : 8 sur 10').waitFor()
    assert.notEqual(await page.locator('#d').inputValue(), '2015-01-01')
    await page.goto(BASE + '#/import')
    await page.locator('[data-test=import]').setInputFiles({ name: 'n.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await page.getByText('7 films déjà importés').waitFor()
  })
  await step('à voir et choix du soir', async () => {
    for (const i of [6, 9, 11, 13, 15, 17, 20]) {
      if (i === 15) continue
      await page.goto(`${BASE}#/film/${i}`)
      await page.locator('.film > .actions .act').nth(1).click()
      await page.locator('.film > .actions .act[aria-pressed=true]').waitFor()
    }
    await page.goto(BASE + '#/avoir')
    await btn('Ma liste (6)').click()
    await page.locator('.grid a.tile').nth(5).waitFor()
    await shot('09-a-voir')
    await page.locator('.pick').click()
    await btn('Proposer un autre film').click()
    await shot('10-choisir')
  })
  await step('recommandations', async () => {
    await page.goto(BASE + '#/avoir')
    await btn('Pour moi').click()
    const first = page.locator('.grid.large a.tile').first()
    await first.waitFor()
    await page.waitForTimeout(400)
    await shot('08b-pour-moi')
    const label = await first.getAttribute('aria-label')
    assert.match(await first.innerText(), /Comme /)
    await first.click()
    await btn('Ne pas me le recommander').click()
    await btn('Retour').click()
    await page.locator('.grid.large').waitFor()
    assert.equal(await page.getByLabel(label, { exact: true }).count(), 0)
  })
  await step('ma liste : recherche, tri', async () => {
    await page.goto(BASE + '#/vus')
    await page.waitForTimeout(600)
    await shot('11-vus')
    await page.getByLabel('Trier').selectOption('rating')
    await page.getByText('8/10').waitFor()
    await page.getByLabel('Chercher dans ma liste').fill('reno')
    assert.ok((await page.locator('.grid .tile').count()) >= 5)
    await page.getByLabel('Chercher dans ma liste').fill('zzz')
    await btn('Effacer les filtres').click()
  })
  await step('plusieurs films écrits ou dictés', async () => {
    await page.goto(BASE + '#/vus')
    await btn('Écrire ou dicter plusieurs films').click()
    await page.getByLabel('Écrivez ou dictez').fill('j’ai vu interstellar playtime et le samouraï aussi dune, heat\nZorglub')
    await shot('15-liste')
    await btn('Trouver les films').click()
    await page.getByText('Est-ce bien ça ?').waitFor()
    await page.getByText('Zorglub').waitFor()
    await shot('16-liste-verifier')
    await btn('Ajouter 3 films').click()
    await page.getByText('3 films ajoutés').waitFor()
    assert.equal(await page.getByLabel('Playtime, 1967').count(), 1)
  })
  await step('film sans fiche, puis relié', async () => {
    await page.goto(BASE + '#/films')
    await page.getByLabel('Chercher un film').fill('Whiplash director cut')
    await btn('Film introuvable ? L’ajouter à la main').click()
    await btn('Retrouver sa fiche').waitFor()
    await page.goto(BASE + '#/vus')
    await page.getByLabel('Trier').selectOption('added')
    await page.locator('.grid .tile').first().click()
    await btn('Retrouver sa fiche').click()
    await page.getByLabel('Chercher un film').fill('whiplash')
    await btn('Choisir').click()
    await page.getByText('retrouvée').waitFor()
    await page.locator('.grid').waitFor()
    assert.equal(await page.getByLabel('Whiplash, 2014').count(), 1)
    assert.equal(await page.getByLabel('Whiplash director cut').count(), 0)
  })
  let backup
  await step('export, effacement, restauration', async () => {
    await page.goto(BASE + '#/reglages')
    await shot('12-reglages')
    const [d] = await Promise.all([page.waitForEvent('download'), btn('Exporter la sauvegarde complète').click()])
    backup = readFileSync(await d.path())
    const n = JSON.parse(backup).films.length
    const [c] = await Promise.all([page.waitForEvent('download'), btn('Exporter pour un tableur (CSV)').click()])
    const csv = readFileSync(await c.path())
    assert.ok(!backup.includes('bonne'), 'la clé ne fuit pas')
    for (const [name, buffer] of [['d.json', backup], ['d.csv', csv]]) {
      const other = await browser.newContext({ ...device, serviceWorkers: 'block' })
      await mock(other)
      const p = await other.newPage()
      await p.addInitScript(() => localStorage.setItem('tmdb', 'bonne'))
      await p.goto(BASE + '#/import')
      await p.locator('[data-test=import]').setInputFiles({ name, mimeType: 'text/plain', buffer })
      if (name === 'd.csv') await p.getByRole('button', { name: `Ajouter ${n} films` }).click()
      await p.getByText(name === 'd.csv' ? `${n} films ajoutés` : `${n} films restaurés`).waitFor()
      await other.close()
    }
  })
}
async function image() {
  const { ctx, page, shot, step } = await open(true)
  await step('reconnaissance d’un titre sur une image', async () => {
    const maker = await ctx.newPage()
    await maker.setViewportSize({ width: 900, height: 560 })
    await maker.setContent('<body style="margin:0;background:linear-gradient(120deg,#0b1a33,#12060d);color:#fff;font-family:Georgia,serif;height:560px"><div style="padding:150px 70px;transform:rotate(-1.5deg)"><div style="font-size:84px;font-weight:700">Le Grand Bleu</div><p style="font-size:24px;font-family:sans-serif">1988 · 2 h 17 · Recommandé à 94 %</p><p style="font-size:26px;font-family:sans-serif">Lecture &nbsp; Ma liste</p></div>')
    const png = await maker.screenshot()
    await maker.close()
    await page.goto(BASE + '#/photo')
    await shot('13-photo')
    const t = Date.now()
    await page.locator('[data-test=gallery]').setInputFiles({ name: 's.png', mimeType: 'image/png', buffer: png })
    await page.getByText('Est-ce bien ce film ?').waitFor({ timeout: 90000 })
    assert.match(await page.locator('.row strong').first().innerText(), /Le Grand Bleu/)
    console.log('  lecture en', Date.now() - t, 'ms')
    await shot('14-reconnu')
  })
}
async function small() {
  const { page, shot, step } = await open(true)
  await step('petit écran (320 px), textes longs', async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    for (const r of ['vus', 'avoir', 'films', 'film/7', 'ajouter', 'reglages', 'import', 'liste', 'cle', 'choisir']) { await page.goto(BASE + '#/' + r); await shot('petit-' + r.replace('/', '-')) }
  })

}
async function offline() {
  // Service worker : hors connexion et partage Android.
  const ctx2 = await browser.newContext(device)
  await mock(ctx2)
  const p2 = await ctx2.newPage()
  p2.on('pageerror', (e) => errors.push('sw: ' + e.message))
  await p2.addInitScript(() => localStorage.setItem('tmdb', 'bonne'))
  await p2.goto(BASE + '#/import')
  await p2.evaluate(() => navigator.serviceWorker.ready)
  await p2.waitForFunction(() => navigator.serviceWorker.controller)
  await p2.locator('[data-test=import]').setInputFiles({ name: 'd.json', mimeType: 'application/json', buffer: SEED })
  await p2.locator('.grid .tile').first().waitFor()
  await p2.waitForFunction(async () => (await (await caches.open('posters')).keys()).length >= 10)
  // Partage : Android envoie un formulaire POST vers ./share
  await p2.evaluate(() => {
    const f = Object.assign(document.createElement('form'), { method: 'POST', action: './share', enctype: 'multipart/form-data' })
    const i = Object.assign(document.createElement('input'), { type: 'file', name: 'file' })
    const d = new DataTransfer(); d.items.add(new File(['Title,Date\n"Whiplash","13/01/2020"\n"Playtime","14/01/2020"'], 'historique é.csv', { type: 'text/csv' })); i.files = d.files
    f.append(i); document.body.append(f); f.submit()
  })
  await p2.getByText('Vérifier l’import').waitFor({ timeout: 10000 })
  ok('fichier partagé depuis une autre application')
  await ctx2.setOffline(true)
  await ctx2.unroute('https://image.tmdb.org/**')
  await p2.goto(BASE + '#/vus'); await p2.reload()
  await p2.locator('.grid .tile').first().waitFor()
  await p2.waitForFunction(() => [...document.querySelectorAll('.grid img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0))
  await p2.locator('.grid .tile').first().click()
  await p2.getByText('Deux amis d’enfance').waitFor()
  ok('collection, affiches et fiches hors connexion')
}

try {
  const all = await Promise.allSettled([collection(), image(), small(), offline()])
  const failed = all.filter((r) => r.status === 'rejected')
  for (const f of failed) console.error(f.reason)
  assert.equal(failed.length, 0)
  assert.deepEqual(errors, [])
  console.log('Tout est bon.')
} finally {
  await browser.close()
  server.close()
}
