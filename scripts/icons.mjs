// Génère les icônes PNG (nécessite Playwright). À relancer seulement si le dessin change.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const art = (pad, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${r}" fill="#17101a"/>
<g transform="translate(256 256) scale(${pad}) translate(-256 -256)" fill="none" stroke-width="16">
<rect x="192" y="140" width="190" height="276" rx="24" stroke="#ff9a76" opacity=".45"/><rect x="161" y="118" width="190" height="276" rx="24" stroke="#ff9a76" fill="#17101a"/>
<rect x="122" y="88" width="206" height="292" rx="26" fill="#f8e9da"/><path d="M190 178l84 56-84 56z" fill="#24131f" stroke="#24131f" stroke-linejoin="round"/></g></svg>`
const b = await chromium.launch()
for (const [n, s, p, r] of [['icon-192', 192, 1, 110], ['icon-512', 512, 1, 110], ['icon-maskable', 512, 0.8, 0]]) {
  const g = await b.newPage({ viewport: { width: s, height: s } })
  await g.setContent(`<style>body{margin:0}svg{display:block;width:${s}px}</style>` + art(p, r))
  await g.screenshot({ path: `public/${n}.png`, omitBackground: true })
}
await b.close()
