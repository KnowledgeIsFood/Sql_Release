import { Fragment, useEffect, useMemo, useState } from 'react'
import type { AppState, ReleaseMode, ReleaseParams, ReleasePreview } from '@shared/types'
import {
  MODE_LABEL,
  buildDistrictReleaseIndex,
  initVersionLabelById,
  initVersionName,
  isAllDistrict,
  previewSql,
  releaseScopeDistrictId,
  selectScripts,
  shareLabel,
  scriptIsUnreleased,
  releasedDistrictIdSet,
  sortDistricts,
  sortInitVersions,
  systemDbName
} from '@shared/release'
import { daysAgoDate, errorMessage, formatMonthDay, formatShort, fromDateTimeInput, toDateTimeInput, todayDate } from '../lib/time'
import { useSqlColWidth } from '../lib/sqlColWidth'
import { HighlightedSql } from './HighlightedSql'
import { InitVersionField } from './InitVersionField'
import { LockIcon, Modal } from './ui'

export function ReleaseDialog({
  open,
  state,
  systemId,
  systemName,
  districtId,
  onClose,
  onDone,
  onRefresh,
  onToast
}: {
  open: boolean
  state: AppState
  systemId: string
  systemName: string
  districtId: string | null
  onClose: () => void
  onDone: () => void
  onRefresh: () => void | Promise<unknown>
  onToast: (msg: string) => void
}) {
  const [name, setName] = useState('')
  const [mode, setMode] = useState<ReleaseMode>('range')
  const [initVersionId, setInitVersionId] = useState('')
  const [initFileOrder, setInitFileOrder] = useState<string[]>([])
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
  const sqlCol = useSqlColWidth(open)
  const initMode = mode === 'init'

  const systemDistricts = useMemo(
    () => sortDistricts(state.districts.filter((item) => item.systemId === systemId)),
    [state.districts, systemId]
  )
  const ledgerWidth = initMode
    ? 52 + 120 + 88 + 160 + sqlCol.width + 64 + 110
    : 52 + 88 + 160 + sqlCol.width + 64 + 110 + systemDistricts.length * 96
  const allDistrictId = systemDistricts.find((item) => isAllDistrict(item))?.id ?? ''
  const effectiveDistrictId = releaseScopeDistrictId(scopeId || null, systemDistricts)
  const districtIndex = useMemo(
    () =>
      buildDistrictReleaseIndex(
        state.releases.filter((item) => item.systemId === systemId || item.systemIds?.includes(systemId)),
        state.users,
        state.districts
      ),
    [state.releases, state.users, state.districts, systemId]
  )
  const systemsById = useMemo(() => new Map(state.systems.map((item) => [item.id, item])), [state.systems])
  const versionLabel = initVersionName(state.initVersions, initVersionId)

  const candidates = useMemo(
    () =>
      selectScripts(state, {
        systemId,
        districtId: initMode ? null : effectiveDistrictId,
        mode,
        initVersionId: initMode ? initVersionId : undefined,
        rangeFrom: mode === 'range' ? rangeFrom : undefined,
        rangeTo: mode === 'range' ? rangeTo : undefined
      }),
    [state, systemId, effectiveDistrictId, mode, initMode, initVersionId, rangeFrom, rangeTo]
  )

  const candidateKey = candidates.map((item) => item.id).join(',')

  const params: ReleaseParams = useMemo(
    () => ({
      systemId,
      districtId: initMode ? null : effectiveDistrictId,
      name,
      mode,
      initVersionId: initMode ? initVersionId : undefined,
      initFileOrder: initMode ? initFileOrder : undefined,
      rangeFrom: mode === 'range' ? rangeFrom : undefined,
      rangeTo: mode === 'range' ? rangeTo : undefined,
      releasedAt: fromDateTimeInput(releasedAt),
      exportPath: exportPath || undefined,
      remark,
      scriptIds: selectedIds
    }),
    [
      systemId,
      initMode,
      effectiveDistrictId,
      name,
      mode,
      initVersionId,
      initFileOrder,
      rangeFrom,
      rangeTo,
      releasedAt,
      exportPath,
      remark,
      selectedIds
    ]
  )

  useEffect(() => {
    if (!open) return
    const latest = sortInitVersions(state.initVersions)[0]?.id ?? ''
    setName(`${systemName} ${todayDate().replace(/-/g, '')} 上线`)
    setMode('range')
    setInitVersionId(latest)
    setInitFileOrder([])
    setScopeId(districtId ?? allDistrictId)
    setRangeFrom(daysAgoDate(30))
    setRangeTo(todayDate())
    setReleasedAt(toDateTimeInput(new Date().toISOString()))
    setExportPath('')
    setRemark('')
    setDetailId(null)
  }, [open, systemName, districtId, allDistrictId])

  useEffect(() => {
    if (!open || !initMode || !versionLabel) return
    setName(versionLabel)
  }, [open, initMode, versionLabel])

  useEffect(() => {
    if (!open) return
    setSelectedIds(
      initMode
        ? candidates.filter((item) => !item.archived).map((item) => item.id)
        : candidates
            .filter((item) =>
              scriptIsUnreleased(item, effectiveDistrictId, systemDistricts, releasedDistrictIdSet(districtIndex, item.id))
            )
            .map((item) => item.id)
    )
  }, [open, candidateKey, initMode, effectiveDistrictId, candidates, systemDistricts, districtIndex])

  useEffect(() => {
    const selected = candidates.filter((item) => selectedIds.includes(item.id))
    const ids = Array.from(new Set(selected.map((item) => item.systemId)))
    setInitFileOrder((prev) => {
      const keep = prev.filter((id) => ids.includes(id))
      const add = ids.filter((id) => !keep.includes(id))
      const next = [...keep, ...add]
      if (next.length === prev.length && next.every((id, index) => id === prev[index])) return prev
      return next
    })
  }, [candidates, selectedIds])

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

  function moveOrder(systemKey: string, delta: number) {
    setInitFileOrder((prev) => {
      const index = prev.indexOf(systemKey)
      if (index < 0) return prev
      const next = index + delta
      if (next < 0 || next >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      copy.splice(next, 0, item)
      return copy
    })
  }

  async function chooseDir() {
    const dir = await window.api.chooseExportDir()
    if (dir) setExportPath(dir)
  }

  async function submit() {
    try {
      if (initMode && !initVersionId) throw new Error('请选择初始化版本')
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
      subtitle={
        initMode
          ? '选择初始化版本后，会汇总各系统中同一版本的脚本。版本名称可自定义，用来区分哪几个系统、什么情况一起上。'
          : '按区县范围筛出脚本，默认勾选尚未上线的条目。切换范围后脚本列表会跟着变。'
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <label className="col-span-2">
          <span className="label">上线标记</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={initMode ? '默认用版本名称' : '例如：8月政务库例行上线'}
          />
        </label>
        <label>
          <span className="label">上线时间</span>
          <input className="field" type="datetime-local" value={releasedAt} onChange={(e) => setReleasedAt(e.target.value)} />
        </label>
        {initMode ? (
          <div className="min-w-0">
            <span className="label">初始化版本</span>
            <InitVersionField
              versions={state.initVersions}
              value={initVersionId}
              onChange={setInitVersionId}
              onRefresh={onRefresh}
              onToast={onToast}
            />
          </div>
        ) : (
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
        )}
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
                  {item === 'range'
                    ? '按记录时间筛选增量脚本'
                    : item === 'full'
                      ? '该范围内全部增量脚本'
                      : '按版本汇总各系统初始化脚本'}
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
              选择脚本 · 已选 {selectedIds.length}/{candidates.length}
              {initMode ? ' · 同一版本、跨系统' : ' · 默认勾选未上线'}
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
            <table
              className="ledger"
              style={{ width: ledgerWidth, ['--sql-col-w' as string]: `${sqlCol.width}px` }}
            >
              <thead>
                <tr>
                  <th className="check-cell"></th>
                  {initMode ? <th className="col-title-sm">系统</th> : null}
                  <th className="col-date-sm">日期</th>
                  <th className="col-title-sm">标题</th>
                  <th className="col-sql">
                    SQL 摘要
                    <span className="col-resizer" onPointerDown={sqlCol.startResize} title="拖动调整宽度" />
                  </th>
                  <th className="col-action"></th>
                  <th className="col-db-sm">库名</th>
                  {initMode
                    ? null
                    : systemDistricts.map((item) => (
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
                  const released = districtIndex.get(item.id)
                  const sql = contents[item.id]
                  const detailOpen = detailId === item.id
                  const itemSystem = systemsById.get(item.systemId)
                  const colSpan = initMode ? 7 : 6 + systemDistricts.length
                  return (
                    <Fragment key={item.id}>
                      <tr className={checked || detailOpen ? 'is-open' : ''} onClick={() => toggle(item.id)}>
                        <td className="check-cell">
                          <label className={`check-hit ${checked ? 'is-on' : ''}`} onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
                            <span className="check-box" aria-hidden />
                          </label>
                        </td>
                        {initMode ? (
                          <td className="col-title-sm">
                            <div className="font-medium">{itemSystem?.name || '未知系统'}</div>
                          </td>
                        ) : null}
                        <td className="col-date-sm">{formatShort(item.recordedAt)}</td>
                        <td className="col-title-sm">
                          <div className="flex items-center gap-1">
                            {item.archived ? <LockIcon className="h-3 w-3" /> : null}
                            <span className="font-medium">{item.title}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-mute">
                            {item.kind === 'init' ? '初始化' : '增量'}
                            {initMode
                              ? ` · ${initVersionLabelById(state.initVersions, item.initVersionId) || '未选版本'}`
                              : ` · ${shareLabel(item, state.districts.filter((d) => d.systemId === item.systemId))}`}
                          </div>
                        </td>
                        <td className="col-sql">
                          <pre className="ledger-sql">{sql === undefined ? '读取中…' : previewSql(sql, 4)}</pre>
                        </td>
                        <td className="col-action">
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
                        <td className="col-db-sm">
                          <div className="font-mono text-[12px]">
                            {systemDbName(itemSystem, user?.dbName)}
                          </div>
                        </td>
                        {initMode
                          ? null
                          : systemDistricts.map((district) => {
                              const record = released?.get(district.id)
                              return (
                                <td
                                  key={district.id}
                                  className={`cell-dist ${record ? 'cell-on' : 'cell-off'}`}
                                  title={record ? `已上线 ${formatMonthDay(record.releasedAt)}` : undefined}
                                >
                                  {record ? (
                                    <>
                                      <span>已上线</span>
                                      <small>{formatMonthDay(record.releasedAt)}</small>
                                    </>
                                  ) : null}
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
                          <td colSpan={colSpan}>
                            <HighlightedSql value={sql || ''} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
                {candidates.length === 0 ? (
                  <tr>
                    <td colSpan={initMode ? 7 : 6 + systemDistricts.length} className="py-8 text-center text-mute">
                      {initMode ? (initVersionId ? '该版本下还没有初始化脚本' : '请先选择或添加初始化版本') : '当前条件下没有可选择的脚本'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
        <label className="col-span-2">
          <span className="label">
            {initMode ? '导出目录（可选，默认写入数据目录 /exports，文件夹名为自定义版本名）' : '导出目录（可选，默认写入数据目录 /exports）'}
          </span>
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
          <div className="text-[13px] font-medium">{initMode ? '执行顺序 / 导出预览' : '导出预览'}</div>
          <div className="text-[12px] text-mute">
            {preview ? `${preview.files.length} 个文件 · ${preview.scriptCount} 条脚本` : '计算中…'}
          </div>
        </div>
        {preview?.warnings?.length ? (
          <p className="mb-3 text-[12px] text-clay">{preview.warnings.join('；')}</p>
        ) : null}
        <div className="max-h-48 space-y-2 overflow-auto">
          {preview?.files.map((file, index) => (
            <div key={file.fileName} className="flex items-start justify-between gap-3 text-[12px]">
              <div className="min-w-0">
                <div className="font-mono text-[12px]">{file.fileName}</div>
                <div className="mt-0.5 text-mute">
                  {initMode
                    ? `${file.systemName || '系统'} · ${file.dbName} · ${file.scriptIds.length} 条`
                    : `${file.districtName} · ${file.dbName} · ${file.scriptIds.length} 条`}
                </div>
              </div>
              {initMode && file.systemId ? (
                <div className="flex shrink-0 gap-1">
                  <button
                    className="btn-ghost px-2 py-0.5 text-[12px]"
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveOrder(file.systemId as string, -1)}
                  >
                    上移
                  </button>
                  <button
                    className="btn-ghost px-2 py-0.5 text-[12px]"
                    type="button"
                    disabled={index === preview.files.length - 1}
                    onClick={() => moveOrder(file.systemId as string, 1)}
                  >
                    下移
                  </button>
                </div>
              ) : null}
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
