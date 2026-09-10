import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { AppConfig, AppState, District, InitVersion, Script, ScriptKind, ScriptSearchHit, ScriptShare } from '@shared/types'
import { ContextItem, ContextMenu } from './components/ContextMenu'
import { InitVersionField } from './components/InitVersionField'
import { HistoryDrawer } from './components/HistoryDrawer'
import { ReleaseDialog } from './components/ReleaseDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { SqlEditor } from './components/SqlEditor'
import { Empty, LockIcon, Modal, Segmented, Toast, ChevronIcon, HistoryIcon, GearIcon } from './components/ui'
import { errorMessage, formatShort, fromDateTimeInput, toDateTimeInput } from './lib/time'
import { encodingLabel } from '@shared/encoding'
import { applyGlassDocument, readGlassClear, readGlassOn, writeGlassClear, writeGlassOn } from './lib/glass'
import { useHoldReorder } from './lib/holdReorder'
import {
  buildScriptReleaseIndex,
  districtIdToListScript,
  editorDistrictSelection,
  initVersionLabelById,
  isAllDistrict,
  nextDatedDbTitle,
  isDatedDbTitle,
  scriptListedInDistrict,
  scriptShare,
  sortDistricts,
  sortInitVersions,
  systemDbName,
  toggleDistrictSelection
} from '@shared/release'

const EMPTY: AppState = { systems: [], districts: [], users: [], scripts: [], releases: [], initVersions: [] }
const LIST_WIDTH_KEY = 'sql-release-list-width'
const SIDEBAR_KEY = 'sql-release-sidebar'
const EDITOR_CHROME_KEY = 'sql-release-editor-chrome'
const LIST_MIN = 220
const LIST_MAX = 560

type Dialog =
  | { type: 'system' }
  | { type: 'district' }
  | { type: 'rename-system'; id: string }
  | { type: 'rename-district' }
  | null

