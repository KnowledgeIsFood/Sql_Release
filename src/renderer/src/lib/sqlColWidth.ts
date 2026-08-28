import { useEffect, useState, type PointerEvent } from 'react'

const KEY = 'sql-release-sql-col-width'
const MIN = 160
const MAX = 640
const DEFAULT = 280

function clamp(value: number) {
  return Math.min(MAX, Math.max(MIN, value))
}

function readWidth() {
  const saved = Number(localStorage.getItem(KEY))
  return Number.isFinite(saved) ? clamp(saved) : DEFAULT
}

export function useSqlColWidth(active = true) {
  const [width, setWidth] = useState(readWidth)

  useEffect(() => {
    if (!active) return
    setWidth(readWidth())
  }, [active])

  function startResize(event: PointerEvent<HTMLElement>) {
    event.preventDefault()
    event.stopPropagation()
    const origin = event.clientX
    const start = width
    const previousCursor = document.body.style.cursor
    const previousSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const onMove = (e: globalThis.PointerEvent) => {
      const next = clamp(start + e.clientX - origin)
      setWidth(next)
      localStorage.setItem(KEY, String(next))
    }
    const onUp = () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousSelect
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return { width, startResize }
}
