import { Fragment, useEffect, useMemo, useState } from 'react'
import type { AppState, ReleaseMode, ReleaseParams, ReleasePreview } from '@shared/types'
import {
  MODE_LABEL,
  buildDistrictReleaseIndex,
  isAllDistrict,
  previewSql,
  releaseScopeDistrictId,
  selectScripts,
  shareLabel,
  scriptIsUnreleased,
  sortDistricts,
  systemDbName
} from '@shared/release'
import { daysAgoDate, errorMessage, formatShort, fromDateTimeInput, toDateTimeInput, todayDate } from '../lib/time'
import { HighlightedSql } from './HighlightedSql'
import { LockIcon, Modal } from './ui'

export function ReleaseDialog({
  open,
  state,
  systemId,
  systemName,
  districtId,
  onClose,
  onDone,
  onToast
}: {
  open: boolean
  state: AppState
  systemId: string
  systemName: string
  districtId: string | null
  onClose: () => void
  onDone: () => void
  onToast: (msg: string) => void
}) {
  const [name, setName] = useState('')
  const [mode, setMode] = useState<ReleaseMode>('range')
  const [scopeId, setScopeId] = useState(districtId ?? '')
  const [rangeFrom, setRangeFrom] = useState(daysAgoDate(30))
  const [rangeTo, setRangeTo] = useState(todayDate())
  const [releasedAt, setReleasedAt] = useState(toDateTimeInput(new Date().toISOString()))
  const [exportPath, setExportPath] = useState('')
  const [remark, setRemark] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [preview, setPreview] = useState<ReleasePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [contents, setContents] = useState<Record<string, string>>({})
  const [detailId, setDetailId] = useState<string | null>(null)

  const systemDistricts = useMemo(
    () => sortDistricts(state.districts.filter((item) => item.systemId === systemId)),
    [state.districts, systemId]
  )
  const allDistrictId = systemDistricts.find((item) => isAllDistrict(item))?.id ?? ''
  const effectiveDistrictId = releaseScopeDistrictId(scopeId || null, systemDistricts)
  const districtIndex = useMemo(
    () =>
      buildDistrictReleaseIndex(
        state.releases.filter((item) => item.systemId === systemId),
        state.users,
        state.districts
      ),
    [state.releases, state.users, state.districts, systemId]
  )

  const candidates = useMemo(
    () =>
      selectScripts(state, {
        systemId,
        districtId: effectiveDistrictId,
        mode,
        rangeFrom: mode === 'range' ? rangeFrom : undefined,
        rangeTo: mode === 'range' ? rangeTo : undefined
      }),
    [state, systemId, effectiveDistrictId, mode, rangeFrom, rangeTo]
  )

  const candidateKey = candidates.map((item) => item.id).join(',')

  const params: ReleaseParams = useMemo(
    () => ({
      systemId,
      districtId: effectiveDistrictId,
      name,
      mode,
      rangeFrom: mode === 'range' ? rangeFrom : undefined,
      rangeTo: mode === 'range' ? rangeTo : undefined,
      releasedAt: fromDateTimeInput(releasedAt),
      exportPath: exportPath || undefined,
      remark,
      scriptIds: selectedIds
    }),
    [systemId, effectiveDistrictId, name, mode, rangeFrom, rangeTo, releasedAt, exportPath, remark, selectedIds]
  )

  useEffect(() => {
    if (!open) return
    setName(`${systemName} ${todayDate().replace(/-/g, '')} 上线`)
    setMode('range')
    setScopeId(districtId ?? allDistrictId)
    setRangeFrom(daysAgoDate(30))
    setRangeTo(todayDate())
    setReleasedAt(toDateTimeInput(new Date().toISOString()))
    setExportPath('')
    setRemark('')
    setDetailId(null)
  }, [open, systemName, districtId, allDistrictId])

  useEffect(() => {
    if (!open) return
    setSelectedIds(
      candidates
        .filter((item) =>
          scriptIsUnreleased(item, effectiveDistrictId, systemDistricts, districtIndex.get(item.id) ?? new Set())
        )
        .map((item) => item.id)
    )
  }, [open, candidateKey, effectiveDistrictId, candidates, systemDistricts, districtIndex])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    window.api
      .previewRelease(params)
      .then((result) => {
        if (!cancelled) setPreview(result as ReleasePreview)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, params])

  const users = useMemo(() => new Map(state.users.map((item) => [item.id, item])), [state.users])

  useEffect(() => {
    if (!open) return
    const ids = candidates.map((item) => item.id)
    if (!ids.length) {
      setContents({})
      return
    }
    let cancelled = false
    Promise.all(
      ids.map(async (id) => {
        try {
          return [id, await window.api.getScriptContent(id)] as const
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
  }, [open, candidateKey])

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  async function chooseDir() {
    const dir = await window.api.chooseExportDir()
    if (dir) setExportPath(dir)
  }

  async function submit() {
    try {
      if (!selectedIds.length) throw new Error('请至少选择一条脚本')
      setBusy(true)
      const release = await window.api.executeRelease(params)
      onToast(`已记录上线，导出 ${release.files.length} 个文件，相关脚本已归档`)
      onDone()
      onClose()
      await window.api.openPath(release.exportPath)
    } catch (err) {
      onToast(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      xl
      title="上线发包"
      subtitle="按区县范围筛出脚本，默认勾选尚未上线的条目。切换范围后脚本列表会跟着变。"
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="col-span-2">
          <span className="label">上线标记</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：8月政务库例行上线" />
        </label>
        <label>
          <span className="label">上线时间</span>
          <input className="field" type="datetime-local" value={releasedAt} onChange={(e) => setReleasedAt(e.target.value)} />
        </label>
        <label>
          <span className="label">范围</span>
          <select className="field" value={scopeId} onChange={(e) => setScopeId(e.target.value)}>
            {systemDistricts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2">
          <span className="label">导出方式</span>
          <div className="grid grid-cols-3 gap-2">
            {(['range', 'full', 'init'] as ReleaseMode[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                className={`rounded-xl border px-3 py-3 text-left ${
                  mode === item ? 'border-accent bg-accent-soft' : 'border-line bg-white hover:border-accent/30'
                }`}
              >
                <div className="text-[13px] font-medium">{MODE_LABEL[item]}</div>
                <div className="mt-1 text-[11px] leading-4 text-mute">
                  {item === 'range' ? '按记录时间筛选增量脚本' : item === 'full' ? '该范围内全部增量脚本' : '仅初始化脚本'}
                </div>
              </button>
            ))}
          </div>
        </div>
        {mode === 'range' ? (
          <>
            <label>
              <span className="label">起始日期</span>
              <input className="field" type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
            </label>
            <label>
              <span className="label">结束日期</span>
              <input className="field" type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
            </label>
          </>
        ) : null}
        <div className="col-span-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[12px] text-mute">
              选择脚本 · 已选 {selectedIds.length}/{candidates.length} · 默认勾选未上线
            </span>
            <div className="flex gap-2">
              <button className="btn-ghost px-2 py-0.5 text-[12px]" type="button" onClick={() => setSelectedIds(candidates.map((item) => item.id))}>
                全选
              </button>
              <button className="btn-ghost px-2 py-0.5 text-[12px]" type="button" onClick={() => setSelectedIds([])}>
                全不选
              </button>
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto rounded-xl border border-line bg-white">
            <table className="ledger">
              <thead>
                <tr>
                  <th className="check-cell"></th>
                  <th className="w-[88px]">日期</th>
                  <th className="w-[160px]">标题</th>
                  <th>SQL 摘要</th>
                  <th className="w-[64px]"></th>
                  <th className="w-[110px]">库名</th>
                  {systemDistricts.map((item) => (
                    <th key={item.id} className="cell-dist">
                      {item.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {candidates.map((item) => {
                  const user = users.get(item.userId)
                  const checked = selectedIds.includes(item.id)
                  const released = districtIndex.get(item.id) ?? new Set<string>()
                  const sql = contents[item.id]
                  const detailOpen = detailId === item.id
                  return (
                    <Fragment key={item.id}>
                      <tr className={checked || detailOpen ? 'is-open' : ''} onClick={() => toggle(item.id)}>
                        <td className="check-cell">
                          <label className={`check-hit ${checked ? 'is-on' : ''}`} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggle(item.id)}
                            />
                            <span className="check-box" aria-hidden />
                          </label>
                        </td>
                        <td>{formatShort(item.recordedAt)}</td>
                        <td>
                          <div className="flex items-center gap-1">
                            {item.archived ? <LockIcon className="h-3 w-3" /> : null}
                            <span className="font-medium">{item.title}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-mute">
                            {item.kind === 'init' ? '初始化' : '增量'} · {shareLabel(item, systemDistricts)}
                          </div>
                        </td>
                        <td>
                          <pre className="ledger-sql">{sql === undefined ? '读取中…' : previewSql(sql, 4)}</pre>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-ghost px-2 py-0.5 text-[12px]"
                            onClick={(e) => {
                              e.stopPropagation()
                              setDetailId(detailOpen ? null : item.id)
                            }}
                          >
                            {detailOpen ? '收起' : '详情'}
                          </button>
                        </td>
                        <td>
                          <div className="font-mono text-[12px]">
                            {systemDbName(state.systems.find((sys) => sys.id === systemId), user?.dbName)}
                          </div>
                        </td>
                        {systemDistricts.map((district) => {
                          const on = released.has(district.id)
                          return (
                            <td key={district.id} className={`cell-dist ${on ? 'cell-on' : 'cell-off'}`}>
                              {on ? '已上线' : ''}
                            </td>
                          )
                        })}
                      </tr>
                      {detailOpen ? (
                        <tr
                          className="ledger-detail is-toggle"
                          onClick={(e) => {
                            e.stopPropagation()
                            setDetailId(null)
                          }}
                        >
                          <td colSpan={6 + systemDistricts.length}>
                            <HighlightedSql value={sql || ''} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
                {candidates.length === 0 ? (
                  <tr>
                    <td colSpan={6 + systemDistricts.length} className="py-8 text-center text-mute">
                      当前条件下没有可选择的脚本
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
        <label className="col-span-2">
          <span className="label">导出目录（可选，默认写入数据目录 /exports）</span>
          <div className="flex gap-2">
            <input className="field" value={exportPath} placeholder="使用默认目录" onChange={(e) => setExportPath(e.target.value)} />
            <button className="btn-line shrink-0" type="button" onClick={chooseDir}>
              选择
            </button>
          </div>
        </label>
        <label className="col-span-2">
          <span className="label">备注</span>
          <input className="field" value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="可空" />
        </label>
      </div>

      <div className="mt-5 rounded-xl border border-line bg-white/70 p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <div className="text-[13px] font-medium">导出预览</div>
          <div className="text-[12px] text-mute">
            {preview ? `${preview.files.length} 个文件 · ${preview.scriptCount} 条脚本` : '计算中…'}
          </div>
        </div>
        {preview?.warnings?.length ? (
          <p className="mb-3 text-[12px] text-clay">{preview.warnings.join('；')}</p>
        ) : null}
        <div className="max-h-32 space-y-2 overflow-auto">
          {preview?.files.map((file) => (
            <div key={file.userId} className="flex items-start justify-between gap-3 text-[12px]">
              <div>
                <div className="font-mono text-[12px]">{file.fileName}</div>
                <div className="mt-0.5 text-mute">
                  {file.districtName} · {file.dbName} · {file.scriptIds.length} 条
                </div>
              </div>
            </div>
          ))}
          {preview && preview.files.length === 0 ? <div className="text-[12px] text-mute">没有可导出的脚本</div> : null}
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <button className="btn-ghost" type="button" onClick={onClose}>
          取消
        </button>
        <button className="btn-primary" type="button" disabled={busy || !selectedIds.length} onClick={submit}>
          {busy ? '正在导出…' : '记录并导出'}
        </button>
      </div>
    </Modal>
  )
}
