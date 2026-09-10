const ON_KEY = 'sql-release-glass'
const CLEAR_KEY = 'sql-release-glass-clear-v2'

export const GLASS_CLEAR_MIN = 0
export const GLASS_CLEAR_MAX = 80
export const GLASS_CLEAR_DEFAULT = 35

export function readGlassOn(): boolean {
  return localStorage.getItem(ON_KEY) !== '0'
}

export function writeGlassOn(on: boolean): void {
  localStorage.setItem(ON_KEY, on ? '1' : '0')
}

export function readGlassClear(): number {
  const n = Number(localStorage.getItem(CLEAR_KEY))
  if (!Number.isFinite(n)) return GLASS_CLEAR_DEFAULT
  return Math.min(GLASS_CLEAR_MAX, Math.max(GLASS_CLEAR_MIN, Math.round(n)))
}

export function writeGlassClear(value: number): void {
  localStorage.setItem(CLEAR_KEY, String(readGlassClearFrom(value)))
}

export function readGlassClearFrom(value: number): number {
  if (!Number.isFinite(value)) return GLASS_CLEAR_DEFAULT
  return Math.min(GLASS_CLEAR_MAX, Math.max(GLASS_CLEAR_MIN, Math.round(value)))
}

export function glassFillFromClear(clear: number): string {
  return String((100 - readGlassClearFrom(clear)) / 100)
}

export function glassSheetFromClear(clear: number): string {
  return String(Math.min(0.82, Number(glassFillFromClear(clear)) + 0.06))
}

export function applyGlassDocument(on: boolean, clear: number): void {
  const fill = glassFillFromClear(clear)
  const root = document.documentElement
  root.classList.toggle('is-glass', on)
  document.body.classList.toggle('is-glass', on)
  root.style.setProperty('--glass-fill', fill)
  root.style.setProperty('--glass-sheet', glassSheetFromClear(clear))
  try {
    if (typeof window.api?.setWindowChrome === 'function') {
      void window.api.setWindowChrome({ on, fill: Number(fill) })
    }
  } catch {
    /* preload 尚未就绪 */
  }
}
