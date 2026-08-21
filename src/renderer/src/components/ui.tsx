import { ReactNode } from 'react'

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
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button className="absolute inset-0 bg-[#1c1b18]/35" onClick={onClose} aria-label="关闭" />
      <div
        className={`relative max-h-[88vh] overflow-auto rounded-2xl bg-sheet p-6 shadow-card ${
          xl ? 'w-[980px]' : wide ? 'w-[780px]' : 'w-[440px]'
        }`}
      >
        <div className="mb-5">
          <h2 className="font-serif text-[22px] leading-none">{title}</h2>
          {subtitle ? <p className="mt-2 text-[13px] text-mute">{subtitle}</p> : null}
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
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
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
