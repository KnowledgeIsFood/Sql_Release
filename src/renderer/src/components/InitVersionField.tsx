import { useEffect, useRef, useState } from 'react'
import type { InitVersion } from '@shared/types'
import { initVersionLabel, nextInitVersionName, sortInitVersions } from '@shared/release'
import { errorMessage } from '../lib/time'
import { Modal } from './ui'

export function InitVersionField({
  versions,
  value,
  disabled,
  onChange,
  onRefresh,
  onToast
}: {
  versions: InitVersion[]
  value: string
  disabled?: boolean
  onChange: (id: string) => void
  onRefresh: () => void | Promise<unknown>
  onToast: (msg: string) => void
}) {
  const sorted = sortInitVersions(versions)
  const current = versions.find((item) => item.id === value)
  const [panel, setPanel] = useState<null | 'add' | 'edit'>(null)
  const [name, setName] = useState('')
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!panel) return
    const timer = window.setTimeout(() => nameRef.current?.focus(), 40)
    return () => window.clearTimeout(timer)
  }, [panel])

  function startAdd() {
    setName('')
    setRemark('')
    setPanel('add')
  }

  function startEdit() {
    if (!current) return
    setName(current.name)
    setRemark(current.remark ?? '')
    setPanel('edit')
  }

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      onToast('请填写版本名称')
      return
    }
    setBusy(true)
    try {
      if (panel === 'edit' && current) {
        await window.api.updateInitVersion({ id: current.id, name: trimmed, remark: remark.trim() })
        await onRefresh()
        onChange(current.id)
      } else {
        const created = await window.api.createInitVersion({ name: trimmed, remark: remark.trim() })
        await onRefresh()
        onChange(created.id)
      }
      setPanel(null)
    } catch (err) {
      onToast(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="init-ver">
        <select
          className="field init-ver-select"
          disabled={disabled}
          value={value}
          title={current ? initVersionLabel(current) : undefined}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{versions.length ? '选择版本' : '还没有版本'}</option>
          {sorted.map((item) => (
            <option key={item.id} value={item.id}>
              {initVersionLabel(item)}
            </option>
          ))}
        </select>
        <button className="init-ver-btn" disabled={disabled} type="button" onClick={startAdd}>
          添加
        </button>
        <button className="init-ver-btn" disabled={disabled || !current} type="button" onClick={startEdit}>
          改名
        </button>
      </div>
      <Modal
        open={Boolean(panel)}
        title={panel === 'edit' ? '修改初始化版本' : '添加初始化版本'}
        subtitle="名称可自定义，用来区分哪几个系统、什么情况一起上。"
        onClose={() => {
          if (!busy) setPanel(null)
        }}
      >
        <div className="space-y-3">
          <label>
            <span className="label">名称</span>
            <input
              ref={nameRef}
              className="field"
              disabled={busy}
              value={name}
              placeholder="例如：杨浦+大桥 8月全量"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submit()
                }
              }}
            />
          </label>
          <label>
            <span className="label">说明（可空）</span>
            <input
              className="field"
              disabled={busy}
              value={remark}
              placeholder="例如：杨浦和大桥一起上"
              onChange={(e) => setRemark(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submit()
                }
              }}
            />
          </label>
          {panel === 'add' ? (
            <button className="btn-ghost px-0 text-[12px]" disabled={busy} type="button" onClick={() => setName(nextInitVersionName(versions.map((item) => item.name)))}>
              填入当天序号
            </button>
          ) : null}
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-ghost" disabled={busy} type="button" onClick={() => setPanel(null)}>
              取消
            </button>
            <button className="btn-primary" disabled={busy} type="button" onClick={submit}>
              {busy ? '保存中…' : '确定'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
