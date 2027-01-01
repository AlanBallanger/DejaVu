// Copie le moteur de reconnaissance de texte dans public/ocr : aucun service tiers n'est appelé à l'exécution.
import { cpSync, mkdirSync, readdirSync } from 'node:fs'
const nm = new URL('../node_modules/', import.meta.url).pathname
const out = new URL('../public/ocr/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
cpSync(nm + 'tesseract.js/dist/worker.min.js', out + 'worker.min.js')
for (const f of readdirSync(nm + 'tesseract.js-core'))
  if (f.endsWith('lstm.wasm.js')) cpSync(nm + 'tesseract.js-core/' + f, out + f)
for (const l of ['fra', 'eng'])
  cpSync(`${nm}@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `${out}${l}.traineddata.gz`)
