import { useEffect, useState } from 'react'
import type { AppConfig } from '@shared/types'
import { GLASS_CLEAR_MAX, GLASS_CLEAR_MIN, readGlassClearFrom } from '../lib/glass'
import { errorMessage } from '../lib/time'
import { HelpChangelog, HelpManual } from './HelpManual'
import { Modal, Segmented } from './ui'

type SettingsTab = 'data' | 'appearance' | 'manual' | 'changelog'

export function SettingsDialog({
  open,
  config,
  glassOn,
  glassClear,
  onGlassOn,
  onGlassClear,
  onClose,
  onChanged,
  onToast
}: {
  open: boolean
  config: AppConfig | null
  glassOn: boolean
  glassClear: number
  onGlassOn: (on: boolean) => void
  onGlassClear: (value: number) => void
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
    tab === 'data'
      ? '本机数据存放位置。'
      : tab === 'appearance'
        ? '只影响本机窗口，关掉立刻恢复原样。'
        : tab === 'manual'
          ? '分章目录对照功能，可随时回来查。'
          : '每次改动都会记在这里。'

  return (
    <Modal open={open} onClose={onClose} xl title="设置" subtitle={subtitle}>
      <div className="mb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'data', label: '数据目录' },
            { value: 'appearance', label: '外观' },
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
      ) : tab === 'appearance' ? (
        <AppearancePane glassOn={glassOn} glassClear={glassClear} onGlassOn={onGlassOn} onGlassClear={onGlassClear} />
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

function AppearancePane({
  glassOn,
  glassClear,
  onGlassOn,
  onGlassClear
}: {
  glassOn: boolean
  glassClear: number
  onGlassOn: (on: boolean) => void
  onGlassClear: (value: number) => void
}) {
  return (
    <section>
      <h3 className="mb-1 text-[13px] font-medium">毛玻璃</h3>
      <p className="mb-3 text-[12px] leading-5 text-mute">
        整窗磨砂，含最上方标题栏，颜色跟纸色主题走，不再用系统黑框。关掉立刻回到实色。第一次改窗口框架需完全退出后再打开。
      </p>
      <label className="flex items-start gap-2.5">
        <input
          className="mt-0.5"
          type="checkbox"
          checked={glassOn}
          onChange={(e) => onGlassOn(e.target.checked)}
        />
        <span>
          <span className="block text-[13px]">启用毛玻璃</span>
          <span className="mt-0.5 block text-[12px] text-mute">只保存在本机。标题栏材质改动后请完全退出再开一次。</span>
        </span>
      </label>
      <label className={`mt-5 block ${glassOn ? '' : 'opacity-55'}`}>
        <span className="label">透明度 {glassClear}%</span>
        <input
          className="glass-range mt-1"
          type="range"
          min={GLASS_CLEAR_MIN}
          max={GLASS_CLEAR_MAX}
          value={glassClear}
          disabled={!glassOn}
          onChange={(e) => onGlassClear(readGlassClearFrom(Number(e.target.value)))}
        />
        <span className="mt-1.5 flex justify-between text-[11px] text-mute">
          <span>更实色</span>
          <span>更通透</span>
        </span>
      </label>
    </section>
  )
}

function HelpPane({ tab }: { tab: Exclude<SettingsTab, 'data' | 'appearance'> }) {
  return tab === 'manual' ? <HelpManual /> : <HelpChangelog />
}
