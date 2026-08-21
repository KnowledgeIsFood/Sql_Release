import { Fragment, useEffect, useMemo, useState } from 'react'
import type { AppState, Release } from '@shared/types'
import { MODE_LABEL, buildScriptReleaseIndex, formatStamp } from '@shared/release'
import { sqlClass, tokenizeSql } from '../lib/sqlHighlight'
import { formatSlashDate } from '../lib/time'
import { Segmented } from './ui'

type Filter = 'all' | 'pending' | 'released'

interface LedgerRow {
  key: string
  scriptId?: string
  title: string
  recordedAt: string
  kind: string
  districtName: string
  userName: string
  dbName: string
  fileName: string
  released: boolean
  missing: boolean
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
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [contents, setContents] = useState<Record<string, string>>({})

  const releases = useMemo(
    () => state.releases.filter((item) => !systemId || item.systemId === systemId),
    [state.releases, systemId]
  )
  const index = useMemo(() => buildScriptReleaseIndex(releases), [releases])
  const selected = releases.find((item) => item.id === selectedReleaseId) ?? null

  useEffect(() => {
    if (!open) return
    if (selectedReleaseId && releases.some((item) => item.id === selectedReleaseId)) return
    setSelectedReleaseId(releases[0]?.id ?? null)
  }, [open, releases, selectedReleaseId])

