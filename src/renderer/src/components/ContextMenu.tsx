import { ReactNode, useEffect } from 'react'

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
  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.addEventListener('click', onClose)
      window.addEventListener('scroll', onClose, true)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('click', onClose)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  const left = Math.min(x, window.innerWidth - 180)
  const top = Math.min(y, window.innerHeight - 120)

  return (
    <div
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
