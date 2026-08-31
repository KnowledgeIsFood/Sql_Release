import { ReactNode, useEffect, useRef } from 'react'

export function ContextMenu({
  x,
  y,
  onClose,
  children
}: {
  x: number
  y: number
  onClose: () => void
  children: ReactNode
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const close = () => onCloseRef.current()
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      if (rootRef.current?.contains(event.target as Node)) return
      close()
    }
    const timer = window.setTimeout(() => {
      window.addEventListener('pointerdown', onPointerDown, true)
      window.addEventListener('scroll', close, true)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', close, true)
    }
  }, [])

  const left = Math.min(x, window.innerWidth - 180)
  const top = Math.min(y, window.innerHeight - 120)

  return (
    <div
      ref={rootRef}
      className="fixed z-[60] min-w-[148px] overflow-hidden rounded-xl border border-line bg-sheet py-1 shadow-card"
      style={{ left, top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  )
}

export function ContextItem({
  label,
  danger,
  onClick
}: {
  label: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`block w-full px-3 py-2 text-left text-[13px] hover:bg-accent-soft ${danger ? 'text-clay' : 'text-ink'}`}
      type="button"
      onClick={onClick}
    >
      {label}
    </button>
  )
}
