import type { OcrLine } from './match.ts'

/** Réduit l'image, la passe en gris et garantit un texte sombre sur fond clair, ce que le moteur lit le mieux. */
async function prepare(file: Blob): Promise<HTMLCanvasElement[]> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  const img = ctx.getImageData(0, 0, c.width, c.height)
  const d = img.data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) {
    const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11
    d[i] = d[i + 1] = d[i + 2] = g
    sum += g
  }
  const dark = sum / (d.length / 4) < 128
  const make = (invert: boolean) => {
    const o = document.createElement('canvas')
    o.width = c.width
    o.height = c.height
    const copy = new ImageData(new Uint8ClampedArray(d), c.width, c.height)
    if (invert) for (let i = 0; i < copy.data.length; i += 4) for (let k = 0; k < 3; k++) copy.data[i + k] = 255 - copy.data[i + k]
    o.getContext('2d')!.putImageData(copy, 0, 0)
    return o
  }
  return [make(dark), make(!dark)]
}

export async function readText(file: Blob, onProgress: (p: number) => void): Promise<OcrLine[]> {
  const images = await prepare(file)
  const { createWorker, PSM } = await import('tesseract.js')
  const base = new URL('ocr/', document.baseURI).href
  let pass = 0
  const worker = await createWorker(['fra', 'eng'], 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false,
    logger: (m) => { if (m.status === 'recognizing text') onProgress((pass + m.progress) / 2) },
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const lines: OcrLine[] = []
    for (const image of images) {
      const { data } = await worker.recognize(image, {}, { blocks: true })
      for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines)
        lines.push({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0, confidence: l.confidence })
      pass++
      // Le second passage (couleurs inversées) ne sert que si le premier n'a rien lu de net.
      if (lines.some((l) => l.confidence > 75 && l.text.length > 3)) break
    }
    return lines
  } finally {
    await worker.terminate()
  }
}