  const allRows = useMemo(() => {
    const users = new Map(state.users.map((item) => [item.id, item]))
    const districts = new Map(state.districts.map((item) => [item.id, item]))
    const list: LedgerRow[] = []

    if (selected) {
      for (const file of selected.files) {
        file.scriptIds.forEach((scriptId, i) => {
          const script = state.scripts.find((item) => item.id === scriptId)
          const user = script ? users.get(script.userId) : undefined
          const district = script ? districts.get(script.districtId) : undefined
          list.push({
            key: `${selected.id}-${scriptId}-${i}`,
            scriptId,
            title: file.scriptTitles[i] || script?.title || '未命名脚本',
            recordedAt: script?.recordedAt || selected.releasedAt,
            kind: script?.kind === 'init' ? '初始化' : '增量',
            districtName: district?.name || file.districtName,
            userName: user?.name || file.userName,
            dbName: user?.dbName || file.dbName,
            fileName: file.fileName,
            released: true,
            missing: !script
          })
        })
      }

      const included = new Set(list.map((row) => row.scriptId).filter(Boolean) as string[])
      for (const script of state.scripts) {
        if (systemId && script.systemId !== systemId) continue
        if (selected.districtId && script.districtId !== selected.districtId) continue
        if (included.has(script.id)) continue
        const user = users.get(script.userId)
        const district = districts.get(script.districtId)
        list.push({
          key: `pending-${script.id}`,
          scriptId: script.id,
          title: script.title,
          recordedAt: script.recordedAt,
          kind: script.kind === 'init' ? '初始化' : '增量',
          districtName: district?.name ?? '',
          userName: user?.name ?? '',
          dbName: user?.dbName ?? '',
          fileName: '',
          released: false,
          missing: false
        })
      }
    } else {
      for (const script of state.scripts) {
        if (systemId && script.systemId !== systemId) continue
        const user = users.get(script.userId)
        const district = districts.get(script.districtId)
        list.push({
          key: script.id,
          scriptId: script.id,
          title: script.title,
          recordedAt: script.recordedAt,
          kind: script.kind === 'init' ? '初始化' : '增量',
          districtName: district?.name ?? '',
          userName: user?.name ?? '',
          dbName: user?.dbName ?? '',
          fileName: '',
          released: index.has(script.id),
          missing: false
        })
      }
    }

    return list.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.title.localeCompare(b.title, 'zh'))
  }, [state, systemId, selected, index])

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return allRows.filter((row) => {
      if (filter === 'released' && !row.released) return false
      if (filter === 'pending' && row.released) return false
      if (!keyword) return true
      return (
        row.title.toLowerCase().includes(keyword) ||
        row.userName.toLowerCase().includes(keyword) ||
        row.dbName.toLowerCase().includes(keyword) ||
        row.districtName.toLowerCase().includes(keyword) ||
        (contents[row.scriptId ?? ''] ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [allRows, filter, query, contents])

  const releasedCount = allRows.filter((row) => row.released).length
  const pendingCount = allRows.filter((row) => !row.released).length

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
    const ids = [...new Set(allRows.map((row) => row.scriptId).filter(Boolean) as string[])]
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

  if (!open) return null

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
    <div className="fixed inset-0 z-40 flex justify-end">
      <button className="h-full flex-1 bg-[#1c1b18]/25" onClick={onClose} aria-label="关闭" />
      <aside className="flex h-full w-[min(1180px,96vw)] flex-col border-l border-line bg-sheet shadow-card">
        <div className="flex items-start justify-between px-6 pb-3 pt-5">
          <div>
            <h2 className="font-serif text-[22px]">上线履历</h2>
            <p className="mt-1 text-[12px] text-mute">点选一条上线记录，下方表格列出 SQL 详情，绿色格子表示已上线。</p>
          </div>
          <button className="btn-ghost" onClick={onClose}>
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
                  {MODE_LABEL[item.mode]} · {formatStamp(item.releasedAt, 'display')} · {count} 条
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

        <div className="flex items-center gap-3 px-6 py-3">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `全部 ${allRows.length}` },
              { value: 'released', label: `已上线 ${releasedCount}` },
              { value: 'pending', label: `未上线 ${pendingCount}` }
            ]}
          />
          <input
            className="field max-w-[260px] py-1.5"
            placeholder="搜索标题 / SQL / 用户"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 pb-6">
          <table className="ledger">
            <thead>
              <tr>
                <th className="w-[108px]">修改日期</th>
                <th className="w-[220px]">标题</th>
                <th>修改内容</th>
                <th className="w-[100px]">区县</th>
                <th className="w-[120px]">用户 / 库</th>
                <th className="w-[88px]">已上线</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const sql = row.scriptId ? contents[row.scriptId] : undefined
                const isOpen = expandedId === row.key
                return (
                  <Fragment key={row.key}>
                    <tr
                      className={isOpen ? 'is-open' : ''}
                      onClick={() => setExpandedId(isOpen ? null : row.key)}
                    >
                      <td>{formatSlashDate(row.recordedAt)}</td>
                      <td>
                        <div className="font-medium">{row.title}</div>
                        <div className="mt-0.5 text-[11px] text-mute">
                          {row.kind}
                          {row.fileName ? ` · ${row.fileName}` : ''}
                          {row.missing ? ' · 脚本已删除' : ''}
                        </div>
                      </td>
                      <td>
                        <pre className={`ledger-sql ${isOpen ? 'is-open' : ''}`}>
                          {row.missing ? '脚本已删除，无法查看原文。' : sql === undefined ? '读取中…' : sql || '（空脚本）'}
                        </pre>
                      </td>
                      <td>{row.districtName || '-'}</td>
                      <td>
                        <div>{row.userName || '-'}</div>
                        <div className="font-mono text-[11px] text-mute">{row.dbName}</div>
                      </td>
                      <td className={row.released ? 'cell-on' : 'cell-off'}>{row.released ? '已上线' : ''}</td>
                    </tr>
                    {isOpen ? (
                      <tr className="ledger-detail" key={`${row.key}-detail`}>
                        <td colSpan={6}>
                          <div className="mb-2 text-[12px] text-mute">SQL 详情 · 再次点击该行可收起</div>
                          <HighlightedSql value={row.missing ? '' : sql || ''} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                )
              })}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-mute">
                    {selected ? '该记录下没有脚本。' : '请先选择一条上线记录。'}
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

function HighlightedSql({ value }: { value: string }) {
  if (!value) return <p className="text-[12px] text-mute">没有可显示的 SQL。</p>
  return (
    <pre className="sql-static">
      {tokenizeSql(value).map((token, index) => (
        <span key={index} className={sqlClass(token.type)}>
          {token.value}
        </span>
      ))}
    </pre>
  )
}
