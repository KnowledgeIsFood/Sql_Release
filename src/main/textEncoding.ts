import { TextDecoder } from 'util'
import type { ScriptEncoding } from '@shared/encoding'
import { normalizeEncoding } from '@shared/encoding'

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf])
const UTF16LE_BOM = Buffer.from([0xff, 0xfe])
const UTF16BE_BOM = Buffer.from([0xfe, 0xff])

let gbkTable: Map<string, number> | null = null

export function detectEncoding(buf: Buffer): ScriptEncoding {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return 'utf-8-bom'
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return 'utf-16le'
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return 'utf-16be'
  return 'utf-8'
}

export function decodeBuffer(buf: Buffer, encoding?: string | null): string {
  const kind = normalizeEncoding(encoding)
  if (kind === 'utf-8-bom') return buf.subarray(buf[0] === 0xef ? 3 : 0).toString('utf8')
  if (kind === 'utf-16le') {
    const start = buf[0] === 0xff && buf[1] === 0xfe ? 2 : 0
    return buf.subarray(start).toString('utf16le')
  }
  if (kind === 'utf-16be') {
    const start = buf[0] === 0xfe && buf[1] === 0xff ? 2 : 0
    const swapped = Buffer.alloc(buf.length - start)
    for (let i = start; i + 1 < buf.length; i += 2) {
      swapped[i - start] = buf[i + 1]
      swapped[i - start + 1] = buf[i]
    }
    return swapped.toString('utf16le')
  }
  if (kind === 'gbk') {
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return buf.toString('utf8')
    }
  }
  return buf.toString('utf8')
}

export function encodeText(text: string, encoding?: string | null): Buffer {
  const kind = normalizeEncoding(encoding)
  if (kind === 'utf-8-bom') return Buffer.concat([UTF8_BOM, Buffer.from(text, 'utf8')])
  if (kind === 'utf-16le') return Buffer.concat([UTF16LE_BOM, Buffer.from(text, 'utf16le')])
  if (kind === 'utf-16be') {
    const le = Buffer.from(text, 'utf16le')
    const be = Buffer.alloc(le.length)
    for (let i = 0; i < le.length; i += 2) {
      be[i] = le[i + 1]
      be[i + 1] = le[i]
    }
    return Buffer.concat([UTF16BE_BOM, be])
  }
  if (kind === 'gbk') return encodeGbk(text)
  return Buffer.from(text, 'utf8')
}

function encodeGbk(text: string): Buffer {
  const table = gbkTable ?? (gbkTable = buildGbkTable())
  const bytes: number[] = []
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code < 0x80) {
      bytes.push(code)
      continue
    }
    const packed = table.get(ch)
    if (packed == null) {
      bytes.push(0x3f)
      continue
    }
    bytes.push((packed >> 8) & 0xff, packed & 0xff)
  }
  return Buffer.from(bytes)
}

function buildGbkTable(): Map<string, number> {
  const table = new Map<string, number>()
  try {
    const decoder = new TextDecoder('gbk')
    const buf = new Uint8Array(2)
    for (let lead = 0x81; lead <= 0xfe; lead++) {
      for (let trail = 0x40; trail <= 0xfe; trail++) {
        if (trail === 0x7f) continue
        buf[0] = lead
        buf[1] = trail
        const ch = decoder.decode(buf)
        if (ch && ch !== '\uFFFD') table.set(ch, (lead << 8) | trail)
      }
    }
  } catch {
    return table
  }
  return table
}
