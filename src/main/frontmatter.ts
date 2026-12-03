/**
 * Minimal frontmatter: every value is a JSON literal, which is also valid YAML,
 * so the files stay readable in Obsidian and other Markdown tools.
 */

export function buildDocument(fields: Record<string, unknown>, body: string): string {
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
  return `---\n${lines.join('\n')}\n---\n\n${body.replace(/^\n+/, '')}`.replace(/\s+$/, '') + '\n'
}

export interface ParsedDocument {
  fields: Record<string, unknown>
  body: string
}

export function parseDocument(text: string): ParsedDocument {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!clean.startsWith('---\n')) return { fields: {}, body: clean }
  const end = clean.indexOf('\n---', 4)
  if (end === -1) return { fields: {}, body: clean }

  const fields: Record<string, unknown> = {}
  for (const line of clean.slice(4, end).split('\n')) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (!m) continue
    try {
      fields[m[1]] = JSON.parse(m[2])
    } catch {
      fields[m[1]] = m[2]
    }
  }
  let rest = clean.slice(end + 4)
  if (rest.startsWith('\n')) rest = rest.slice(1)
  return { fields, body: rest.replace(/^\n/, '') }
}
