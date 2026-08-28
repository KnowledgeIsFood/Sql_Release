import { sqlClass, type SqlToken } from './sqlHighlight'

export const LINE_HEIGHT_RATIO = 1.55
export const EDITOR_PAD = 16
export const VIEW_PAD_LINES = 40

export interface OverlaySpan {
  text: string
  className: string
}

export function lineHeightPx(fontSize: number): number {
  return Math.round(fontSize * LINE_HEIGHT_RATIO)
}

export function measureNativeLineHeight(
  area: HTMLTextAreaElement,
  lineCount: number,
  fallback: number
): number {
  if (area.clientHeight < 40) return fallback
  const cs = getComputedStyle(area)
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
  if (!Number.isFinite(padY)) return fallback
  if (lineCount > 0 && area.scrollHeight > area.clientHeight + 1) {
    const avg = (area.scrollHeight - padY) / lineCount
    if (Number.isFinite(avg) && avg >= 8 && avg <= 80 && Math.abs(avg - fallback) <= 8) return avg
  }
  return fallback
}

export function lineStarts(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1)
  }
  return starts
}

export function lineColumnAt(starts: number[], index: number): { line: number; column: number } {
  if (!starts.length) return { line: 1, column: 1 }
  const i = Math.max(0, Math.min(index, starts[starts.length - 1] + 1_000_000_000))
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= i) lo = mid
    else hi = mid - 1
  }
  return { line: lo + 1, column: i - starts[lo] + 1 }
}

export function visibleLines(
  scrollTop: number,
  clientHeight: number,
  lineHeight: number,
  lineCount: number,
  extra = VIEW_PAD_LINES
): { startLine: number; endLine: number } {
  if (lineCount <= 0) return { startLine: 0, endLine: 0 }
  const startLine = Math.max(0, Math.floor((scrollTop - EDITOR_PAD) / lineHeight) - extra)
  const endLine = Math.min(lineCount, Math.ceil((scrollTop + clientHeight - EDITOR_PAD) / lineHeight) + extra)
  return { startLine, endLine }
}

export function tokenOffsets(tokens: SqlToken[]): number[] {
  const offs = new Array<number>(tokens.length)
  let pos = 0
  for (let i = 0; i < tokens.length; i++) {
    offs[i] = pos
    pos += tokens[i].value.length
  }
  return offs
}

export function overlayLines(
  tokens: SqlToken[],
  offsets: number[],
  starts: number[],
  startLine: number,
  endLine: number,
  valueLen: number,
  findHits: number[],
  findLen: number,
  smartHits: number[],
  smartLen: number,
  selStart = 0,
  selEnd = 0
): OverlaySpan[][] {
  const last = Math.max(startLine, Math.min(endLine, starts.length))
  const fromSel = Math.min(selStart, selEnd)
  const toSel = Math.max(selStart, selEnd)
  const lines: OverlaySpan[][] = []
  for (let line = startLine; line < last; line++) {
    const from = starts[line] ?? 0
    const next = starts[line + 1]
    const lineEnd = next === undefined ? valueLen : next
    const contentEnd = next === undefined ? valueLen : next - 1
    const spans = overlaySpans(
      tokens,
      offsets,
      from,
      Math.max(from, contentEnd),
      findHits,
      findLen,
      smartHits,
      smartLen,
      fromSel,
      toSel
    )
    if (fromSel < toSel && fromSel < lineEnd && toSel > from) {
      if (!spans.length) spans.push({ text: '\u00a0', className: 'sql-sel sql-eol' })
      else if (next !== undefined && toSel > contentEnd && fromSel <= contentEnd) {
        spans.push({ text: '\u00a0', className: 'sql-sel sql-eol' })
      }
    }
    lines.push(spans)
  }
  return lines
}

export function overlaySpans(
  tokens: SqlToken[],
  offsets: number[],
  charStart: number,
  charEnd: number,
  findHits: number[],
  findLen: number,
  smartHits: number[],
  smartLen: number,
  selStart = 0,
  selEnd = 0
): OverlaySpan[] {
  const findDecos = hitsInRange(findHits, findLen, charStart, charEnd)
  const smartDecos = hitsInRange(smartHits, smartLen, charStart, charEnd)
  const spans: OverlaySpan[] = []
  let i = 0
  let hi = tokens.length
  while (i < hi) {
    const mid = (i + hi) >> 1
    const end = (offsets[mid] ?? 0) + (tokens[mid]?.value.length ?? 0)
    if (end <= charStart) i = mid + 1
    else hi = mid
  }
  for (; i < tokens.length; i++) {
    const tokenStart = offsets[i] ?? 0
    if (tokenStart >= charEnd) break
    const token = tokens[i]
    const tokenEnd = tokenStart + token.value.length
    const from = Math.max(charStart, tokenStart)
    const to = Math.min(charEnd, tokenEnd)
    if (from >= to) continue
    pushSplit(
      spans,
      token.value.slice(from - tokenStart, to - tokenStart),
      from,
      sqlClass(token.type),
      findDecos,
      findLen,
      smartDecos,
      smartLen,
      selStart,
      selEnd
    )
  }
  return spans
}

function hitsInRange(hits: number[], len: number, from: number, to: number): number[] {
  if (!hits.length || len <= 0 || from >= to) return []
  let lo = 0
  let hi = hits.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (hits[mid] + len <= from) lo = mid + 1
    else hi = mid
  }
  const out: number[] = []
  for (let i = lo; i < hits.length; i++) {
    if (hits[i] >= to) break
    out.push(hits[i])
  }
  return out
}

function decoAt(
  pos: number,
  findHits: number[],
  findLen: number,
  smartHits: number[],
  smartLen: number,
  selStart: number,
  selEnd: number
): string {
  if (selStart < selEnd && pos >= selStart && pos < selEnd) return 'sql-sel'
  if (covers(findHits, findLen, pos)) return 'sql-find'
  if (covers(smartHits, smartLen, pos)) return 'sql-hit'
  return ''
}

function covers(hits: number[], len: number, pos: number): boolean {
  if (!hits.length || len <= 0) return false
  let lo = 0
  let hi = hits.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (hits[mid] <= pos) lo = mid + 1
    else hi = mid
  }
  const i = lo - 1
  return i >= 0 && pos < hits[i] + len
}

function pushSplit(
  spans: OverlaySpan[],
  text: string,
  abs: number,
  base: string,
  findHits: number[],
  findLen: number,
  smartHits: number[],
  smartLen: number,
  selStart: number,
  selEnd: number
) {
  if (!text) return
  let i = 0
  while (i < text.length) {
    const kind = decoAt(abs + i, findHits, findLen, smartHits, smartLen, selStart, selEnd)
    let j = i + 1
    while (j < text.length && decoAt(abs + j, findHits, findLen, smartHits, smartLen, selStart, selEnd) === kind) {
      j++
    }
    spans.push({ text: text.slice(i, j), className: kind ? `${base} ${kind}` : base })
    i = j
  }
}
