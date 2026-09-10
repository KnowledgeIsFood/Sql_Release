import { Fragment, useEffect, useMemo, useState } from 'react'
import type { AppState, Release } from '@shared/types'
import {
  MODE_LABEL,
  buildDistrictReleaseIndex,
  formatStamp,
  initVersionLabelById,
  previewSql,
  scriptAppliesToDistrict,
  shareLabel,
  sortDistricts
} from '@shared/release'
import { formatMonthDay, formatSlashDate } from '../lib/time'
import { useSqlColWidth } from '../lib/sqlColWidth'
import { HighlightedSql } from './HighlightedSql'
import { Segmented } from './ui'

type StatusFilter = 'all' | 'pending' | 'released'

interface LedgerRow {
  key: string
  scriptId?: string
  title: string
  recordedAt: string
  kind: string
  userName: string
  dbName: string
  shareText: string
  missing: boolean
  inSelected: boolean
  releasedByDistrict: Map<string, { releasedAt: string; releaseIds: string[] }>
}

export function HistoryDrawer({
  open,
  state,
  systemId,
  onClose,
  onToast,
  onRefresh
}: {
  open: boolean
  state: AppState
  systemId: string | null
  onClose: () => void
  onToast: (msg: string) => void
  onRefresh: () => void
}) {
  const [selectedReleaseId, setSelectedReleaseId] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [districtFilter, setDistrictFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [contents, setContents] = useState<Record<string, string>>({})
  const sqlCol = useSqlColWidth(open)

  const systemDistricts = useMemo(
    () => sortDistricts(state.districts.filter((item) => !systemId || item.systemId === systemId)),
    [state.districts, systemId]
  )
  const releases = useMemo(
    () =>
      state.releases.filter(
        (item) =>
          !systemId ||
          item.systemId === systemId ||
          item.systemIds?.includes(systemId) ||
          item.files.some((file) => file.systemId === systemId || file.scriptIds.some((id) => state.scripts.find((script) => script.id === id)?.systemId === systemId))
      ),
    [state.releases, state.scripts, systemId]
  )
  const districtIndex = useMemo(
    () => buildDistrictReleaseIndex(releases, state.users, state.districts),
    [releases, state.users, state.districts]
  )
  const selected = releases.find((item) => item.id === selectedReleaseId) ?? null
  const selectedByScript = useMemo(() => {
    const map = new Map<string, Set<string>>()
    if (!selected) return map
    const userMap = new Map(state.users.map((item) => [item.id, item]))
    const nameToId = new Map(state.districts.map((item) => [item.name, item.id]))
    for (const file of selected.files) {
      const districtId = file.districtId || userMap.get(file.userId)?.districtId || nameToId.get(file.districtName)
      if (!districtId) continue
      for (const scriptId of file.scriptIds) {
        const set = map.get(scriptId) ?? new Set<string>()
        set.add(districtId)
        map.set(scriptId, set)
      }
    }
    return map
  }, [selected, state.users, state.districts])
  const selectedDistrictIds = useMemo(() => {
    const set = new Set<string>()
    for (const ids of selectedByScript.values()) {
      for (const id of ids) set.add(id)
    }
    return set
  }, [selectedByScript])

  useEffect(() => {
    if (!open) return
    if (selectedReleaseId && releases.some((item) => item.id === selectedReleaseId)) return
    setSelectedReleaseId(releases[0]?.id ?? null)
  }, [open, releases, selectedReleaseId])

  useEffect(() => {
    if (districtFilter !== 'all' && !systemDistricts.some((item) => item.id === districtFilter)) {
      setDistrictFilter('all')
    }
  }, [systemDistricts, districtFilter])

  const allRows = useMemo(() => {
    const users = new Map(state.users.map((item) => [item.id, item]))
    const systems = new Map(state.systems.map((item) => [item.id, item]))
    const selectedIds = new Set(selected?.files.flatMap((file) => file.scriptIds) ?? [])
    const list: LedgerRow[] = []

    for (const script of state.scripts) {
      if (systemId && script.systemId !== systemId) continue
      if (districtFilter !== 'all' && !scriptAppliesToDistrict(script, districtFilter)) continue
      const user = users.get(script.userId)
      const sys = systems.get(script.systemId)
      list.push({
        key: script.id,
        scriptId: script.id,
        title: script.title,
        recordedAt: script.recordedAt,
        kind: script.kind === 'init' ? '初始化' : '增量',
        userName: user?.name ?? '',
        dbName: sys?.dbName || user?.dbName || '',
        shareText: shareLabel(script, systemDistricts),
        missing: false,
        inSelected: selectedIds.has(script.id),
        releasedByDistrict: districtIndex.get(script.id) ?? new Map()
      })
    }

    if (selected) {
      selected.files.forEach((file) => {
        file.scriptIds.forEach((scriptId, i) => {
          if (list.some((row) => row.scriptId === scriptId)) return
          if (state.scripts.some((item) => item.id === scriptId)) return
          list.push({
            key: `missing-${selected.id}-${scriptId}-${i}`,
            scriptId,
            title: file.scriptTitles[i] || '未命名脚本',
            recordedAt: selected.releasedAt,
            kind: '增量',
            userName: file.userName,
            dbName: file.dbName,
            shareText: file.districtName,
            missing: true,
            inSelected: true,
            releasedByDistrict: districtIndex.get(scriptId) ?? new Map()
          })
        })
      })
    }

    return list.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.title.localeCompare(b.title, 'zh'))
  }, [state, systemId, selected, districtIndex, districtFilter, systemDistricts])

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return allRows.filter((row) => {
      const releasedHere =
        districtFilter === 'all'
          ? row.releasedByDistrict.size > 0
          : row.releasedByDistrict.has(districtFilter)
      if (statusFilter === 'released' && !releasedHere) return false
      if (statusFilter === 'pending' && releasedHere) return false
      if (!keyword) return true
      return (
        row.title.toLowerCase().includes(keyword) ||
        row.userName.toLowerCase().includes(keyword) ||
        row.dbName.toLowerCase().includes(keyword) ||
        row.shareText.toLowerCase().includes(keyword) ||
        (contents[row.scriptId ?? ''] ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [allRows, statusFilter, districtFilter, query, contents])

  const releasedCount = allRows.filter((row) =>
    districtFilter === 'all' ? row.releasedByDistrict.size > 0 : row.releasedByDistrict.has(districtFilter)
  ).length
  const pendingCount = allRows.length - releasedCount
  const colCount = 5 + systemDistricts.length
  const ledgerWidth = 108 + 200 + sqlCol.width + 120 + systemDistricts.length * 96

  const contentStamp = useMemo(
    () =>
      state.scripts
        .map((item) => `${item.id}:${item.updatedAt}`)
        .sort()
        .join('|'),
    [state.scripts]
  )

  useEffect(() => {
    if (!open) return
    const ids = [
      ...new Set(allRows.filter((row) => row.scriptId && !row.missing).map((row) => row.scriptId as string))
    ]
    if (!ids.length) {
      setContents({})
      return
    }
    let cancelled = false
    Promise.all(
      ids.map(async (id) => {
        try {
          const text = await window.api.getScriptContent(id)
          return [id, text] as const
        } catch {
          return [id, ''] as const
        }
      })
    ).then((pairs) => {
      if (cancelled) return
      const next: Record<string, string> = {}
      for (const [id, text] of pairs) next[id] = text
      setContents(next)
    })
    return () => {
      cancelled = true
    }
  }, [open, contentStamp, allRows])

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
    const timer = window.setTimeout(() => setShown(false), 560)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!shown) return null

  async function openFolder(item: Release) {
    await window.api.openPath(item.exportPath)
  }

  async function remove(item: Release) {
    if (!confirm(`删除上线履历「${item.name}」？导出文件不会被删除。`)) return
    await window.api.deleteRelease(item.id)
    if (selectedReleaseId === item.id) setSelectedReleaseId(null)
    onToast('已删除记录')
    onRefresh()
  }

  return (
    <div className={`drawer-root ${entered ? 'is-open' : ''} ${shown && !open ? 'is-closing' : ''}`}>
      <button className="drawer-mask" onClick={onClose} aria-label="关闭" />
      <aside className="drawer-panel flex h-full w-[min(1280px,96vw)] flex-col border-l border-line bg-sheet shadow-card">
        <div className="flex items-start justify-between gap-4 px-6 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="font-serif text-[22px]">上线履历</h2>
            <p className="mt-1 text-[12px] text-mute">
              点选批次后，本次导出的区县格子会加深高亮，并标出上线日期。绿色浅底表示此前已在其他批次上过。
            </p>
          </div>
          <button className="btn-ghost shrink-0" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto border-b border-line px-6 pb-4">
          {releases.map((item) => {
            const count = item.files.reduce((sum, file) => sum + file.scriptIds.length, 0)
            const active = item.id === selectedReleaseId
            return (
              <button
                key={item.id}
                className={`min-w-[220px] shrink-0 rounded-xl border px-3 py-3 text-left ${
                  active ? 'border-accent bg-white shadow-sm' : 'border-line bg-white/60 hover:bg-white'
                }`}
                onClick={() => {
                  setSelectedReleaseId(item.id)
                  setExpandedId(null)
                }}
              >
                <div className="truncate text-[13px] font-medium">{item.name}</div>
                <div className="mt-1 text-[11px] text-mute">
                  {item.mode === 'init'
                    ? `初始化 ${initVersionLabelById(state.initVersions, item.initVersionId) || item.initVersionName || ''}`
                    : MODE_LABEL[item.mode]}{' '}
                  · {formatStamp(item.releasedAt, 'display')} · {count} 条
                </div>
                <div className="mt-1 truncate text-[11px] text-accent">
                  {item.mode === 'init'
                    ? item.files.map((file) => file.systemName || file.dbName).filter(Boolean).join('、') || '跨系统初始化'
                    : [...new Set(item.files.map((file) => file.districtName).filter(Boolean))].join('、') || '区县未记录'}
                </div>
              </button>
            )
          })}
          {releases.length === 0 ? (
            <p className="py-3 text-[13px] text-mute">还没有上线记录。先在主界面点「上线」导出一次。</p>
          ) : null}
        </div>

        {selected ? (
          <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-3">
            <div className="min-w-0">
              <div className="truncate text-[14px] font-medium">{selected.name}</div>
              <div className="mt-0.5 text-[12px] text-mute">
                {selected.systemName} · {MODE_LABEL[selected.mode]} · {formatStamp(selected.releasedAt, 'display')}
                {selected.rangeFrom && selected.rangeTo ? ` · ${selected.rangeFrom} ~ ${selected.rangeTo}` : ''}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button className="btn-line" onClick={() => openFolder(selected)}>
                打开目录
              </button>
              <button className="btn-ghost" onClick={() => remove(selected)}>
                删除记录
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 px-6 py-3">
          <select className="field w-auto py-1.5" value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)}>
            <option value="all">全部区县</option>
            {systemDistricts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <Segmented
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: `全部 ${allRows.length}` },
              { value: 'released', label: `已上线 ${releasedCount}` },
              { value: 'pending', label: `未上线 ${pendingCount}` }
            ]}
          />
          <input
            className="field max-w-[260px] py-1.5"
            placeholder="搜索标题 / SQL / 库名"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 pb-6">
          <table
            className="ledger"
            style={{ width: ledgerWidth, ['--sql-col-w' as string]: `${sqlCol.width}px` }}
          >
            <thead>
              <tr>
                <th className="col-date">修改日期</th>
                <th className="col-title">标题</th>
                <th className="col-sql">
                  修改内容
                  <span className="col-resizer" onPointerDown={sqlCol.startResize} title="拖动调整宽度" />
                </th>
                <th className="col-db">库名</th>
                {systemDistricts.map((item) => (
                  <th key={item.id} className={`cell-dist ${selectedDistrictIds.has(item.id) ? 'is-batch' : ''}`}>
                    {item.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const sql = row.scriptId ? contents[row.scriptId] : undefined
                const isOpen = expandedId === row.key
                return (
                  <Fragment key={row.key}>
                    <tr className={isOpen ? 'is-open' : ''} onClick={() => setExpandedId(isOpen ? null : row.key)}>
                      <td className="col-date">{formatSlashDate(row.recordedAt)}</td>
                      <td className="col-title">
                        <div className="font-medium">
                          {row.title}
                          {row.inSelected ? <span className="ml-1 text-[10px] text-accent">本批次</span> : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-mute">
                          {row.kind} · {row.shareText}
                          {row.missing ? ' · 脚本已删除' : ''}
                        </div>
                      </td>
                      <td className="col-sql">
                        <pre className="ledger-sql">
                          {row.missing
                            ? '脚本已删除，无法查看原文。'
                            : sql === undefined
                              ? '读取中…'
                              : previewSql(sql || '', 4)}
                        </pre>
                      </td>
                      <td className="col-db">
                        <div className="font-mono text-[12px]">{row.dbName || '-'}</div>
                      </td>
                      {systemDistricts.map((item) => {
                        const record = row.releasedByDistrict.get(item.id)
                        const inBatch = Boolean(row.scriptId && selectedByScript.get(row.scriptId)?.has(item.id))
                        const on = Boolean(record) || inBatch
                        const at = inBatch && selected ? selected.releasedAt : record?.releasedAt
                        return (
                          <td
                            key={item.id}
                            className={`cell-dist ${on ? 'cell-on' : 'cell-off'} ${inBatch ? 'is-batch' : ''}`}
                            title={
                              on && at
                                ? `${inBatch ? '本批次上线' : '已上线'} ${formatSlashDate(at)}`
                                : undefined
                            }
                          >
                            {on ? (
                              <>
                                <span>已上线</span>
                                {at ? <small>{formatMonthDay(at)}</small> : null}
                              </>
                            ) : null}
                          </td>
                        )
                      })}
                    </tr>
                    {isOpen ? (
                      <tr className="ledger-detail" key={`${row.key}-detail`}>
                        <td colSpan={colCount}>
                          <HighlightedSql value={row.missing ? '' : sql || ''} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                )
              })}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(colCount, 1)} className="py-10 text-center text-mute">
                    当前筛选下没有脚本。
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </aside>
    </div>
  )
}
