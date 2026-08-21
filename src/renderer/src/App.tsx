import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppConfig, AppState, District, Script, ScriptKind, ScriptShare } from '@shared/types'
import { ContextItem, ContextMenu } from './components/ContextMenu'
import { HistoryDrawer } from './components/HistoryDrawer'
import { ReleaseDialog } from './components/ReleaseDialog'
import { SettingsDialog } from './components/SettingsDialog'
import { SqlEditor } from './components/SqlEditor'
import { Empty, LockIcon, Modal, Segmented, Toast } from './components/ui'
import { errorMessage, formatShort, fromDateTimeInput, toDateTimeInput } from './lib/time'
import {
  buildScriptReleaseIndex,
  isAllDistrict,
  resolveUserForDistrict,
  scriptAppliesToDistrict,
  scriptShare,
  selectedShareDistrictIds,
  shareLabel,
  sortDistricts
} from '@shared/release'

const EMPTY: AppState = { systems: [], districts: [], users: [], scripts: [], releases: [] }

type Dialog =
  | { type: 'system' }
  | { type: 'district' }
  | { type: 'user' }
  | { type: 'rename-system' }
  | { type: 'rename-district' }
  | { type: 'rename-user' }
  | null

export default function App() {
  const [state, setState] = useState<AppState>(EMPTY)
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [systemId, setSystemId] = useState<string | null>(null)
  const [districtId, setDistrictId] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [scriptId, setScriptId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [releaseOpen, setReleaseOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [systemMenu, setSystemMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [scriptMenu, setScriptMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [form, setForm] = useState({ name: '', extra: '', remark: '' })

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
  const users = useMemo(
    () => state.users.filter((u) => u.systemId === systemId && (!districtId || u.districtId === districtId)),
    [state.users, systemId, districtId]
  )

  useEffect(() => {
    if (!districtId && districts[0]) setDistrictId(districts[0].id)
    if (districtId && !districts.some((d) => d.id === districtId)) {
      setDistrictId(districts[0]?.id ?? null)
    }
  }, [districts, districtId])

  useEffect(() => {
    if (!userId && users[0]) setUserId(users[0].id)
    if (userId && !users.some((u) => u.id === userId)) setUserId(users[0]?.id ?? null)
  }, [users, userId])

  const scripts = useMemo(() => {
    return state.scripts
      .filter((s) => s.systemId === systemId)
      .filter((s) => !districtId || scriptAppliesToDistrict(s, districtId))
      .filter((s) => {
        if (!userId) return true
        if (s.userId === userId) return true
        if (!districtId) return false
        return resolveUserForDistrict(s, districtId, state.users)?.id === userId
      })
      .filter((s) => !query || s.title.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  }, [state.scripts, state.users, systemId, districtId, userId, query])

  const releasedIndex = useMemo(
    () => buildScriptReleaseIndex(state.releases.filter((item) => !systemId || item.systemId === systemId)),
    [state.releases, systemId]
  )

  useEffect(() => {
    if (scriptId && !scripts.some((s) => s.id === scriptId)) setScriptId(scripts[0]?.id ?? null)
    if (!scriptId && scripts[0]) setScriptId(scripts[0].id)
  }, [scripts, scriptId])

  const system = state.systems.find((s) => s.id === systemId) ?? null
  const district = districts.find((d) => d.id === districtId) ?? null
  const user = users.find((u) => u.id === userId) ?? null
  const script = state.scripts.find((s) => s.id === scriptId) ?? null

  function openDialog(type: Exclude<Dialog, null>['type'], seed?: { name?: string; extra?: string; remark?: string }) {
    setForm({ name: seed?.name ?? '', extra: seed?.extra ?? '', remark: seed?.remark ?? '' })
    setDialog({ type })
  }

  async function submitDialog() {
    try {
      if (!dialog) return
      if (dialog.type === 'system') await window.api.createSystem({ name: form.name, remark: form.remark })
      if (dialog.type === 'rename-system' && system) {
        await window.api.updateSystem({ id: system.id, name: form.name, remark: form.remark })
      }
      if (dialog.type === 'district' && systemId) {
        await window.api.createDistrict({ systemId, name: form.name, code: form.extra })
      }
      if (dialog.type === 'rename-district' && district) {
        await window.api.updateDistrict({ id: district.id, name: form.name, code: form.extra })
      }
      if (dialog.type === 'user' && systemId && districtId) {
        await window.api.createUser({
          systemId,
          districtId,
          name: form.name,
          dbName: form.extra,
          remark: form.remark
        })
      }
      if (dialog.type === 'rename-user' && user) {
        await window.api.updateUser({ id: user.id, name: form.name, dbName: form.extra, remark: form.remark })
      }
      const next = await refresh()
      if (dialog.type === 'system') setSystemId(next.systems[next.systems.length - 1]?.id ?? null)
      if (dialog.type === 'district') setDistrictId(next.districts[next.districts.length - 1]?.id ?? null)
      if (dialog.type === 'user') setUserId(next.users[next.users.length - 1]?.id ?? null)
      setDialog(null)
    } catch (err) {
      showToast(errorMessage(err))
    }
  }

  async function addScript() {
    if (!user) {
      showToast('请先选择用户')
      return
    }
    try {
      const created = await window.api.createScript({
        userId: user.id,
        title: '未命名脚本',
        kind: 'incremental',
        content: ''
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
    setUserId(null)
    setScriptId(null)
  }

  const dialogMeta = dialogTitle(dialog)

  return (
    <div className="flex h-full bg-paper text-ink">
      <aside className="flex w-[240px] shrink-0 flex-col border-r border-line bg-[#efeae0]">
        <div className="px-5 pb-4 pt-6">
          <div className="font-mono text-[11px] tracking-[0.18em] text-accent">SQL RELEASE</div>
          <h1 className="mt-1 font-serif text-[26px] leading-none">上线簿</h1>
          <p className="mt-2 text-[12px] leading-5 text-mute">分系统记录脚本，上线时按用户合并导出。</p>
        </div>
        <div className="flex items-center justify-between px-5 pb-2">
          <span className="text-[12px] text-mute">系统</span>
          <button className="btn-ghost px-2 py-0.5 text-[12px]" onClick={() => openDialog('system')}>
            新建
          </button>
        </div>
        <nav className="min-h-0 flex-1 overflow-auto px-3 pb-3">
          {state.systems.map((item) => {
            const count = state.scripts.filter((s) => s.systemId === item.id).length
            const districtCount = state.districts.filter((d) => d.systemId === item.id).length
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSystemId(item.id)
                  setDistrictId(null)
                  setUserId(null)
                  setScriptId(null)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setSystemMenu({ x: e.clientX, y: e.clientY, id: item.id })
                }}
                className={`mb-1 w-full rounded-xl px-3 py-2.5 text-left ${
                  item.id === systemId ? 'bg-white shadow-sm' : 'hover:bg-white/50'
                }`}
                title="右键可重命名或删除"
              >
                <div className="truncate text-[13px] font-medium">{item.name}</div>
                <div className="mt-0.5 text-[11px] text-mute">
                  {districtCount} 区县 · {count} 脚本
                </div>
              </button>
            )
          })}
          {state.systems.length === 0 ? <p className="px-2 pt-6 text-[12px] text-mute">从左侧新建一个系统开始。</p> : null}
        </nav>
        <div className="space-y-2 border-t border-line/80 p-4">
          <button className="btn-ghost w-full justify-start px-2" onClick={() => setHistoryOpen(true)}>
            上线履历
          </button>
          <button className="btn-ghost w-full justify-start px-2 text-left" onClick={() => setSettingsOpen(true)}>
            设置
          </button>
          <p className="truncate px-2 text-[11px] text-mute" title={config?.dataDir}>
            {config?.dataDir}
          </p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {!system ? (
          <Empty
            title="还没有系统"
            hint="先创建一个系统，再按区县、用户收录 SQL。所有数据都在本机，可随时备份数据目录。"
            action={
              <button className="btn-primary" onClick={() => openDialog('system')}>
                创建系统
              </button>
            }
          />
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-line px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-1.5">
                  {districts.map((item) => (
                    <button
                      key={item.id}
                      className={`pill ${item.id === districtId ? 'bg-accent text-white' : 'bg-black/[0.04] text-ink hover:bg-black/[0.07]'}`}
                      onClick={() => {
                        setDistrictId(item.id)
                        setUserId(null)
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
              <Empty
                title="先建立区县"
                hint="每个系统按区县分开管理。可以建「全市」或具体县区。"
                action={
                  <button className="btn-primary" onClick={() => openDialog('district')}>
                    新建区县
                  </button>
                }
              />
            ) : (
              <section className="flex min-h-0 flex-1">
                <div className="flex w-[300px] shrink-0 flex-col border-r border-line">
                  <div className="border-b border-line px-4 py-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[12px] text-mute">用户 / 库</span>
                      <button className="btn-ghost px-2 py-0.5 text-[12px]" onClick={() => openDialog('user')}>
                        新建
                      </button>
                    </div>
                    <div className="flex flex-col gap-1">
                      {users.map((item) => (
                        <button
                          key={item.id}
                          className={`rounded-lg px-2.5 py-2 text-left ${item.id === userId ? 'bg-accent-soft' : 'hover:bg-black/[0.03]'}`}
                          onClick={() => {
                            setUserId(item.id)
                            setScriptId(null)
                          }}
                          onDoubleClick={() =>
                            openDialog('rename-user', { name: item.name, extra: item.dbName, remark: item.remark })
                          }
                          title="双击编辑"
                        >
                          <div className="truncate text-[13px]">{item.name}</div>
                          <div className="truncate font-mono text-[11px] text-mute">{item.dbName}</div>
                        </button>
                      ))}
                      {users.length === 0 ? <p className="px-1 py-2 text-[12px] text-mute">该区县还没有用户。</p> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 border-b border-line px-4 py-2">
                    <input
                      className="field py-1.5"
                      placeholder="搜索脚本"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto p-2">
                    {scripts.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setScriptId(item.id)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setScriptId(item.id)
                          setScriptMenu({ x: e.clientX, y: e.clientY, id: item.id })
                        }}
                        className={`mb-1 w-full rounded-lg px-3 py-2.5 text-left ${
                          item.id === scriptId ? 'bg-white shadow-sm' : 'hover:bg-white/60'
                        }`}
                        title="右键可归档或解锁"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {item.archived ? <LockIcon /> : null}
                            <span className={`truncate text-[13px] ${item.archived ? 'text-mute' : ''}`}>{item.title}</span>
                          </span>
                          <span
                            className={`shrink-0 text-[10px] ${item.kind === 'init' ? 'text-clay' : 'text-accent'}`}
                          >
                            {item.kind === 'init' ? '初始化' : '增量'}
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
                    ))}
                    {user && scripts.length === 0 ? (
                      <p className="px-2 py-6 text-center text-[12px] text-mute">还没有脚本，可以新建或导入。</p>
                    ) : null}
                  </div>
                  <div className="flex gap-2 border-t border-line p-3">
                    <button className="btn-primary flex-1" onClick={addScript} disabled={!user}>
                      新建脚本
                    </button>
                    <button
                      className="btn-line"
                      disabled={!user}
                      onClick={async () => {
                        if (!user) return
                        const imported = await window.api.importScripts(user.id)
                        await refresh()
                        if (imported[0]) setScriptId(imported[0].id)
                        if (imported.length) showToast(`已导入 ${imported.length} 个文件`)
                      }}
                    >
                      导入
                    </button>
                  </div>
                </div>
                <Editor
                  script={script}
                  districts={districts}
                  onToast={showToast}
                  onRefresh={refresh}
                  onDeleted={() => {
                    setScriptId(null)
                    refresh()
                  }}
                />
              </section>
            )}
          </>
        )}
      </main>

      <Modal open={Boolean(dialog)} title={dialogMeta.title} subtitle={dialogMeta.subtitle} onClose={() => setDialog(null)}>
        <div className="space-y-3">
          <label>
            <span className="label">{dialogMeta.nameLabel}</span>
            <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </label>
          {dialogMeta.extraLabel ? (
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
            {dialog?.type === 'rename-user' && user ? (
              <button
                className="btn-ghost text-clay"
                onClick={async () => {
                  try {
                    await window.api.deleteUser(user.id)
                    setDialog(null)
                    await refresh()
                  } catch (err) {
                    showToast(errorMessage(err))
                  }
                }}
              >
                删除用户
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
          districtName={district?.name ?? ''}
          onClose={() => setReleaseOpen(false)}
          onDone={refresh}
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
        onClose={() => setSettingsOpen(false)}
        onChanged={afterDataDirChange}
        onToast={showToast}
      />
      {systemMenu ? (
        <ContextMenu x={systemMenu.x} y={systemMenu.y} onClose={() => setSystemMenu(null)}>
          <ContextItem
            label="重命名"
            onClick={() => {
              const item = state.systems.find((s) => s.id === systemMenu.id)
              setSystemMenu(null)
              if (item) openDialog('rename-system', { name: item.name, remark: item.remark })
            }}
          />
          <ContextItem
            label="删除系统"
            danger
            onClick={async () => {
              const item = state.systems.find((s) => s.id === systemMenu.id)
              setSystemMenu(null)
              if (!item) return
              if (!confirm(`删除系统「${item.name}」及其全部区县、用户、脚本？`)) return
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
      <Toast message={toast} />
    </div>
  )
}

function dialogTitle(dialog: Dialog) {
  switch (dialog?.type) {
    case 'system':
      return { title: '新建系统', subtitle: '例如：政务服务、财政一体化', nameLabel: '系统名称', extraLabel: '', remark: true }
    case 'rename-system':
      return { title: '重命名系统', nameLabel: '系统名称', extraLabel: '', remark: true }
    case 'district':
      return { title: '新建区县', nameLabel: '区县名称', extraLabel: '编码（可空）', remark: false }
    case 'rename-district':
      return { title: '区县设置', nameLabel: '区县名称', extraLabel: '编码', remark: false }
    case 'user':
      return {
        title: '新建用户',
        subtitle: '导出时按用户合并，文件名使用库名和上线日期。',
        nameLabel: '用户名称',
        extraLabel: '库名',
        remark: true
      }
    case 'rename-user':
      return { title: '用户设置', nameLabel: '用户名称', extraLabel: '库名', remark: true }
    default:
      return { title: '', nameLabel: '', extraLabel: '', remark: false }
  }
}

function Editor({
  script,
  districts,
  onToast,
  onRefresh,
  onDeleted
}: {
  script: Script | null
  districts: District[]
  onToast: (msg: string) => void
  onRefresh: () => void
  onDeleted: () => void
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<ScriptKind>('incremental')
  const [remark, setRemark] = useState('')
  const [recordedAt, setRecordedAt] = useState('')
  const [content, setContent] = useState('')
  const [share, setShare] = useState<ScriptShare>('current')
  const [shareDistrictIds, setShareDistrictIds] = useState<string[]>([])
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved')
  const timer = useRef<number | null>(null)
  const loaded = useRef<string | null>(null)
  const draft = useRef({
    title: '',
    kind: 'incremental' as ScriptKind,
    remark: '',
    recordedAt: '',
    content: '',
    share: 'current' as ScriptShare,
    shareDistrictIds: [] as string[]
  })
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!script) {
      loaded.current = null
      setReady(false)
      return
    }
    loaded.current = script.id
    setReady(false)
    const next = {
      title: script.title,
      kind: script.kind,
      remark: script.remark,
      recordedAt: toDateTimeInput(script.recordedAt),
      content: '',
      share: scriptShare(script),
      shareDistrictIds: selectedShareDistrictIds(script)
    }
    draft.current = next
    setTitle(next.title)
    setKind(next.kind)
    setRemark(next.remark)
    setRecordedAt(next.recordedAt)
    setShare(next.share)
    setShareDistrictIds(next.shareDistrictIds)
    setContent('')
    setSaveState('saved')
    window.api.getScriptContent(script.id).then((text) => {
      if (loaded.current !== script.id) return
      draft.current.content = text
      setContent(text)
      setReady(true)
    })
  }, [script?.id])

  function schedule(patch: Partial<typeof draft.current>) {
    if (!script || !ready || script.archived) return
    draft.current = { ...draft.current, ...patch }
    setSaveState('dirty')
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      const snapshot = draft.current
      const id = script.id
      try {
        setSaveState('saving')
        await window.api.updateScript({
          id,
          title: snapshot.title,
          kind: snapshot.kind,
          remark: snapshot.remark,
          recordedAt: fromDateTimeInput(snapshot.recordedAt),
          share: snapshot.share,
          shareDistrictIds: snapshot.shareDistrictIds
        })
        await window.api.saveScriptContent({ id, content: snapshot.content })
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
      <Empty
        title="选择或新建脚本"
        hint="每个脚本单独存成一个 .sql 文件。上线时再按用户合并。"
      />
    )
  }

  const locked = Boolean(script.archived)

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-sheet">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3">
        {locked ? <LockIcon className="h-4 w-4" /> : null}
        <input
          className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none"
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
            schedule({ kind: value })
          }}
          options={[
            { value: 'incremental', label: '增量' },
            { value: 'init', label: '初始化' }
          ]}
        />
        <span className="w-14 text-right text-[11px] text-mute">
          {locked ? '已归档' : saveState === 'saving' ? '保存中' : saveState === 'dirty' ? '未保存' : '已保存'}
        </span>
        <button
          className="btn-ghost text-clay"
          disabled={locked}
          onClick={async () => {
            if (!confirm(`删除脚本「${script.title}」？`)) return
            await window.api.deleteScript(script.id)
            onDeleted()
          }}
        >
          删除
        </button>
      </div>
      <div className="flex gap-3 border-b border-line px-5 py-3">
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
          className="field flex-1 py-1"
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
        <Segmented
          value={share}
          disabled={!ready || locked}
          onChange={(value) => {
            const nextIds =
              value === 'selected' ? selectedShareDistrictIds({ ...script, share: value, shareDistrictIds }) : shareDistrictIds
            setShare(value)
            if (value === 'selected') setShareDistrictIds(nextIds)
            schedule({ share: value, shareDistrictIds: nextIds })
          }}
          options={[
            { value: 'current', label: '仅当前区县' },
            { value: 'all', label: '全部区县' },
            { value: 'selected', label: '指定区县' }
          ]}
        />
        {share === 'selected' ? (
          <div className="flex flex-wrap gap-1.5">
            {districts.map((item) => {
              const checked = shareDistrictIds.includes(item.id)
              return (
                <label
                  key={item.id}
                  className={`pill cursor-pointer ${checked ? 'bg-accent text-white' : 'bg-black/[0.04] text-ink'}`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    disabled={!ready || locked}
                    checked={checked}
                    onChange={() => {
                      const originId = script.districtId
                      let next = checked
                        ? shareDistrictIds.filter((id) => id !== item.id)
                        : [...shareDistrictIds, item.id]
                      if (!next.length) next = [originId]
                      setShareDistrictIds(next)
                      schedule({ shareDistrictIds: next })
                    }}
                  />
                  {item.name}
                </label>
              )
            })}
          </div>
        ) : (
          <span className="text-[12px] text-mute">{shareLabel({ ...script, share, shareDistrictIds }, districts)}</span>
        )}
      </div>
      <SqlEditor
        value={content}
        disabled={!ready}
        readOnly={locked}
        placeholder={locked ? '该脚本已归档，右键脚本名称可解锁。' : '在此编写 SQL，关键字会按 Notepad++ 风格着色。'}
        onChange={(next) => {
          setContent(next)
          schedule({ content: next })
        }}
      />
    </div>
  )
}
