import { defineConfig, type Plugin } from 'vite'
import preact from '@preact/preset-vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Injecte dans sw.js la liste des fichiers à garder hors connexion (hors moteur OCR, mis en cache à l'usage). */
function precache(): Plugin {
  return {
    name: 'precache',
    apply: 'build',
    closeBundle() {
      const dist = join(process.cwd(), 'dist')
      const walk = (d: string): string[] =>
        readdirSync(d, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? (e.name === 'ocr' ? [] : walk(join(d, e.name))) : [join(d, e.name)],
        )
      const files = walk(dist).filter((f) => !f.endsWith('sw.js') && !f.endsWith('.map') && !/vietnamese/.test(f))
      const hash = createHash('sha256')
      files.forEach((f) => hash.update(readFileSync(f)))
      const sw = join(dist, 'sw.js')
      const src = readFileSync(sw, 'utf8')
      hash.update(src)
      writeFileSync(
        sw,
        src
          .replace('__VERSION__', hash.digest('hex').slice(0, 10))
          .replace("['__FILES__']", JSON.stringify(['./', ...files.map((f) => './' + relative(dist, f))])),
      )
    },
  }
}

export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })) }, plugins: [preact(), precache()], build: { target: 'es2022' } })