export default function App() {
  const [state, setState] = useState<AppState>(EMPTY)
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [systemId, setSystemId] = useState<string | null>(null)
  const [districtId, setDistrictId] = useState<string | null>(null)
  const [scriptId, setScriptId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [releaseOpen, setReleaseOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [editorJump, setEditorJump] = useState<ScriptSearchHit | null>(null)
  const [systemMenu, setSystemMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [scriptMenu, setScriptMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [form, setForm] = useState({ name: '', extra: '', dbName: '', remark: '' })
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== '0')
  const [glassOn, setGlassOn] = useState(readGlassOn)
  const [glassClear, setGlassClear] = useState(readGlassClear)
  const [listWidth, setListWidth] = useState(() => {
    const saved = Number(localStorage.getItem(LIST_WIDTH_KEY))
    return Number.isFinite(saved) && saved >= LIST_MIN ? Math.min(saved, LIST_MAX) : 300
  })
  const [splitting, setSplitting] = useState(false)
  const systemListRef = useRef<HTMLElement>(null)
  const scriptListRef = useRef<HTMLElement>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2400)
  }

  async function refresh() {
    const next = await window.api.getState()
    setState(next)
    return next
  }

  useEffect(() => {
    Promise.all([window.api.getState(), window.api.getConfig()]).then(([next, cfg]) => {
      setState(next)
      setConfig(cfg)
      if (!systemId && next.systems[0]) setSystemId(next.systems[0].id)
    })
  }, [])

  const districts = useMemo(
    () => sortDistricts(state.districts.filter((d) => d.systemId === systemId)),
    [state.districts, systemId]
  )

  useEffect(() => {
    if (!districtId && districts[0]) setDistrictId(districts[0].id)
    if (districtId && !districts.some((d) => d.id === districtId)) {
      setDistrictId(districts[0]?.id ?? null)
    }
  }, [districts, districtId])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? '1' : '0')
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem(LIST_WIDTH_KEY, String(listWidth))
  }, [listWidth])

  useEffect(() => {
    applyGlassDocument(glassOn, glassClear)
  }, [glassOn, glassClear])

  const scripts = useMemo(() => {
    return state.scripts
      .filter((s) => s.systemId === systemId)
      .filter((s) => scriptListedInDistrict(s, districtId, districts))
      .filter((s) => !query || s.title.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || b.recordedAt.localeCompare(a.recordedAt))
  }, [state.scripts, systemId, districtId, query, districts])

  const releasedIndex = useMemo(
    () => buildScriptReleaseIndex(state.releases.filter((item) => !systemId || item.systemId === systemId)),
    [state.releases, systemId]
  )
  const pendingSystemIds = useMemo(() => {
    const released = buildScriptReleaseIndex(state.releases)
    const pending = new Set<string>()
    for (const script of state.scripts) {
      if (!released.has(script.id)) pending.add(script.systemId)
    }
    return pending
  }, [state.releases, state.scripts])

  const systemReorder = useHoldReorder({
    ids: state.systems.map((item) => item.id),
    listRef: systemListRef,
    itemAttr: 'data-system-id',
    onActivate: (id) => {
      setSystemId(id)
      setDistrictId(null)
      setScriptId(null)
    },
    onCommit: async (ids) => {
      setState((prev) => {
        const map = new Map(prev.systems.map((item) => [item.id, item]))
        const ordered = ids.map((id) => map.get(id)).filter(Boolean) as typeof prev.systems
        const rest = prev.systems.filter((item) => !ids.includes(item.id))
        return { ...prev, systems: [...ordered, ...rest] }
      })
      try {
        if (typeof window.api.reorderSystems !== 'function') {
          throw new Error('请完全退出应用后重新启动，排序即可保存')
        }
        await window.api.reorderSystems(ids)
      } catch (err) {
        showToast(errorMessage(err))
        await refresh()
      }
    }
  })

  const scriptReorder = useHoldReorder({
    ids: scripts.map((item) => item.id),
    listRef: scriptListRef,
    itemAttr: 'data-script-id',
    onActivate: (id) => setScriptId(id),
    onCommit: async (ids) => {
      setState((prev) => {
        const current = ids.map((id) => prev.scripts.find((item) => item.id === id)).filter(Boolean) as typeof prev.scripts
        const orders = current.map((item) => item.sortOrder).sort((a, b) => a - b)
        const nextOrder = new Map(ids.map((id, index) => [id, orders[index]]))
        return {
          ...prev,
          scripts: prev.scripts.map((item) =>
            nextOrder.has(item.id) ? { ...item, sortOrder: nextOrder.get(item.id)! } : item
          )
        }
      })
      try {
        if (typeof window.api.reorderScripts !== 'function') {
          throw new Error('请完全退出应用后重新启动，排序即可保存')
        }
        await window.api.reorderScripts(ids)
      } catch (err) {
        showToast(errorMessage(err))
        await refresh()
      }
    }
  })

  useEffect(() => {
    if (!editorJump) return
    const found = state.scripts.find((item) => item.id === editorJump.scriptId)
    if (!found) return
    if (found.systemId !== systemId) {
      setSystemId(found.systemId)
      return
    }
    const nextDistrict = districtIdToListScript(found, districts, districtId)
    if (nextDistrict && nextDistrict !== districtId) setDistrictId(nextDistrict)
    if (query && !found.title.toLowerCase().includes(query.toLowerCase())) setQuery('')
  }, [editorJump, state.scripts, districts, districtId, systemId, query])

  useEffect(() => {
    if (editorJump?.scriptId) {
      if (scriptId !== editorJump.scriptId) setScriptId(editorJump.scriptId)
      return
    }
    if (scriptId && !scripts.some((s) => s.id === scriptId)) {
      if (!state.scripts.some((item) => item.id === scriptId)) setScriptId(scripts[0]?.id ?? null)
    }
    if (!scriptId && scripts[0]) setScriptId(scripts[0].id)
  }, [scripts, scriptId, editorJump, state.scripts])

  useEffect(() => {
    if (!editorJump) return
    const id = editorJump.scriptId
    const scrollTo = () => {
      const el = scriptListRef.current?.querySelector(`[data-script-id="${id}"]`)
      el?.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
    const outer = window.requestAnimationFrame(() => {
      scrollTo()
      window.requestAnimationFrame(scrollTo)
    })
    return () => window.cancelAnimationFrame(outer)
  }, [editorJump, scripts, districtId, query])

  const system = state.systems.find((s) => s.id === systemId) ?? null
  const district = districts.find((d) => d.id === districtId) ?? null
  const script = state.scripts.find((s) => s.id === scriptId) ?? null

  function openDialog(
    type: Exclude<Dialog, null>['type'],
    seed?: { id?: string; name?: string; extra?: string; dbName?: string; remark?: string }
  ) {
    setForm({
      name: seed?.name ?? '',
      extra: seed?.extra ?? '',
      dbName: seed?.dbName ?? '',
      remark: seed?.remark ?? ''
    })
    if (type === 'rename-system') setDialog({ type, id: seed?.id ?? systemId ?? '' })
    else setDialog({ type } as Dialog)
  }

  function patchSystemDbName(systemIdToSave: string, dbName: string) {
    setState((prev) => ({
      ...prev,
      systems: prev.systems.map((item) => (item.id === systemIdToSave ? { ...item, dbName } : item)),
      users: prev.users.map((item) => (item.systemId === systemIdToSave ? { ...item, dbName } : item))
    }))
  }

  async function persistSystemDbName(
    systemIdToSave: string,
    dbName: string,
    name?: string,
    remark?: string,
    snapshot?: AppState
  ) {
    const nextName = dbName.trim()
    if (!nextName) throw new Error('请填写库名')
    const source = snapshot ?? state
    const current = source.systems.find((item) => item.id === systemIdToSave)
    try {
      await window.api.updateSystem({
        id: systemIdToSave,
        name: (name ?? current?.name ?? '').trim() || nextName,
        dbName: nextName,
        remark: remark ?? current?.remark ?? ''
      })
    } catch {
      /* 旧主进程会忽略系统上的库名，下面改写用户库名 */
    }

    const related: Array<{ id: string; name: string; remark: string }> = source.users
      .filter((item) => item.systemId === systemIdToSave)
      .map((item) => ({ id: item.id, name: item.name, remark: item.remark }))
    if (related.length === 0) {
      const district = source.districts.find((item) => item.systemId === systemIdToSave)
      if (district && typeof window.api.ensureDefaultUser === 'function') {
        try {
          const owner = await window.api.ensureDefaultUser({ systemId: systemIdToSave, districtId: district.id })
          related.push({ id: owner.id, name: owner.name || nextName, remark: owner.remark || '' })
        } catch {
          /* 旧主进程没有这个接口 */
        }
      }
      if (related.length === 0 && district && typeof window.api.createUser === 'function') {
        const owner = await window.api.createUser({
          systemId: systemIdToSave,
          districtId: district.id,
          name: nextName,
          dbName: nextName
        })
        related.push({ id: owner.id, name: nextName, remark: '' })
      }
    }

    if (typeof window.api.updateUser === 'function') {
      for (const user of related) {
        try {
          await window.api.updateUser({
            id: user.id,
            name: user.name || nextName,
            dbName: nextName,
            remark: user.remark
          })
        } catch {
          /* 个别用户写失败时继续写其余的 */
        }
      }
    }

    const next = await refresh()
    const savedOnSystem = next.systems.find((item) => item.id === systemIdToSave)?.dbName?.trim() === nextName
    const savedOnUser = next.users.some((item) => item.systemId === systemIdToSave && item.dbName?.trim() === nextName)
    if (!savedOnSystem && !savedOnUser) {
      throw new Error('当前窗口还是旧版主进程，请完全退出应用后重新打开，再保存库名')
    }
    patchSystemDbName(systemIdToSave, nextName)
    return next
  }

  async function submitDialog() {
    try {
      if (!dialog) return
      if (dialog.type === 'system') {
        const dbName = (form.dbName || form.extra).trim()
        if (!form.name.trim()) throw new Error('请填写系统名称')
        if (!dbName) throw new Error('请填写库名')
        await window.api.createSystem({
          name: form.name.trim(),
          dbName,
          remark: form.remark
        })
        const created = await refresh()
        const item = created.systems[created.systems.length - 1]
        if (item) {
          setSystemId(item.id)
          if (item.dbName?.trim() !== dbName) {
            await persistSystemDbName(item.id, dbName, form.name.trim(), form.remark, created)
          }
        }
      }
      if (dialog.type === 'rename-system') {
        const dbName = (form.dbName || form.extra).trim()
        if (!form.name.trim()) throw new Error('请填写系统名称')
        if (!dbName) throw new Error('请填写库名')
        await persistSystemDbName(dialog.id, dbName, form.name.trim(), form.remark)
        showToast('库名已保存')
      }
      if (dialog.type === 'district' && systemId) {
        await window.api.createDistrict({ systemId, name: form.name, code: form.extra })
      }
      if (dialog.type === 'rename-district' && district) {
        await window.api.updateDistrict({ id: district.id, name: form.name, code: form.extra })
      }
      if (dialog.type === 'district' || dialog.type === 'rename-district') {
        const next = await refresh()
        if (dialog.type === 'district') setDistrictId(next.districts[next.districts.length - 1]?.id ?? null)
      }
      setDialog(null)
    } catch (err) {
      showToast(errorMessage(err))
    }
  }

  async function addScript() {
    if (!systemId || !districtId) {
      showToast('请先选择系统和区县')
      return
    }
    try {
      const owner =
        typeof window.api.ensureDefaultUser === 'function'
          ? await window.api.ensureDefaultUser({ systemId, districtId })
          : state.users.find((item) => item.systemId === systemId && item.districtId === districtId)
      if (!owner) throw new Error('请完全退出应用后重新启动，再建脚本')
      const created = await window.api.createScript({
        userId: owner.id,
        title: nextDatedDbTitle(
          systemDbName(system),
          state.scripts.filter((item) => item.systemId === systemId).map((item) => item.title)
        ),
        kind: 'incremental',
        content: '',
        share: 'all'
      })
      await refresh()
      setScriptId(created.id)
    } catch (err) {
      showToast(errorMessage(err))
    }
  }

  async function afterDataDirChange() {
    setConfig(await window.api.getConfig())
    const next = await refresh()
    setSystemId(next.systems[0]?.id ?? null)
    setDistrictId(null)
    setScriptId(null)
  }

  function startSplit(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault()
    const origin = event.clientX
    const start = listWidth
    setSplitting(true)
    const onMove = (e: MouseEvent) => {
      const next = Math.min(LIST_MAX, Math.max(LIST_MIN, start + e.clientX - origin))
      setListWidth(next)
    }
    const onUp = () => {
      setSplitting(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const dialogMeta = dialogTitle(dialog)
  const draggingSystem =
    systemReorder.press?.phase === 'drag'
      ? state.systems.find((item) => item.id === systemReorder.press?.id)
      : null
  const draggingScript =
    scriptReorder.press?.phase === 'drag' ? scripts.find((item) => item.id === scriptReorder.press?.id) : null
  const reordering = systemReorder.press?.phase === 'drag' || scriptReorder.press?.phase === 'drag'

  return (
    <div
      className={`app-shell flex h-full flex-col text-ink ${glassOn ? 'is-glass' : 'bg-paper'} ${splitting || reordering ? 'select-none' : ''} ${splitting ? 'cursor-col-resize' : ''} ${reordering ? 'cursor-grabbing' : ''}`}
    >
      <div
        className="app-titlebar"
        onDoubleClick={() => {
          if (typeof window.api?.toggleMaximizeWindow === 'function') void window.api.toggleMaximizeWindow()
        }}
      >
        <span className="app-titlebar-name">SQL 上线簿</span>
      </div>
      <div className="app-body flex min-h-0 flex-1">
        <aside className={`sidebar ${sidebarOpen ? 'is-open' : 'is-closed'}`}>
        {sidebarOpen ? (
          <div className="flex h-full w-[240px] flex-col">
            <div className="px-5 pb-4 pt-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[11px] tracking-[0.18em] text-accent">SQL RELEASE</div>
                  <h1 className="mt-1 font-serif text-[26px] leading-none">上线簿</h1>
                </div>
                <button className="icon-btn mt-0.5" title="收起系统栏" onClick={() => setSidebarOpen(false)}>
                  <ChevronIcon dir="left" />
                </button>
              </div>
              <p className="mt-2 text-[12px] leading-5 text-mute">分系统记录脚本，上线时按库名和日期导出。</p>
            </div>
            <div className="flex items-center justify-between px-5 pb-2">
              <span className="text-[12px] text-mute">系统</span>
              <button className="btn-ghost px-2 py-0.5 text-[12px]" onClick={() => openDialog('system')}>
                新建
              </button>
            </div>
            <nav
              ref={systemListRef}
              className={`sys-list min-h-0 flex-1 overflow-auto px-3 pb-3 ${systemReorder.press?.phase === 'drag' ? 'is-reordering' : ''}`}
            >
              {state.systems.map((item, index) => {
                const count = state.scripts.filter((s) => s.systemId === item.id).length
                const districtCount = state.districts.filter((d) => d.systemId === item.id).length
                const lifting = systemReorder.press?.id === item.id
                const dragging = lifting && systemReorder.press?.phase === 'drag'
                const shift = systemReorder.shiftFor(index)
                const hasPending = pendingSystemIds.has(item.id)
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-system-id={item.id}
                    onPointerDown={(e) => systemReorder.startHold(e, item.id)}
                    onClick={() => {
                      if (systemReorder.skipClick.current) return
                      setSystemId(item.id)
                      setDistrictId(null)
                      setScriptId(null)
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (systemReorder.press?.phase === 'drag') return
                      setSystemMenu({ x: e.clientX, y: e.clientY, id: item.id })
                    }}
                    className={`sys-card mb-1 w-full rounded-xl px-3 py-2.5 text-left ${
                      item.id === systemId && !dragging ? 'is-active' : ''
                    } ${lifting && systemReorder.press?.phase === 'hold' ? 'is-pressing' : ''} ${
                      dragging ? 'is-slot' : ''
                    } ${hasPending ? 'has-pending' : ''}`}
                    style={{ transform: `translateY(${shift}px)` }}
                    title={hasPending ? '有未上线脚本。长按拖动调整顺序，右键可编辑或删除' : '长按拖动调整顺序，右键可编辑或删除'}
                  >
                    <div className="truncate text-[13px] font-medium">{item.name}</div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-mute">
                      {displayDbName(item, state.users)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-mute">
                      {districtCount} 区县 · {count} 脚本
                    </div>
                  </button>
                )
              })}
              {state.systems.length === 0 ? <p className="px-2 pt-6 text-[12px] text-mute">从左侧新建一个系统开始。</p> : null}
            </nav>
            <div className="space-y-1 border-t border-line/80 p-4">
              <button className="btn-ghost w-full justify-start px-2" onClick={() => setHistoryOpen(true)}>
                上线履历
              </button>
              <button className="btn-ghost w-full justify-start px-2 text-left" onClick={() => setSettingsOpen(true)}>
                设置
              </button>
              <p className="truncate px-2 pt-2 text-[11px] text-mute" title={config?.dataDir}>
                {config?.dataDir}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex h-full w-12 flex-col items-center py-3">
            <button className="icon-btn shrink-0" title="展开系统栏" onClick={() => setSidebarOpen(true)}>
              <ChevronIcon dir="right" />
            </button>
            {system ? (
              <button
                type="button"
                className={`sidebar-sys-name ${pendingSystemIds.has(system.id) ? 'has-pending' : ''}`}
                title={`${system.name}${pendingSystemIds.has(system.id) ? ' · 有未上线脚本' : ''}（点击展开系统栏）`}
                onClick={() => setSidebarOpen(true)}
              >
                <span>{system.name}</span>
              </button>
            ) : (
              <div className="min-h-0 flex-1" />
            )}
            <button className="icon-btn mt-1 shrink-0" title="上线履历" onClick={() => setHistoryOpen(true)}>
              <HistoryIcon />
            </button>
            <button className="icon-btn mt-1 shrink-0" title="设置" onClick={() => setSettingsOpen(true)}>
              <GearIcon />
            </button>
          </div>
        )}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {!system ? (
          <Empty
            title="还没有系统"
            hint="先创建一个系统，再按区县收录 SQL。所有数据都在本机，可随时备份数据目录。"
            action={
              <button className="btn-primary" onClick={() => openDialog('system')}>
                创建系统
              </button>
            }
          />
        ) : (
          <>
            <header className="district-bar flex items-center gap-3 border-b border-line px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-1.5">
                  {districts.map((item) => (
                    <button
                      key={item.id}
                      className={`pill ${item.id === districtId ? 'bg-accent text-white' : 'bg-black/[0.04] text-ink hover:bg-black/[0.07]'}`}
                      onClick={() => {
                        setDistrictId(item.id)
                        setScriptId(null)
                      }}
                      onDoubleClick={() => {
                        if (isAllDistrict(item)) return
                        openDialog('rename-district', { name: item.name, extra: item.code })
                      }}
                      title={isAllDistrict(item) ? '系统默认区县' : '双击编辑'}
                    >
                      {item.name}
                    </button>
                  ))}
                  <button className="pill text-mute hover:bg-black/[0.05]" onClick={() => openDialog('district')}>
                    + 区县
                  </button>
                </div>
              </div>
              <button
                className="btn-primary"
                disabled={!system}
                onClick={() => setReleaseOpen(true)}
              >
                上线
              </button>
            </header>

            {districts.length === 0 ? (
              <div className="workspace flex min-h-0 flex-1">
                <Empty
                  title="先建立区县"
                  hint="每个系统按区县分开管理。可以建「全市」或具体县区。"
                  action={
                    <button className="btn-primary" onClick={() => openDialog('district')}>
                      新建区县
                    </button>
                  }
                />
              </div>
            ) : (
              <section className="workspace flex min-h-0 flex-1">
                <div className="flex shrink-0 flex-col border-r border-line" style={{ width: listWidth }}>
                  <div className="border-b border-line px-4 py-3">
                    <span className="text-[12px] text-mute">库名</span>
                    <button
                      type="button"
                      className="mt-1 block w-full truncate rounded-lg px-0 py-0.5 text-left font-mono text-[14px] hover:text-accent"
                      title="点击编辑库名"
                      onClick={() =>
                        openDialog('rename-system', {
                          id: system.id,
                          name: system.name,
                          dbName: storedDbName(system, state.users),
                          remark: system.remark
                        })
                      }
                    >
                      {displayDbName(system, state.users)}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 border-b border-line px-4 py-2">
                    <input
                      className="field py-1.5"
                      placeholder="搜索脚本"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <div
                    ref={scriptListRef}
                    className={`sys-list min-h-0 flex-1 overflow-auto p-2 ${scriptReorder.press?.phase === 'drag' ? 'is-reordering' : ''}`}
                  >
                    {scripts.map((item, index) => {
                      const lifting = scriptReorder.press?.id === item.id
                      const dragging = lifting && scriptReorder.press?.phase === 'drag'
                      const shift = scriptReorder.shiftFor(index)
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-script-id={item.id}
                          onPointerDown={(e) => scriptReorder.startHold(e, item.id)}
                          onClick={() => {
                            if (scriptReorder.skipClick.current) return
                            setScriptId(item.id)
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            if (scriptReorder.press?.phase === 'drag') return
                            setScriptId(item.id)
                            setScriptMenu({ x: e.clientX, y: e.clientY, id: item.id })
                          }}
                          className={`sys-card mb-1 w-full rounded-xl px-3 py-2.5 text-left ${
                            item.id === scriptId && !dragging ? 'is-active' : ''
                          } ${lifting && scriptReorder.press?.phase === 'hold' ? 'is-pressing' : ''} ${
                            dragging ? 'is-slot' : ''
                          }`}
                          style={{ transform: `translateY(${shift}px)` }}
                          title="长按拖动调整顺序，右键可归档或解锁"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5">
                              {item.archived ? <LockIcon /> : null}
                              <span className={`truncate text-[13px] ${item.archived ? 'text-mute' : ''}`}>{item.title}</span>
                            </span>
                            <span
                              className={`shrink-0 text-[10px] ${item.kind === 'init' ? 'text-clay' : 'text-accent'}`}
                            >
                              {item.kind === 'init'
                                ? `初始化${initVersionLabelById(state.initVersions, item.initVersionId) ? ` · ${initVersionLabelById(state.initVersions, item.initVersionId)}` : ''}`
                                : '增量'}
                              {scriptShare(item) !== 'current' ? ' · 共用' : ''}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-mute">{formatShort(item.recordedAt)}</span>
                            <span className={releasedIndex.has(item.id) ? 'text-accent' : 'text-clay'}>
                              {releasedIndex.has(item.id) ? '已上线' : '未上线'}
                            </span>
                          </div>
                        </button>
                      )
                    })}
                    {scripts.length === 0 ? (
                      <p className="px-2 py-6 text-center text-[12px] text-mute">还没有脚本，可以新建或导入。</p>
                    ) : null}
                  </div>
                  <div className="flex gap-2 border-t border-line p-3">
                    <button className="btn-primary flex-1" onClick={addScript} disabled={!districtId}>
                      新建脚本
                    </button>
                    <button
                      className="btn-line"
                      disabled={!systemId || !districtId}
                      onClick={async () => {
                        if (!systemId || !districtId) return
                        try {
                          const owner =
                            typeof window.api.ensureDefaultUser === 'function'
                              ? await window.api.ensureDefaultUser({ systemId, districtId })
                              : state.users.find((item) => item.systemId === systemId && item.districtId === districtId)
                          if (!owner) throw new Error('请完全退出应用后重新启动，再导入脚本')
                          const imported = await window.api.importScripts(owner.id)
                          await refresh()
                          if (imported[0]) setScriptId(imported[0].id)
                          if (imported.length) showToast(`已导入 ${imported.length} 个文件`)
                        } catch (err) {
                          showToast(errorMessage(err))
                        }
                      }}
                    >
                      导入
                    </button>
                  </div>
                </div>
                <div
                  className={`split-bar ${splitting ? 'is-dragging' : ''}`}
                  onMouseDown={startSplit}
                  title="拖动调整宽度"
                />
                <Editor
                  script={script}
                  districts={districts}
                  dbName={storedDbName(system, state.users) || systemDbName(system)}
                  existingTitles={state.scripts
                    .filter((item) => item.systemId === systemId && item.id !== script?.id)
                    .map((item) => item.title)}
                  initVersions={state.initVersions}
                  jump={editorJump?.scriptId === script?.id ? editorJump : null}
                  onJumpHandled={() => setEditorJump(null)}
                  onOpenHit={(hit) => {
                    setEditorJump(hit)
                    setScriptId(hit.scriptId)
                  }}
                  onToast={showToast}
                  onRefresh={refresh}
                  onDeleted={(id) => {
                    setState((prev) => ({
                      ...prev,
                      scripts: prev.scripts.filter((item) => item.id !== id)
                    }))
                    setScriptId((current) => (current === id ? null : current))
                    refresh()
                  }}
                />
              </section>
            )}
          </>
        )}
      </main>
      </div>

      <Modal open={Boolean(dialog)} title={dialogMeta.title} subtitle={dialogMeta.subtitle} onClose={() => setDialog(null)}>
        <div className="space-y-3">
          <label>
            <span className="label">{dialogMeta.nameLabel}</span>
            <input
              className="field"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoFocus={dialog?.type !== 'rename-system'}
            />
          </label>
          {dialog?.type === 'system' || dialog?.type === 'rename-system' ? (
            <label>
              <span className="label">库名</span>
              <input
                className="field font-mono"
                value={form.dbName}
                placeholder="例如：u_hlyth"
                autoFocus={dialog.type === 'rename-system'}
                onChange={(e) => setForm({ ...form, dbName: e.target.value })}
              />
            </label>
          ) : dialogMeta.extraLabel ? (
            <label>
              <span className="label">{dialogMeta.extraLabel}</span>
              <input className="field" value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} />
            </label>
          ) : null}
          {dialogMeta.remark ? (
            <label>
              <span className="label">备注</span>
              <input className="field" value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
            </label>
          ) : null}
        </div>
        <div className="mt-6 flex items-center justify-between">
          <div>
            {dialog?.type === 'rename-district' && district ? (
              <button
                className="btn-ghost text-clay"
                onClick={async () => {
                  try {
                    await window.api.deleteDistrict(district.id)
                    setDialog(null)
                    await refresh()
                  } catch (err) {
                    showToast(errorMessage(err))
                  }
                }}
              >
                删除区县
              </button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={() => setDialog(null)}>
              取消
            </button>
            <button className="btn-primary" onClick={submitDialog}>
              保存
            </button>
          </div>
        </div>
      </Modal>

      {system ? (
        <ReleaseDialog
          open={releaseOpen}
          state={state}
          systemId={system.id}
          systemName={system.name}
          districtId={districtId}
          onClose={() => setReleaseOpen(false)}
          onDone={refresh}
          onRefresh={refresh}
          onToast={showToast}
        />
      ) : null}

      <HistoryDrawer
        open={historyOpen}
        state={state}
        systemId={systemId}
        onClose={() => setHistoryOpen(false)}
        onToast={showToast}
        onRefresh={refresh}
      />
      <SettingsDialog
        open={settingsOpen}
        config={config}
        glassOn={glassOn}
        glassClear={glassClear}
        onGlassOn={(on) => {
          setGlassOn(on)
          writeGlassOn(on)
        }}
        onGlassClear={(value) => {
          setGlassClear(value)
          writeGlassClear(value)
        }}
        onClose={() => setSettingsOpen(false)}
        onChanged={afterDataDirChange}
        onToast={showToast}
      />
      {systemMenu ? (
        <ContextMenu x={systemMenu.x} y={systemMenu.y} onClose={() => setSystemMenu(null)}>
          <ContextItem
            label="编辑信息"
            onClick={() => {
              const item = state.systems.find((s) => s.id === systemMenu.id)
              setSystemMenu(null)
              if (item) {
                openDialog('rename-system', {
                  id: item.id,
                  name: item.name,
                  dbName: storedDbName(item, state.users),
                  extra: storedDbName(item, state.users),
                  remark: item.remark
                })
              }
            }}
          />
          <ContextItem
            label="删除系统"
            danger
            onClick={async () => {
              const item = state.systems.find((s) => s.id === systemMenu.id)
              setSystemMenu(null)
              if (!item) return
              if (!confirm(`删除系统「${item.name}」及其全部区县、脚本？`)) return
              await window.api.deleteSystem(item.id)
              const next = await refresh()
              if (systemId === item.id) setSystemId(next.systems[0]?.id ?? null)
              showToast('已删除系统')
            }}
          />
        </ContextMenu>
      ) : null}
      {scriptMenu ? (
        <ContextMenu x={scriptMenu.x} y={scriptMenu.y} onClose={() => setScriptMenu(null)}>
          <ContextItem
            label={state.scripts.find((s) => s.id === scriptMenu.id)?.archived ? '解锁' : '归档'}
            onClick={async () => {
              const item = state.scripts.find((s) => s.id === scriptMenu.id)
              setScriptMenu(null)
              if (!item) return
              try {
                if (typeof window.api.setScriptArchived !== 'function') {
                  throw new Error('请完全退出应用后重新启动，归档功能即可使用')
                }
                await window.api.setScriptArchived({ id: item.id, archived: !item.archived })
                await refresh()
                showToast(item.archived ? '已解锁，可以继续修改' : '已归档，脚本不可修改')
              } catch (err) {
                showToast(errorMessage(err))
              }
            }}
          />
        </ContextMenu>
      ) : null}
      {draggingSystem ? (
        <div
          ref={systemReorder.ghostRef}
          className={`sys-ghost rounded-xl px-3 py-2.5 ${pendingSystemIds.has(draggingSystem.id) ? 'has-pending' : ''}`}
        >
          <div className="truncate text-[13px] font-medium">{draggingSystem.name}</div>
          <div className="mt-0.5 truncate font-mono text-[11px] text-mute">
            {displayDbName(draggingSystem, state.users)}
          </div>
          <div className="mt-0.5 text-[11px] text-mute">
            {state.districts.filter((d) => d.systemId === draggingSystem.id).length} 区县 ·{' '}
            {state.scripts.filter((s) => s.systemId === draggingSystem.id).length} 脚本
          </div>
        </div>
      ) : null}
      {draggingScript ? (
        <div ref={scriptReorder.ghostRef} className="sys-ghost rounded-xl px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              {draggingScript.archived ? <LockIcon /> : null}
              <span className={`truncate text-[13px] ${draggingScript.archived ? 'text-mute' : ''}`}>
                {draggingScript.title}
              </span>
            </span>
            <span className={`shrink-0 text-[10px] ${draggingScript.kind === 'init' ? 'text-clay' : 'text-accent'}`}>
              {draggingScript.kind === 'init' ? '初始化' : '增量'}
              {scriptShare(draggingScript) !== 'current' ? ' · 共用' : ''}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-mute">{formatShort(draggingScript.recordedAt)}</span>
            <span className={releasedIndex.has(draggingScript.id) ? 'text-accent' : 'text-clay'}>
              {releasedIndex.has(draggingScript.id) ? '已上线' : '未上线'}
            </span>
          </div>
        </div>
      ) : null}
      <Toast message={toast} />
    </div>
  )
}

function dialogTitle(dialog: Dialog) {
  switch (dialog?.type) {
    case 'system':
      return { title: '新建系统', subtitle: '例如：政务服务、财政一体化', nameLabel: '系统名称', extraLabel: '', remark: true }
    case 'rename-system':
      return { title: '系统设置', nameLabel: '系统名称', extraLabel: '', remark: true }
    case 'district':
      return { title: '新建区县', nameLabel: '区县名称', extraLabel: '编码（可空）', remark: false }
    case 'rename-district':
      return { title: '区县设置', nameLabel: '区县名称', extraLabel: '编码', remark: false }
    default:
      return { title: '', nameLabel: '', extraLabel: '', remark: false }
  }
}

function storedDbName(
  system: { id: string; dbName?: string } | null,
  users: Array<{ systemId: string; dbName?: string }>
): string {
  const own = system?.dbName?.trim()
  if (own) return own
  return users.find((item) => item.systemId === system?.id && item.dbName?.trim())?.dbName?.trim() || ''
}

function displayDbName(
  system: { id: string; dbName?: string } | null,
  users: Array<{ systemId: string; dbName?: string }>
): string {
  return storedDbName(system, users) || '未设置库名'
}

function Editor({
  script,
  districts,
  dbName,
  existingTitles,
  initVersions,
  jump,
  onJumpHandled,
  onOpenHit,
  onToast,
  onRefresh,
  onDeleted
}: {
  script: Script | null
  districts: District[]
  dbName: string
  existingTitles: string[]
  initVersions: InitVersion[]
  jump: ScriptSearchHit | null
  onJumpHandled: () => void
  onOpenHit: (hit: ScriptSearchHit) => void
  onToast: (msg: string) => void
  onRefresh: () => void | Promise<unknown>
  onDeleted: (id: string) => void
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<ScriptKind>('incremental')
  const [initVersionId, setInitVersionId] = useState('')
  const [remark, setRemark] = useState('')
  const [recordedAt, setRecordedAt] = useState('')
  const [content, setContent] = useState('')
  const [shareDistrictIds, setShareDistrictIds] = useState<string[]>([])
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved')
  const timer = useRef<number | null>(null)
  const loaded = useRef<string | null>(null)
  const draft = useRef({
    title: '',
    kind: 'incremental' as ScriptKind,
    initVersionId: '' as string,
    remark: '',
    recordedAt: '',
    content: '',
    share: 'all' as ScriptShare,
    shareDistrictIds: [] as string[]
  })
  const [ready, setReady] = useState(false)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [chromeOpen, setChromeOpen] = useState(() => localStorage.getItem(EDITOR_CHROME_KEY) !== '0')

  useEffect(() => {
    if (!script) {
      loaded.current = null
      setReady(false)
      setLoadedId(null)
      return
    }
    loaded.current = script.id
    setReady(false)
    setLoadedId(null)
    const next = {
      title: script.title,
      kind: script.kind,
      initVersionId: script.initVersionId || '',
      remark: script.remark,
      recordedAt: toDateTimeInput(script.recordedAt),
      content: '',
      share: scriptShare(script),
      shareDistrictIds: editorDistrictSelection(script, districts)
    }
    draft.current = next
    setTitle(next.title)
    setKind(next.kind)
    setInitVersionId(next.initVersionId)
    setRemark(next.remark)
    setRecordedAt(next.recordedAt)
    setShareDistrictIds(next.shareDistrictIds)
    setContent('')
    setSaveState('saved')
    let cancelled = false
    window.api
      .getScriptContent(script.id)
      .then((text) => {
        if (cancelled || loaded.current !== script.id) return
        const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
        draft.current.content = normalized
        setContent(normalized)
        setReady(true)
        setLoadedId(script.id)
      })
      .catch((err) => {
        if (cancelled || loaded.current !== script.id) return
        setReady(true)
        onToast(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [script?.id])

  useEffect(() => {
    localStorage.setItem(EDITOR_CHROME_KEY, chromeOpen ? '1' : '0')
  }, [chromeOpen])

  function schedule(patch: Partial<typeof draft.current>) {
    if (!script || !ready || script.archived) return
    draft.current = { ...draft.current, ...patch }
    setSaveState('dirty')
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      const snapshot = draft.current
      const id = script.id
      if (loaded.current !== id) return
      try {
        setSaveState('saving')
        await window.api.updateScript({
          id,
          title: snapshot.title,
          kind: snapshot.kind,
          remark: snapshot.remark,
          recordedAt: fromDateTimeInput(snapshot.recordedAt),
          share: snapshot.share,
          shareDistrictIds: snapshot.shareDistrictIds,
          initVersionId: snapshot.kind === 'init' ? snapshot.initVersionId || null : null
        })
        await window.api.saveScriptContent({ id, content: snapshot.content, encoding: script.encoding })
        if (loaded.current === id) setSaveState('saved')
        onRefresh()
      } catch (err) {
        if (loaded.current === id) setSaveState('dirty')
        onToast(errorMessage(err))
      }
    }, 450)
  }

  if (!script) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-sheet">
        <Empty
          title="选择或新建脚本"
          hint="每个脚本单独存成一个 .sql 文件。上线时再按库名合并导出。"
        />
      </div>
    )
  }

  const locked = Boolean(script.archived)
  const allDistrict = districts.find((item) => isAllDistrict(item))
  const districtText =
    allDistrict && shareDistrictIds.includes(allDistrict.id)
      ? '全部区县'
      : shareDistrictIds
          .map((id) => districts.find((item) => item.id === id)?.name)
          .filter(Boolean)
          .join('、') || '未选区县'

  function toggleChrome() {
    setChromeOpen((open) => !open)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-sheet">
      <div className="ed-head">
        <div className="ed-head-bar">
          {locked ? <LockIcon className="h-4 w-4 shrink-0" /> : null}
          <input
            className="ed-head-title"
            disabled={!ready || locked}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              schedule({ title: e.target.value })
            }}
          />
          <Segmented
            value={kind}
            disabled={!ready || locked}
            onChange={(value) => {
              setKind(value)
              const latest = sortInitVersions(initVersions)[0]?.id ?? ''
              const nextVersion = value === 'init' ? draft.current.initVersionId || latest : ''
              setInitVersionId(nextVersion)
              if (
                value === 'init' &&
                (!title.trim() || title === '未命名脚本' || isDatedDbTitle(title, dbName))
              ) {
                const nextTitle = nextDatedDbTitle(dbName, existingTitles)
                setTitle(nextTitle)
                schedule({ kind: value, title: nextTitle, initVersionId: nextVersion })
                return
              }
              schedule({ kind: value, initVersionId: nextVersion })
            }}
            options={[
              { value: 'incremental', label: '增量' },
              { value: 'init', label: '初始化' }
            ]}
          />
          {chromeOpen ? (
            <>
              <span className="ed-head-save">
                {locked ? '已归档' : saveState === 'saving' ? '保存中' : saveState === 'dirty' ? '未保存' : '已保存'}
              </span>
              <button
                className="btn-ghost shrink-0 text-clay"
                disabled={locked}
                onClick={async () => {
                  if (!confirm(`删除脚本「${script.title}」？`)) return
                  if (timer.current) window.clearTimeout(timer.current)
                  timer.current = null
                  const id = script.id
                  loaded.current = null
                  await window.api.deleteScript(id)
                  onDeleted(id)
                }}
              >
                删除
              </button>
            </>
          ) : (
            <span className="ed-head-dist" title={districtText}>
              {districtText}
            </span>
          )}
          <button
            className={`ed-head-toggle ${chromeOpen ? 'is-open' : ''}`}
            type="button"
            title={chromeOpen ? '收起编辑信息' : '展开编辑信息'}
            onClick={toggleChrome}
          >
            <ChevronIcon dir="down" />
          </button>
        </div>
        <div className={`ed-head-extra ${chromeOpen ? 'is-open' : ''}`} inert={!chromeOpen || undefined}>
          <div className="ed-head-extra-inner">
            <div className="flex min-w-0 flex-wrap items-center gap-3 border-b border-line px-5 py-3">
              {kind === 'init' ? (
                <label className="flex min-w-0 items-center gap-2 text-[12px] text-mute">
                  初始化版本
                  <InitVersionField
                    versions={initVersions}
                    value={initVersionId}
                    disabled={!ready || locked}
                    onChange={(id) => {
                      setInitVersionId(id)
                      schedule({ kind: 'init', initVersionId: id })
                    }}
                    onRefresh={onRefresh}
                    onToast={onToast}
                  />
                </label>
              ) : null}
              <label className="flex items-center gap-2 text-[12px] text-mute">
                记录时间
                <input
                  className="field w-auto py-1"
                  type="datetime-local"
                  value={recordedAt}
                  disabled={!ready || locked}
                  onChange={(e) => {
                    setRecordedAt(e.target.value)
                    schedule({ recordedAt: e.target.value })
                  }}
                />
              </label>
              <input
                className="field min-w-[160px] flex-1 py-1"
                placeholder="备注（可空）"
                disabled={!ready || locked}
                value={remark}
                onChange={(e) => {
                  setRemark(e.target.value)
                  schedule({ remark: e.target.value })
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5">
              <span className="text-[12px] text-mute">适用范围</span>
              <div className="flex flex-wrap gap-1.5">
                {districts.map((item) => {
                  const checked = shareDistrictIds.includes(item.id)
                  return (
                    <label
                      key={item.id}
                      className={`pill ${checked ? 'bg-accent text-white' : 'cursor-pointer bg-black/[0.04] text-ink hover:bg-black/[0.07]'}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        disabled={!ready || locked}
                        checked={checked}
                        onChange={() => {
                          if (checked) return
                          const next = toggleDistrictSelection(item.id, shareDistrictIds, districts, script.districtId)
                          setShareDistrictIds(next.selectedIds)
                          schedule({ share: next.share, shareDistrictIds: next.shareDistrictIds })
                        }}
                      />
                      {item.name}
                    </label>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      <SqlEditor
        value={content}
        disabled={!ready}
        readOnly={locked}
        placeholder={locked ? '该脚本已归档，右键脚本名称可解锁。' : '在此编写 SQL，关键字会按 Notepad++ 风格着色。'}
        encoding={script.encoding}
        systemId={script.systemId}
        currentId={script.id}
        reveal={
          loadedId === script.id && jump && jump.scriptId === script.id
            ? { start: jump.start, end: jump.end }
            : null
        }
        onRevealed={onJumpHandled}
        onOpenHit={onOpenHit}
        onEncoding={async (next, mode) => {
          try {
            if (typeof window.api.setScriptEncoding !== 'function') {
              onToast('请完全退出应用后重新启动，再设置编码')
              return
            }
            if (mode === 'reopen') {
              const text = await window.api.getScriptContent(script.id, next)
              await window.api.setScriptEncoding({ id: script.id, encoding: next })
              setContent(text)
              draft.current.content = text
              setSaveState('saved')
              onToast(`已按 ${encodingLabel(next)} 重新打开`)
              await onRefresh()
            } else {
              await window.api.setScriptEncoding({ id: script.id, encoding: next })
              await window.api.saveScriptContent({ id: script.id, content: draft.current.content, encoding: next })
              onToast('已转换编码并保存')
              await onRefresh()
            }
            onRefresh()
          } catch (err) {
            onToast(errorMessage(err))
          }
        }}
        onChange={(next) => {
          setContent(next)
          schedule({ content: next })
        }}
      />
    </div>
  )
}
