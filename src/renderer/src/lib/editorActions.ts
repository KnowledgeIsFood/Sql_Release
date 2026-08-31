export interface FindFlags {
  matchCase: boolean
  wholeWord: boolean
}

export interface TextRange {
  start: number
  end: number
}

export function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false
  return /[A-Za-z0-9_\u4e00-\u9fff]/.test(ch)
}

export function isWholeWord(text: string, start: number, length: number): boolean {
  return !isWordChar(text[start - 1]) && !isWordChar(text[start + length])
}

export function findAll(text: string, query: string, flags: FindFlags): number[] {
  if (!query) return []
  const hay = flags.matchCase ? text : text.toLowerCase()
  const needle = flags.matchCase ? query : query.toLowerCase()
  const hits: number[] = []
  let from = 0
  while (from <= hay.length - needle.length) {
    const index = hay.indexOf(needle, from)
    if (index < 0) break
    if (!flags.wholeWord || isWholeWord(text, index, needle.length)) hits.push(index)
    from = index + 1
  }
  return hits
}

export function nextHit(hits: number[], from: number, reverse = false): number | undefined {
  if (!hits.length) return undefined
  if (reverse) {
    for (let i = hits.length - 1; i >= 0; i--) if (hits[i] < from) return hits[i]
    return hits[hits.length - 1]
  }
  for (const hit of hits) if (hit >= from) return hit
  return hits[0]
}

export function replaceOne(text: string, from: number, query: string, replacement: string, flags: FindFlags): { text: string; start: number; end: number } | null {
  const hits = findAll(text, query, flags)
  const start = nextHit(hits, from)
  if (start == null) return null
  const end = start + query.length
  return {
    text: text.slice(0, start) + replacement + text.slice(end),
    start,
    end: start + replacement.length
  }
}

export function replaceAll(text: string, query: string, replacement: string, flags: FindFlags): { text: string; count: number } {
  const hits = findAll(text, query, flags)
  if (!hits.length) return { text, count: 0 }
  let next = text
  for (let i = hits.length - 1; i >= 0; i--) {
    const start = hits[i]
    next = next.slice(0, start) + replacement + next.slice(start + query.length)
  }
  return { text: next, count: hits.length }
}

export function changeCase(text: string, start: number, end: number, upper: boolean): { text: string; start: number; end: number } {
  let from = Math.min(start, end)
  let to = Math.max(start, end)
  if (from === to) {
    while (from > 0 && isWordChar(text[from - 1])) from--
    while (to < text.length && isWordChar(text[to])) to++
  }
  if (from === to) return { text, start, end }
  const slice = text.slice(from, to)
  const changed = upper ? slice.toUpperCase() : slice.toLowerCase()
  return { text: text.slice(0, from) + changed + text.slice(to), start: from, end: to }
}

export function lineBounds(text: string, start: number, end: number): { from: number; to: number } {
  const from = text.lastIndexOf('\n', Math.min(start, end) - 1) + 1
  let to = text.indexOf('\n', Math.max(start, end))
  if (to < 0) to = text.length
  return { from, to }
}

export function toggleLineComments(text: string, start: number, end: number): { text: string; start: number; end: number } {
  const { from, to } = lineBounds(text, start, end)
  const block = text.slice(from, to)
  const lines = block.split('\n')
  const meaningful = lines.filter((line) => line.trim().length > 0)
  const commented = meaningful.length > 0 && meaningful.every((line) => /^\s*--/.test(line))
  const nextLines = lines.map((line) => {
    if (!line.trim()) return line
    if (commented) return line.replace(/^(\s*)-- ?/, '$1')
    const indent = line.match(/^\s*/)?.[0] ?? ''
    return `${indent}-- ${line.slice(indent.length)}`
  })
  const nextBlock = nextLines.join('\n')
  return { text: text.slice(0, from) + nextBlock + text.slice(to), start: from, end: from + nextBlock.length }
}

export function addBlockComment(text: string, start: number, end: number): { text: string; start: number; end: number } {
  let from = Math.min(start, end)
  let to = Math.max(start, end)
  if (from === to) {
    const bounds = lineBounds(text, from, to)
    from = bounds.from
    to = bounds.to
  }
  const inner = text.slice(from, to)
  if (/^\/\*[\s\S]*\*\/$/.test(inner.trim())) return { text, start, end }
  const next = `/* ${inner} */`
  return { text: text.slice(0, from) + next + text.slice(to), start: from, end: from + next.length }
}

export function removeBlockComment(text: string, start: number, end: number): { text: string; start: number; end: number } {
  const { from, to } = lineBounds(text, start, end)
  const lookFrom = Math.max(0, from - 3)
  const lookTo = Math.min(text.length, to + 3)
  const around = text.slice(lookFrom, lookTo)
  const match = around.match(/\/\*([\s\S]*?)\*\//)
  if (!match || match.index == null) {
    return toggleLineComments(text, start, end)
  }
  const abs = lookFrom + match.index
  const inner = match[1].replace(/^\s/, '').replace(/\s$/, '')
  const next = text.slice(0, abs) + inner + text.slice(abs + match[0].length)
  return { text: next, start: abs, end: abs + inner.length }
}

export function highlightQuery(text: string, start: number, end: number): { query: string; wholeWord: boolean } | null {
  const from = Math.min(start, end)
  const to = Math.max(start, end)
  if (from === to) return null
  const query = text.slice(from, to)
  if (!query.trim() || query.includes('\n') || query.length > 80) return null
  const wholeWord = [...query].every((ch) => isWordChar(ch)) && isWholeWord(text, from, query.length)
  return { query, wholeWord }
}

export function lineColumn(text: string, index: number): { line: number; column: number } {
  const pre = text.slice(0, index)
  const lines = pre.split('\n')
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 }
}

export function previewLine(text: string, index: number): string {
  const from = text.lastIndexOf('\n', index - 1) + 1
  let to = text.indexOf('\n', index)
  if (to < 0) to = text.length
  return text.slice(from, to).trim().slice(0, 120)
}
