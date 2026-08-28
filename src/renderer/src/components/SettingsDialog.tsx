import { useEffect, useState } from 'react'
import type { AppConfig } from '@shared/types'
import { errorMessage } from '../lib/time'
import { HelpChangelog, HelpManual } from './HelpManual'
import { Modal, Segmented } from './ui'

type SettingsTab = 'data' | 'manual' | 'changelog'

export function SettingsDialog({
  open,
  config,
  onClose,
  onChanged,
  onToast
}: {
  open: boolean
  config: AppConfig | null
  onClose: () => void
  onChanged: () => Promise<void>
  onToast: (msg: string) => void
}) {
  const [path, setPath] = useState(config?.dataDir ?? '')
  const [tab, setTab] = useState<SettingsTab>('data')

  useEffect(() => {
    if (open) setPath(config?.dataDir ?? '')
  }, [open, config?.dataDir])

  async function apply(next: string) {
    try {
      const saved = await window.api.setDataDir(next)
      setPath(saved.dataDir)
      await onChanged()
      onToast('已切换数据目录')
    } catch (err) {
      onToast(errorMessage(err))
    }
  }

  async function pickFolder() {
    const dir = await window.api.chooseDataDir()
    if (!dir) return
    setPath(dir)
    await onChanged()
    onToast('已切换数据目录')
  }

  async function restoreDefault() {
    try {
      const saved = await window.api.resetDataDir()
      setPath(saved.dataDir)
      await onChanged()
      onToast('已恢复默认数据目录')
    } catch (err) {
      onToast(errorMessage(err))
    }
  }

  const subtitle =
    tab === 'data' ? '本机数据存放位置。' : tab === 'manual' ? '分章目录对照功能，可随时回来查。' : '每次改动都会记在这里。'

  return (
    <Modal open={open} onClose={onClose} xl title="设置" subtitle={subtitle}>
      <div className="mb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'data', label: '数据目录' },
            { value: 'manual', label: '使用手册' },
            { value: 'changelog', label: '更新记录' }
          ]}
        />
      </div>

      {tab === 'data' ? (
        <section>
          <h3 className="mb-1 text-[13px] font-medium">数据目录</h3>
          <p className="mb-3 text-[12px] leading-5 text-mute">
            脚本、系统和上线记录都保存在这个文件夹。改目录后立即生效，不会自动搬移旧文件。
          </p>
          <label>
            <span className="label">当前目录</span>
            <textarea
              className="field min-h-[72px] resize-y font-mono text-[12px] leading-5"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              spellCheck={false}
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" type="button" onClick={pickFolder}>
              选择文件夹
            </button>
            <button className="btn-line" type="button" onClick={() => apply(path)}>
              使用上方路径
            </button>
            <button className="btn-line" type="button" disabled={!path} onClick={() => window.api.openPath(path)}>
              打开目录
            </button>
            <button className="btn-ghost" type="button" onClick={restoreDefault}>
              恢复默认
            </button>
          </div>
        </section>
      ) : (
        <HelpPane tab={tab} />
      )}

      <div className="mt-6 flex justify-end">
        <button className="btn-ghost" type="button" onClick={onClose}>
          关闭
        </button>
      </div>
    </Modal>
  )
}

function HelpPane({ tab }: { tab: Exclude<SettingsTab, 'data'> }) {
  return tab === 'manual' ? <HelpManual /> : <HelpChangelog />
}
