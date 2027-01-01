/** Lecture CSV tolérante : guillemets, virgule ou point-virgule, BOM. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '')
  const head = text.slice(0, (text.search(/\r?\n/) + 1 || text.length + 1) - 1).replace(/"[^"]*"/g, '')
  const sep = head.split(';').length > head.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export const toCsv = (rows: (string | number | null)[][]) =>
  rows.map((r) => r.map((c) => {
    const s = c == null ? '' : String(c)
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }).join(',')).join('\r\n')
