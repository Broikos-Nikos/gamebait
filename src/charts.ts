// The charts, as SVG text, shared by the page and by tools/charts.ts, which writes them out as files.
// One measure per chart, one axis, the rows named in text, dots in one validated hue on the warm black
// surface (blue, checked with the dataviz validator against #080604), the mean as a white tick.

export const INK = { surface: '#080604', line: '#2a2320', text: '#ffffff', dim: '#9a8f88', faint: '#8a7f76', dot: '#338ced', game: '#00a888', short: '#9887ef', alert: '#dc3c3d' }

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const fmt = (x: number): string => (Math.abs(x) >= 100 ? String(Math.round(x)) : String(Math.round(x * 100) / 100))

export interface StripRow { label: string; values: number[]; note?: string }

// Every run as a dot on its arm's row, ties stacked, the row's mean as a tick.
export function strip(o: { title: string; unit: string; rows: StripRow[]; max: number; step: number; width?: number }): string {
  const W = o.width ?? 760, left = 150, right = 110, top = 46, rowH = 56, H = top + o.rows.length * rowH + 44
  const x = (v: number): number => left + (W - left - right) * (v / o.max)
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.title)}" font-family="ui-sans-serif, system-ui, Segoe UI, Arial, sans-serif">`,
    `<rect width="${W}" height="${H}" fill="${INK.surface}"/>`,
    `<text x="20" y="28" fill="${INK.text}" font-size="16" font-weight="600">${esc(o.title)}</text>`,
  ]
  for (let v = 0; v <= o.max + 1e-9; v += o.step) {
    parts.push(`<line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${H - 40}" stroke="${INK.line}" stroke-width="1"/>`,
      `<text x="${x(v)}" y="${H - 22}" fill="${INK.faint}" font-size="12" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">${fmt(v)}</text>`)
  }
  parts.push(`<text x="${W - right}" y="${H - 6}" fill="${INK.faint}" font-size="12" text-anchor="end">${esc(o.unit)}</text>`)
  o.rows.forEach((row, i) => {
    const cy = top + i * rowH + rowH / 2
    parts.push(`<text x="${left - 14}" y="${cy + 5}" fill="${INK.text}" font-size="14" text-anchor="end">${esc(row.label)}</text>`)
    const seen = new Map<number, number>()
    for (const v of row.values) {
      const k = Math.round(v * 100) / 100
      const n = seen.get(k) ?? 0
      seen.set(k, n + 1)
      const dy = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 9
      parts.push(`<circle cx="${x(Math.min(v, o.max))}" cy="${cy + dy}" r="5" fill="${INK.dot}" stroke="${INK.surface}" stroke-width="2"><title>${esc(row.label)}: ${fmt(v)} ${esc(o.unit)}</title></circle>`)
    }
    if (row.values.length) {
      const m = row.values.reduce((a, b) => a + b, 0) / row.values.length
      parts.push(`<line x1="${x(m)}" x2="${x(m)}" y1="${cy - 20}" y2="${cy + 20}" stroke="${INK.text}" stroke-width="2"><title>mean ${fmt(m)}</title></line>`,
        `<text x="${W - right + 12}" y="${cy + 5}" fill="${INK.dim}" font-size="12" font-family="ui-monospace, Consolas, monospace">${row.note ?? 'mean ' + fmt(m)}</text>`)
    }
  })
  parts.push('</svg>')
  return parts.join('')
}

export interface BarRow { label: string; value: number; min?: number; max?: number; note?: string }

// One horizontal bar per row from zero, its spread as a thin whisker, the value written at the end.
export function bars(o: { title: string; unit: string; rows: BarRow[]; max: number; step: number; width?: number }): string {
  const W = o.width ?? 760, left = 150, right = 110, top = 46, rowH = 44, H = top + o.rows.length * rowH + 44
  const x = (v: number): number => left + (W - left - right) * (v / o.max)
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.title)}" font-family="ui-sans-serif, system-ui, Segoe UI, Arial, sans-serif">`,
    `<rect width="${W}" height="${H}" fill="${INK.surface}"/>`,
    `<text x="20" y="28" fill="${INK.text}" font-size="16" font-weight="600">${esc(o.title)}</text>`,
  ]
  for (let v = 0; v <= o.max + 1e-9; v += o.step)
    parts.push(`<line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${H - 40}" stroke="${INK.line}" stroke-width="1"/>`,
      `<text x="${x(v)}" y="${H - 22}" fill="${INK.faint}" font-size="12" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">${fmt(v)}</text>`)
  parts.push(`<text x="${W - right}" y="${H - 6}" fill="${INK.faint}" font-size="12" text-anchor="end">${esc(o.unit)}</text>`)
  o.rows.forEach((row, i) => {
    const cy = top + i * rowH + rowH / 2
    parts.push(`<text x="${left - 14}" y="${cy + 5}" fill="${INK.text}" font-size="14" text-anchor="end">${esc(row.label)}</text>`,
      `<rect x="${left}" y="${cy - 9}" width="${Math.max(2, x(Math.min(row.value, o.max)) - left)}" height="18" rx="2" fill="${INK.dot}"><title>${esc(row.label)}: ${fmt(row.value)} ${esc(o.unit)}</title></rect>`)
    if (row.min !== undefined && row.max !== undefined)
      parts.push(`<line x1="${x(row.min)}" x2="${x(Math.min(row.max, o.max))}" y1="${cy}" y2="${cy}" stroke="${INK.text}" stroke-width="2"><title>from ${fmt(row.min)} to ${fmt(row.max)}</title></line>`)
    parts.push(`<text x="${x(Math.min(Math.max(row.value, row.max ?? 0), o.max)) + 10}" y="${cy + 5}" fill="${INK.dim}" font-size="12" font-family="ui-monospace, Consolas, monospace">${row.note ?? fmt(row.value)}</text>`)
  })
  parts.push('</svg>')
  return parts.join('')
}
