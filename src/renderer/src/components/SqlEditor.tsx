import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { sqlClass, tokenizeSql, type SqlToken } from '../lib/sqlHighlight'

const FONT_MIN = 12
const FONT_MAX = 22
const FONT_DEFAULT = 14
const STORAGE_KEY = 'sql-release-editor-font-size'

function readFontSize(): number {
  const raw = Number(localStorage.getItem(STORAGE_KEY))
  if (!Number.isFinite(raw)) return FONT_DEFAULT
  return Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(raw)))
}

export function SqlEditor({
  value,
  onChange,
  disabled,
  readOnly,
  placeholder
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  readOnly?: boolean
  placeholder?: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const caretRef = useRef<HTMLDivElement>(null)
  const probeRef = useRef<HTMLSpanElement>(null)
  const tokens = tokenizeSql(value)
  const lineCount = value ? value.split('\n').length : 1
  const [sel, setSel] = useState({ start: 0, end: 0 })
  const [focused, setFocused] = useState(false)
  const [fontSize, setFontSize] = useState(readFontSize)

  const prefix = (() => {
    const area = areaRef.current
    const index = area?.selectionDirection === 'backward' ? (area.selectionStart ?? sel.start) : (area?.selectionEnd ?? sel.end)
    const current = value.slice(0, index).split('\n')
    return current[current.length - 1] ?? ''
  })()

  function syncScroll() {
    const area = areaRef.current
    if (!area) return
    if (preRef.current) {
      preRef.current.scrollTop = area.scrollTop
      preRef.current.scrollLeft = area.scrollLeft
    }
    if (gutterRef.current) gutterRef.current.scrollTop = area.scrollTop
  }

  function captureSel() {
    const area = areaRef.current
    if (!area) return
    setSel({ start: area.selectionStart, end: area.selectionEnd })
  }

  function setSize(next: number) {
    const size = Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(next)))
    setFontSize(size)
    localStorage.setItem(STORAGE_KEY, String(size))
  }

  useLayoutEffect(() => {
    syncScroll()
    const area = areaRef.current
    const caret = caretRef.current
    const pre = preRef.current
    const probe = probeRef.current
    if (!area || !caret || !pre || !probe) return
    const index = area.selectionDirection === 'backward' ? area.selectionStart : area.selectionEnd
    const current = value.slice(0, index).split('\n')
    const row = current.length - 1
    const lineHeight = fontSize * 1.55
    const padTop = 16
    const padLeft = 20
    caret.style.top = `${padTop + row * lineHeight - pre.scrollTop}px`
    caret.style.left = `${padLeft + probe.offsetWidth - pre.scrollLeft}px`
    caret.style.height = `${lineHeight}px`
  }, [value, sel, focused, fontSize, prefix])

  useEffect(() => {
    const onChangeSel = () => {
      if (document.activeElement === areaRef.current) captureSel()
    }
    document.addEventListener('selectionchange', onChangeSel)
    return () => document.removeEventListener('selectionchange', onChangeSel)
  }, [])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      setSize(fontSize + (event.deltaY < 0 ? 1 : -1))
    }
    wrap.addEventListener('wheel', onWheel, { passive: false })
    return () => wrap.removeEventListener('wheel', onWheel)
  }, [fontSize])

  return (
    <div
      ref={wrapRef}
      className={`sql-wrap ${disabled ? 'opacity-60' : ''}`}
      style={{ ['--sql-font' as string]: `${fontSize}px` }}
    >
      <div className="sql-gutter" ref={gutterRef} aria-hidden>
        {Array.from({ length: lineCount }, (_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <div className="sql-pane">
        <pre className="sql-pre" ref={preRef} aria-hidden>
          {value
            ? renderHighlighted(tokens, Math.min(sel.start, sel.end), Math.max(sel.start, sel.end))
            : <span className="sql-placeholder">{placeholder}</span>}
          {value.endsWith('\n') ? '\n' : null}
        </pre>
        <span className="sql-probe" ref={probeRef} aria-hidden>
          {prefix}
        </span>
        <div ref={caretRef} className={`sql-caret ${focused && !disabled && !readOnly ? 'is-on' : ''}`} />
        <textarea
          ref={areaRef}
          className="sql-area"
          spellCheck={false}
          wrap="off"
          disabled={disabled}
          readOnly={readOnly}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          onSelect={captureSel}
          onKeyUp={captureSel}
          onMouseUp={captureSel}
          onMouseDown={captureSel}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
              e.preventDefault()
              setSize(fontSize + 1)
              return
            }
            if ((e.ctrlKey || e.metaKey) && e.key === '-') {
              e.preventDefault()
              setSize(fontSize - 1)
              return
            }
            if ((e.ctrlKey || e.metaKey) && e.key === '0') {
              e.preventDefault()
              setSize(FONT_DEFAULT)
              return
            }
            if (e.key !== 'Tab' || disabled || readOnly) return
            e.preventDefault()
            const target = e.currentTarget
            const start = target.selectionStart
            const end = target.selectionEnd
            const next = `${value.slice(0, start)}    ${value.slice(end)}`
            onChange(next)
            requestAnimationFrame(() => {
              target.selectionStart = target.selectionEnd = start + 4
              captureSel()
            })
          }}
        />
      </div>
    </div>
  )
}

function renderHighlighted(tokens: SqlToken[], start: number, end: number) {
  const from = Math.min(start, end)
  const to = Math.max(start, end)
  const nodes: ReactNode[] = []
  let pos = 0
  let key = 0

  for (const token of tokens) {
    const tokenStart = pos
    const tokenEnd = pos + token.value.length
    pos = tokenEnd
    const cls = sqlClass(token.type)

    if (from === to || tokenEnd <= from || tokenStart >= to) {
      nodes.push(
        <span key={key++} className={cls}>
          {token.value}
        </span>
      )
      continue
    }

    const left = Math.max(0, from - tokenStart)
    const right = Math.min(token.value.length, to - tokenStart)
    if (left > 0) {
      nodes.push(
        <span key={key++} className={cls}>
          {token.value.slice(0, left)}
        </span>
      )
    }
    nodes.push(
      <span key={key++} className={`${cls} sql-sel`}>
        {token.value.slice(left, right)}
      </span>
    )
    if (right < token.value.length) {
      nodes.push(
        <span key={key++} className={cls}>
          {token.value.slice(right)}
        </span>
      )
    }
  }

  return nodes
}
