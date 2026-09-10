import { BrowserWindow, nativeTheme } from 'electron'

export const TITLEBAR_H = 36
export const THEME_PAPER = '#f3efe6'
export const THEME_CHROME = '#efeae0'
export const THEME_INK = '#1c1b18'

type MaterialWin = BrowserWindow & {
  setBackgroundMaterial?: (material: 'none' | 'auto' | 'mica' | 'acrylic' | 'tabbed') => void
}

export function overlayColor(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `#${a}${h}`
}

export function windowChromeOptions() {
  nativeTheme.themeSource = 'light'
  return {
    backgroundColor: '#00000000',
    titleBarStyle: 'hidden' as const,
    titleBarOverlay: {
      color: overlayColor(THEME_CHROME, 0.45),
      symbolColor: THEME_INK,
      height: TITLEBAR_H
    },
    backgroundMaterial: 'acrylic' as const
  }
}

export function applyWindowChrome(win: BrowserWindow, glassOn: boolean, fill: number) {
  const materialWin = win as MaterialWin
  nativeTheme.themeSource = 'light'
  const safeFill = Number.isFinite(fill) ? Math.min(1, Math.max(0, fill)) : 0.65
  try {
    if (glassOn) {
      win.setBackgroundColor('#00000000')
      materialWin.setBackgroundMaterial?.('acrylic')
    } else {
      materialWin.setBackgroundMaterial?.('none')
      win.setBackgroundColor(THEME_PAPER)
    }
  } catch {
    win.setBackgroundColor(glassOn ? overlayColor(THEME_PAPER, Math.max(safeFill, 0.35)) : THEME_PAPER)
  }
  try {
    win.setTitleBarOverlay({
      color: glassOn ? overlayColor(THEME_CHROME, Math.max(safeFill, 0.28)) : THEME_CHROME,
      symbolColor: THEME_INK,
      height: TITLEBAR_H
    })
  } catch {
    /* overlay unavailable */
  }
}

export function wireWindowState(win: BrowserWindow): void {
  const send = () => {
    win.webContents.send('window-state', { maximized: win.isMaximized() })
  }
  win.on('maximize', send)
  win.on('unmaximize', send)
}
