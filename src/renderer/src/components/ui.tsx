import { ReactNode, useEffect, useState } from 'react'

export function Modal({
  open,
  title,
  subtitle,
  children,
  onClose,
  wide,
  xl
}: {
  open: boolean
  title: string
  subtitle?: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  xl?: boolean
}) {
  const [shown, setShown] = useState(open)
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    if (open) {
      setShown(true)
      let inner = 0
      const outer = window.requestAnimationFrame(() => {
        inner = window.requestAnimationFrame(() => setEntered(true))
      })
      return () => {
        window.cancelAnimationFrame(outer)
        window.cancelAnimationFrame(inner)
      }
    }
    setEntered(false)
    const timer = window.setTimeout(() => setShown(false), 480)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!shown) return null
  return (
    <div className={`modal-root ${entered ? 'is-open' : ''} ${shown && !open ? 'is-closing' : ''}`}>
      <button className="modal-mask" onClick={onClose} aria-label="关闭" />
      <div
        className={`modal-panel relative max-h-[88vh] overflow-auto rounded-2xl bg-sheet p-6 shadow-card ${
          xl ? 'w-[min(920px,calc(100vw-48px))]' : wide ? 'w-[780px]' : 'w-[440px]'
        }`}
      >
        <div className="mb-5">
          <h2 className="font-serif text-[22px] leading-none">{title}</h2>
          {subtitle ? <p className="mt-2 text-[13px] leading-5 text-mute">{subtitle}</p> : null}
        </div>
        {children}
      </div>
    </div>
  )
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-[13px] text-paper shadow-card">
      {message}
    </div>
  )
}

export function Empty({
  title,
  hint,
  action
}: {
  title: string
  hint: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col items-center justify-center px-8 text-center">
      <div className="mb-4 h-px w-12 bg-line" />
      <h3 className="font-serif text-[20px]">{title}</h3>
      <p className="mt-2 max-w-sm text-[13px] leading-6 text-mute">{hint}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  disabled
}: {
  value: T
  onChange: (value: T) => void
  options: Array<{ value: T; label: string }>
  disabled?: boolean
}) {
  return (
    <div className={`inline-flex rounded-lg bg-black/[0.04] p-0.5 ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
      {options.map((opt) => (
        <button
          key={opt.value}
          className={`rounded-md px-2.5 py-1 text-[12px] ${
            value === opt.value ? 'bg-white text-ink shadow-sm' : 'text-mute hover:text-ink'
          }`}
          onClick={() => onChange(opt.value)}
          type="button"
          disabled={disabled}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function LockIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      className={`shrink-0 text-mute ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

export function ChevronIcon({ dir }: { dir: 'left' | 'right' | 'down' | 'up' }) {
  const path =
    dir === 'left'
      ? 'M10 3.5 5.5 8 10 12.5'
      : dir === 'right'
        ? 'M6 3.5 10.5 8 6 12.5'
        : dir === 'up'
          ? 'M3.5 10 8 5.5 12.5 10'
          : 'M3.5 6 8 10.5 12.5 6'
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d={path} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function HistoryIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="5.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 5.25V8.1L10 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function GearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}
