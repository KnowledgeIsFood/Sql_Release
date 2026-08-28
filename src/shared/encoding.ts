export type ScriptEncoding = 'utf-8' | 'utf-8-bom' | 'gbk' | 'utf-16le' | 'utf-16be'

export const ENCODING_OPTIONS: Array<{ value: ScriptEncoding; label: string }> = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'utf-8-bom', label: 'UTF-8 BOM' },
  { value: 'gbk', label: 'GBK' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' }
]

export function encodingLabel(value?: string | null): string {
  return ENCODING_OPTIONS.find((item) => item.value === value)?.label || 'UTF-8'
}

export function normalizeEncoding(value?: string | null): ScriptEncoding {
  if (value === 'utf-8-bom' || value === 'gbk' || value === 'utf-16le' || value === 'utf-16be') return value
  return 'utf-8'
}
