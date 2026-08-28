import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { ScriptEncoding, ScriptSearchHit } from '@shared/types'
import { ENCODING_OPTIONS, encodingLabel, normalizeEncoding } from '@shared/encoding'
import {
  addBlockComment,
  changeCase,
  findAll,
  highlightQuery,
  nextHit,
  removeBlockComment,
  replaceAll,
  replaceOne,
  toggleLineComments,
  type FindFlags
} from '../lib/editorActions'
import { tokenizeSql } from '../lib/sqlHighlight'
import {
  EDITOR_PAD,
  lineColumnAt,
  lineHeightPx,
  lineStarts,
  measureNativeLineHeight,
  overlayLines,
  tokenOffsets,
  visibleLines
} from '../lib/sqlView'
import { ContextItem, ContextMenu } from './ContextMenu'

const FONT_MIN = 12
const FONT_MAX = 22
const FONT_DEFAULT = 14
const STORAGE_KEY = 'sql-release-editor-font-size'
const EMPTY_HITS: number[] = []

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
  placeholder,
  encoding = 'utf-8',
  onEncoding,
  systemId,
  currentId,
  onOpenHit,
  reveal,
  onRevealed
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  readOnly?: boolean
  placeholder?: string
  encoding?: ScriptEncoding | string | null
  onEncoding?: (encoding: ScriptEncoding, mode: 'convert' | 'reopen') => void
  systemId?: string | null
  currentId?: string | null
  onOpenHit?: (hit: ScriptSearchHit) => void
  reveal?: { start: number; end: number } | null
  onRevealed?: () => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const preRef = useRef<HTMLDivElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const pendingSel = useRef<TextSel | null>(null)
  const valueRef = useRef(value)
  const smartTimer = useRef(0)
  const caretRaf = useRef(0)
  const viewRef = useRef({ startLine: 0, endLine: 80 })
  const smartKey = useRef('')
  const usedLhRef = useRef(lineHeightPx(readFontSize()))
  valueRef.current = value

  const starts = useMemo(() => lineStarts(value), [value])
  const startsRef = useRef(starts)
  startsRef.current = starts
  const tokens = useMemo(() => tokenizeSql(value), [value])
  const offsets = useMemo(() => tokenOffsets(tokens), [tokens])
  const lineCount = starts.length
  const [sel, setSel] = useState({ start: 0, end: 0 })
  const [fontSize, setFontSize] = useState(readFontSize)
  const lineHeight = lineHeightPx(fontSize)
  const [usedLh, setUsedLh] = useState(lineHeight)
  const [panel, setPanel] = useState<'off' | 'find' | 'replace' | 'files'>('off')
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [flags, setFlags] = useState<FindFlags>({ matchCase: false, wholeWord: false })
  const [fileHits, setFileHits] = useState<ScriptSearchHit[]>([])
  const [fileBusy, setFileBusy] = useState(false)
  const [fileNote, setFileNote] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [encOpen, setEncOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null)
  const [caret, setCaret] = useState({ line: 1, column: 1 })
  const [view, setView] = useState({ startLine: 0, endLine: 80 })
  const [smartHits, setSmartHits] = useState<number[]>([])
  const [smartLen, setSmartLen] = useState(0)
  const locked = Boolean(disabled || readOnly)

  const findHits = useMemo(() => findAll(value, query, flags), [value, query, flags])
  const viewHits = panel === 'off' || !query ? EMPTY_HITS : findHits
  const selFrom = Math.min(sel.start, sel.end)
  const selTo = Math.max(sel.start, sel.end)
  const overlayLineData = useMemo(
    () =>
      overlayLines(
        tokens,
        offsets,
        starts,
        view.startLine,
        view.endLine,
        value.length,
        viewHits,
        query.length,
        smartHits,
        smartLen,
        selFrom,
        selTo
      ),
    [
      tokens,
      offsets,
      starts,
      view.startLine,
      view.endLine,
      value.length,
      viewHits,
      query.length,
      smartHits,
      smartLen,
      selFrom,
      selTo
    ]
  )
  const gutterFrom = view.startLine + 1
  const gutterCount = Math.max(0, overlayLineData.length)
  const headH = view.startLine * usedLh
  const tailH = Math.max(0, lineCount - view.endLine) * usedLh

  function readSel(): TextSel {
    const area = areaRef.current
    if (!area) return sel
    return { start: area.selectionStart, end: area.selectionEnd }
  }

  function syncScroll() {
    const area = areaRef.current
    if (!area) return
    const hBar = Math.max(0, area.offsetHeight - area.clientHeight)
    if (preRef.current) {
      preRef.current.style.bottom = `${hBar}px`
      preRef.current.scrollTop = area.scrollTop
      preRef.current.scrollLeft = area.scrollLeft
    }
    if (gutterRef.current) {
      gutterRef.current.style.paddingBottom = `${EDITOR_PAD + hBar}px`
      gutterRef.current.scrollTop = area.scrollTop
    }
  }

  function updateView() {
    const area = areaRef.current
    if (!area) return
    const lh = measureNativeLineHeight(area, lineCount, lineHeight)
    if (Math.abs(lh - usedLhRef.current) > 0.05) {
      usedLhRef.current = lh
      setUsedLh(lh)
    }
    const next = visibleLines(area.scrollTop, area.clientHeight, usedLhRef.current, lineCount)
    const prev = viewRef.current
    if (next.startLine !== prev.startLine || next.endLine !== prev.endLine) {
      viewRef.current = next
      setView(next)
    }
    syncScroll()
  }

  function noteCaret() {
    if (caretRaf.current) window.cancelAnimationFrame(caretRaf.current)
    caretRaf.current = window.requestAnimationFrame(() => {
      caretRaf.current = 0
      const area = areaRef.current
      if (!area) return
      const index = area.selectionDirection === 'backward' ? area.selectionStart : area.selectionEnd
      const next = lineColumnAt(startsRef.current, index)
      setCaret((prev) => (prev.line === next.line && prev.column === next.column ? prev : next))
    })
  }

  function scheduleSmart() {
    if (smartTimer.current) window.clearTimeout(smartTimer.current)
    smartTimer.current = window.setTimeout(() => {
      const { start, end } = readSel()
      const q = highlightQuery(valueRef.current, start, end)
      const key = q ? `${q.query}\0${q.wholeWord ? 1 : 0}` : ''
      if (key === smartKey.current) return
      smartKey.current = key
      if (!q) {
        setSmartHits([])
        setSmartLen(0)
        return
      }
      setSmartHits(findAll(valueRef.current, q.query, { matchCase: true, wholeWord: q.wholeWord }))
      setSmartLen(q.query.length)
    }, 180)
  }

  function captureSel() {
    const area = areaRef.current
    if (!area) return
    setSel({ start: area.selectionStart, end: area.selectionEnd })
    noteCaret()
    scheduleSmart()
  }

  function applyEdit(next: string, range: TextSel) {
    pendingSel.current = range
    onChange(next)
  }

  function selectRange(start: number, end = start + (query ? query.length : 0)) {
    const area = areaRef.current
    if (!area) return
    area.focus()
    area.setSelectionRange(start, end)
    setSel({ start, end })
    const line = lineColumnAt(starts, start).line - 1
    area.scrollTop = Math.max(0, line * usedLhRef.current - 80)
    updateView()
    noteCaret()
  }

  function setSize(next: number) {
    const size = Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(next)))
    setFontSize(size)
    localStorage.setItem(STORAGE_KEY, String(size))
  }

  function openPanel(next: 'find' | 'replace' | 'files') {
    const area = areaRef.current
    const selected = area ? value.slice(area.selectionStart, area.selectionEnd) : ''
    if (selected && !selected.includes('\n')) setQuery(selected)
    setPanel(next)
    setEditOpen(false)
    setCtxMenu(null)
    requestAnimationFrame(() => findRef.current?.focus())
  }

  function findStep(reverse = false) {
    if (!query) return
    const from = reverse ? Math.min(sel.start, sel.end) : Math.max(sel.start, sel.end)
    const hit = nextHit(findHits, reverse ? from : from + (sel.start === sel.end ? 0 : 1), reverse)
    if (hit == null) return
    selectRange(hit, hit + query.length)
  }

  function runReplace() {
    if (locked || !query) return
    const from = Math.min(sel.start, sel.end)
    const to = Math.max(sel.start, sel.end)
    const selected = value.slice(from, to)
    const same =
      (flags.matchCase ? selected : selected.toLowerCase()) === (flags.matchCase ? query : query.toLowerCase())
    if (same && selected) {
      applyEdit(value.slice(0, from) + replacement + value.slice(to), {
        start: from,
        end: from + replacement.length
      })
      return
    }
    const result = replaceOne(value, to, query, replacement, flags)
    if (!result) return
    applyEdit(result.text, { start: result.start, end: result.end })
  }

  function runReplaceAll() {
    if (locked || !query) return
    const result = replaceAll(value, query, replacement, flags)
    if (!result.count) return
    applyEdit(result.text, { start: 0, end: 0 })
  }

  async function runFindFiles() {
    if (!systemId || !query || typeof window.api.searchScripts !== 'function') {
      setFileNote(!systemId ? '请先选择系统' : '请完全退出应用后重新启动，即可在文件中查找')
      setFileHits([])
      return
    }
    setFileBusy(true)
    setFileNote('')
    try {
      const hits = await window.api.searchScripts({
        systemId,
        query,
        matchCase: flags.matchCase,
        wholeWord: flags.wholeWord
      })
      setFileHits(hits)
      setFileNote(hits.length ? `共 ${hits.length} 处` : '没有匹配')
    } catch {
      setFileNote('查找失败')
      setFileHits([])
    } finally {
      setFileBusy(false)
    }
  }

  function onEditorKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    const cmd = event.ctrlKey || event.metaKey
    if (cmd && event.key.toLowerCase() === 'f' && !event.shiftKey) {
      event.preventDefault()
      openPanel('find')
      return
    }
    if (cmd && event.key.toLowerCase() === 'h') {
      event.preventDefault()
      openPanel('replace')
      return
    }
    if (cmd && event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openPanel('files')
      return
    }
    if (event.key === 'F3') {
      event.preventDefault()
      if (!query) {
        const range = readSel()
        const picked = highlightQuery(value, range.start, range.end)
        if (picked) setQuery(picked.query)
      }
      findStep(event.shiftKey)
      return
    }
    if (event.key === 'Escape') {
      if (editOpen || encOpen) {
        event.preventDefault()
        setEditOpen(false)
        setEncOpen(false)
        return
      }
      if (panel !== 'off') {
        event.preventDefault()
        setPanel('off')
        areaRef.current?.focus()
        return
      }
    }
    if (cmd && (event.key === '=' || event.key === '+')) {
      event.preventDefault()
      setSize(fontSize + 1)
      return
    }
    if (cmd && event.key === '-') {
      event.preventDefault()
      setSize(fontSize - 1)
      return
    }
    if (cmd && event.key === '0') {
      event.preventDefault()
      setSize(FONT_DEFAULT)
      return
    }
    if (locked) return
    if (cmd && event.shiftKey && event.key.toLowerCase() === 'u') {
      event.preventDefault()
      applyEdit(...tuple(changeCase(value, readSel().start, readSel().end, true)))
      return
    }
    if (cmd && event.key.toLowerCase() === 'u') {
      event.preventDefault()
      applyEdit(...tuple(changeCase(value, readSel().start, readSel().end, false)))
      return
    }
    if (cmd && event.shiftKey && event.key === '/') {
      event.preventDefault()
      applyEdit(...tuple(addBlockComment(value, readSel().start, readSel().end)))
      return
    }
    if (cmd && (event.key === '/' || event.key.toLowerCase() === 'q')) {
      event.preventDefault()
      applyEdit(...tuple(toggleLineComments(value, readSel().start, readSel().end)))
      return
    }
    if (event.key !== 'Tab') return
    event.preventDefault()
    const range = readSel()
    applyEdit(`${value.slice(0, range.start)}    ${value.slice(range.end)}`, {
      start: range.start + 4,
      end: range.start + 4
    })
  }

  useLayoutEffect(() => {
    if (!pendingSel.current || !areaRef.current) return
    const next = pendingSel.current
    pendingSel.current = null
    areaRef.current.focus()
    areaRef.current.setSelectionRange(next.start, next.end)
    setSel(next)
    updateView()
    noteCaret()
  }, [value])

  useLayoutEffect(() => {
    if (!reveal || disabled) return
    if (reveal.start < 0 || reveal.end > value.length) return
    selectRange(reveal.start, reveal.end)
    onRevealed?.()
  }, [reveal?.start, reveal?.end, value, disabled, currentId])

  useLayoutEffect(() => {
    usedLhRef.current = lineHeight
    setUsedLh(lineHeight)
  }, [lineHeight])

  useLayoutEffect(() => {
    updateView()
    noteCaret()
  }, [value, fontSize, lineCount])

  useLayoutEffect(() => {
    syncScroll()
  }, [usedLh, headH, tailH, view.startLine, view.endLine])

  useEffect(() => {
    return () => {
      if (smartTimer.current) window.clearTimeout(smartTimer.current)
      if (caretRaf.current) {
        window.cancelAnimationFrame(caretRaf.current)
        caretRaf.current = 0
      }
    }
  }, [])

  useEffect(() => {
    const onSel = () => {
      if (document.activeElement !== areaRef.current) return
      captureSel()
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [])

  useEffect(() => {
    const wrap = wrapRef.current
    const area = areaRef.current
    if (!wrap || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => updateView())
    observer.observe(wrap)
    if (area) observer.observe(area)
    return () => observer.disconnect()
  }, [lineHeight, lineCount])

  useEffect(() => {
    smartKey.current = ''
    setSmartHits([])
    setSmartLen(0)
  }, [currentId])

  useEffect(() => {
    if (!editOpen && !encOpen) return
    const onDown = (event: PointerEvent) => {
      if (statusRef.current?.contains(event.target as Node)) return
      setEditOpen(false)
      setEncOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [editOpen, encOpen])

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

  const currentIndex = query ? findHits.findIndex((hit) => hit === Math.min(sel.start, sel.end)) + 1 : 0

  const editActions = [
    { label: '查找', hint: 'Ctrl+F', run: () => openPanel('find') },
    { label: '替换', hint: 'Ctrl+H', run: () => openPanel('replace'), disabled: locked },
    { label: '文件中查找', hint: 'Ctrl+Shift+F', run: () => openPanel('files') },
    {
      label: '转大写',
      hint: 'Ctrl+Shift+U',
      run: () => applyEdit(...tuple(changeCase(value, readSel().start, readSel().end, true))),
      disabled: locked
    },
    {
      label: '转小写',
      hint: 'Ctrl+U',
      run: () => applyEdit(...tuple(changeCase(value, readSel().start, readSel().end, false))),
      disabled: locked
    },
    {
      label: '添加注释块',
      hint: 'Ctrl+Shift+/',
      run: () => applyEdit(...tuple(addBlockComment(value, readSel().start, readSel().end))),
      disabled: locked
    },
    {
      label: '取消注释块',
      hint: 'Ctrl+/',
      run: () => applyEdit(...tuple(removeBlockComment(value, readSel().start, readSel().end))),
      disabled: locked
    }
  ]

  return (
    <div className="sql-shell">
      {panel !== 'off' ? (
        <div className="ed-find">
          <input
            ref={findRef}
            className="field py-1"
            placeholder={panel === 'files' ? '在本系统脚本中查找' : '查找'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (panel === 'files') void runFindFiles()
                else findStep(e.shiftKey)
              }
              if (e.key === 'Escape') {
                setPanel('off')
                areaRef.current?.focus()
              }
            }}
          />
          {panel === 'replace' ? (
            <input
              className="field py-1"
              placeholder="替换为"
              value={replacement}
              disabled={locked}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  runReplace()
                }
              }}
            />
          ) : null}
          <button
            className={`ed-flag ${flags.matchCase ? 'is-on' : ''}`}
            type="button"
            title="区分大小写。打开后，Select 和 select 视为不同。"
            onClick={() => setFlags((f) => ({ ...f, matchCase: !f.matchCase }))}
          >
            Aa
          </button>
          <button
            className={`ed-flag ${flags.wholeWord ? 'is-on' : ''}`}
            type="button"
            title="全词匹配。打开后只找完整单词，例如 id 不会匹配 userid。"
            onClick={() => setFlags((f) => ({ ...f, wholeWord: !f.wholeWord }))}
          >
            W
          </button>
          {panel === 'files' ? (
            <button className="btn-primary px-2 py-0.5 text-[12px]" type="button" disabled={fileBusy || !query} onClick={() => void runFindFiles()}>
              {fileBusy ? '查找中' : '查找'}
            </button>
          ) : (
            <>
              <button className="btn-ghost px-2 py-0.5 text-[12px]" type="button" onClick={() => findStep(true)}>
                上一个
              </button>
              <button className="btn-ghost px-2 py-0.5 text-[12px]" type="button" onClick={() => findStep(false)}>
                下一个
              </button>
            </>
          )}
          {panel === 'replace' ? (
            <>
              <button className="btn-line px-2 py-0.5 text-[12px]" type="button" disabled={locked} onClick={runReplace}>
                替换
              </button>
              <button className="btn-line px-2 py-0.5 text-[12px]" type="button" disabled={locked} onClick={runReplaceAll}>
                全部替换
              </button>
            </>
          ) : null}
          <span className="ed-count">
            {panel === 'files' ? fileNote : query ? `${Math.max(currentIndex, findHits.length ? 1 : 0)}/${findHits.length}` : ''}
          </span>
          <button className="btn-ghost px-2 py-0.5 text-[12px]" type="button" onClick={() => setPanel('off')}>
            关闭
          </button>
        </div>
      ) : null}

      {panel === 'files' && fileHits.length ? (
        <div className="ed-hits">
          {fileHits.map((hit, index) => (
            <button
              key={`${hit.scriptId}-${hit.start}-${index}`}
              className={`ed-hit ${hit.scriptId === currentId ? 'is-current' : ''}`}
              type="button"
              onClick={() => onOpenHit?.(hit)}
            >
              <span className="ed-hit-title">
                {hit.title}
                <span className="text-mute">:{hit.line}</span>
              </span>
              <span className="ed-hit-preview">{highlightPreview(hit.preview, query, flags)}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div
        ref={wrapRef}
        className={`sql-wrap ${disabled ? 'opacity-60' : ''}`}
        style={{
          ['--sql-font' as string]: `${fontSize}px`,
          ['--sql-lh' as string]: `${lineHeight}px`,
          ['--sql-used-lh' as string]: `${usedLh}px`
        }}
      >
        <div className="sql-gutter" ref={gutterRef} aria-hidden>
          {headH > 0 ? <div className="sql-sizer" style={{ height: headH }} /> : null}
          {Array.from({ length: gutterCount }, (_, index) => (
            <div className="sql-line" key={view.startLine + index}>
              {gutterFrom + index}
            </div>
          ))}
          {tailH > 0 ? <div className="sql-sizer" style={{ height: tailH }} /> : null}
        </div>
        <div className="sql-pane">
          <div className="sql-pre" ref={preRef} aria-hidden>
            {headH > 0 ? <div className="sql-sizer" style={{ height: headH }} /> : null}
            {value ? (
              <SqlOverlay lines={overlayLineData} />
            ) : (
              <div className="sql-line">
                <span className="sql-placeholder">{placeholder}</span>
              </div>
            )}
            {tailH > 0 ? <div className="sql-sizer" style={{ height: tailH }} /> : null}
          </div>
          <textarea
            ref={areaRef}
            className="sql-area"
            spellCheck={false}
            wrap="off"
            disabled={disabled}
            readOnly={readOnly}
            value={value}
            style={{
              fontFamily: "'Cascadia Code', 'Sarasa Mono SC', Consolas, monospace",
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeight}px`,
              letterSpacing: 0
            }}
            onChange={(e) => onChange(e.target.value)}
            onScroll={updateView}
            onSelect={captureSel}
            onKeyUp={captureSel}
            onMouseUp={captureSel}
            onMouseDown={(e) => {
              if (e.button === 0) setCtxMenu(null)
            }}
            onFocus={noteCaret}
            onKeyDown={(e) => {
              onEditorKey(e)
              noteCaret()
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              captureSel()
              setEncOpen(false)
              setEditOpen(false)
              setCtxMenu({ x: e.clientX, y: e.clientY })
            }}
          />
        </div>
      </div>
      <div className="ed-status" ref={statusRef}>
        <div className="ed-status-left">
          <button
            className={`ed-quiet ${editOpen ? 'is-on' : ''}`}
            type="button"
            onClick={() => {
              setEncOpen(false)
              setEditOpen((open) => !open)
            }}
          >
            编辑
          </button>
          {editOpen ? (
            <div className="ed-pop ed-pop-left">
              {editActions.map((item) => (
                <button
                  key={item.label}
                  className="ed-pop-item"
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    item.run()
                    setEditOpen(false)
                  }}
                >
                  <span>{item.label}</span>
                  <span className="ed-pop-hint">{item.hint}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <span className="ed-status-mid">
          行 {caret.line}，列 {caret.column}
        </span>
        <div className="ed-status-right">
          <button
            className={`ed-quiet ed-encoding-btn ${encOpen ? 'is-on' : ''}`}
            type="button"
            title="双击更改编码"
            onClick={(e) => e.preventDefault()}
            onDoubleClick={() => {
              if (!onEncoding) return
              setEditOpen(false)
              setEncOpen(true)
            }}
          >
            {encodingLabel(encoding)}
          </button>
          {encOpen && onEncoding ? (
            <div className="ed-pop ed-pop-right">
              <div className="ed-pop-label">转换并保存为</div>
              {ENCODING_OPTIONS.map((item) => (
                <button
                  key={`c-${item.value}`}
                  className={`ed-pop-item ${normalizeEncoding(encoding) === item.value ? 'is-current' : ''}`}
                  type="button"
                  onClick={() => {
                    onEncoding(item.value, 'convert')
                    setEncOpen(false)
                  }}
                >
                  {item.label}
                </button>
              ))}
              <div className="ed-pop-label">重新打开为</div>
              {ENCODING_OPTIONS.map((item) => (
                <button
                  key={`r-${item.value}`}
                  className="ed-pop-item"
                  type="button"
                  onClick={() => {
                    onEncoding(item.value, 'reopen')
                    setEncOpen(false)
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      {ctxMenu ? (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} onClose={() => setCtxMenu(null)}>
          {editActions.map((item) => (
            <ContextItem
              key={item.label}
              label={item.label}
              onClick={() => {
                if (item.disabled) return
                item.run()
                setCtxMenu(null)
              }}
            />
          ))}
        </ContextMenu>
      ) : null}
    </div>
  )
}

type TextSel = { start: number; end: number }

function tuple(result: { text: string; start: number; end: number }): [string, TextSel] {
  return [result.text, { start: result.start, end: result.end }]
}

function highlightPreview(preview: string, query: string, flags: FindFlags) {
  const hits = findAll(preview, query, { matchCase: flags.matchCase, wholeWord: false })
  if (!query || !hits.length) return preview
  const nodes: ReactNode[] = []
  let last = 0
  hits.forEach((start, index) => {
    const end = start + query.length
    if (start > last) nodes.push(preview.slice(last, start))
    nodes.push(
      <mark key={`${start}-${index}`} className="ed-hit-mark">
        {preview.slice(start, end)}
      </mark>
    )
    last = end
  })
  if (last < preview.length) nodes.push(preview.slice(last))
  return nodes
}

const SqlOverlay = memo(function SqlOverlay({ lines }: { lines: ReturnType<typeof overlayLines> }) {
  return (
    <>
      {lines.map((line, lineIndex) => (
        <div className="sql-line" key={lineIndex}>
          {line.map((span, index) => (
            <span key={index} className={span.className}>
              {span.text}
            </span>
          ))}
        </div>
      ))}
    </>
  )
})

