import { existsSync } from 'fs'
import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { Store } from './store'
import { applyWindowChrome, windowChromeOptions, wireWindowState } from './windowChrome'

const isDev = !app.isPackaged

let store: Store

function createWindow(): void {
  const icon = join(__dirname, '../../build/icon.ico')
  const win = new BrowserWindow({
    width: 980,
    height: 680,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    title: 'SQL 上线簿',
    icon: existsSync(icon) ? icon : undefined,
    ...windowChromeOptions(),
    webPreferences: {
      preload: existsSync(join(__dirname, '../preload/index.mjs'))
        ? join(__dirname, '../preload/index.mjs')
        : join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => win.show())
  wireWindowState(win)

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.sqlrelease.app')
  store = new Store()

  app.on('browser-window-created', (_, window) => {
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        window.webContents.toggleDevTools()
        event.preventDefault()
      }
    })
  })

  ipcMain.handle('api', async (_event, action: string, payload?: unknown) => {
    switch (action) {
      case 'getState':
        return store.getState()
      case 'getConfig':
        return store.getConfig()
      case 'chooseDataDir':
        return store.chooseDataDir()
      case 'setDataDir':
        return store.setDataDir(payload as string)
      case 'resetDataDir':
        return store.resetDataDir()
      case 'chooseExportDir':
        return store.chooseExportDir()
      case 'openPath':
        return store.openPath(payload as string)
      case 'createSystem':
        return store.createSystem(payload as { name: string; dbName?: string; remark?: string })
      case 'updateSystem':
        return store.updateSystem(payload as { id: string; name: string; dbName?: string; remark?: string })
      case 'deleteSystem':
        return store.deleteSystem(payload as string)
      case 'reorderSystems':
        return store.reorderSystems(payload as string[])
      case 'reorderScripts':
        return store.reorderScripts(payload as string[])
      case 'createDistrict':
        return store.createDistrict(payload as { systemId: string; name: string; code?: string })
      case 'updateDistrict':
        return store.updateDistrict(payload as { id: string; name: string; code?: string })
      case 'deleteDistrict':
        return store.deleteDistrict(payload as string)
      case 'ensureDefaultUser':
        return store.ensureDefaultUser(
          (payload as { systemId: string; districtId: string }).systemId,
          (payload as { systemId: string; districtId: string }).districtId
        )
      case 'createUser':
        return store.createUser(
          payload as {
            systemId: string
            districtId: string
            name: string
            dbName?: string
            remark?: string
          }
        )
      case 'updateUser':
        return store.updateUser(payload as { id: string; name: string; dbName?: string; remark?: string })
      case 'createScript':
        return store.createScript(
          payload as {
            userId: string
            title: string
            kind: 'incremental' | 'init'
            remark?: string
            recordedAt?: string
            content?: string
            share?: 'current' | 'all' | 'selected'
            shareDistrictIds?: string[]
            initVersionId?: string | null
          }
        )
      case 'updateScript':
        return store.updateScript(
          payload as {
            id: string
            title: string
            kind: 'incremental' | 'init'
            remark?: string
            recordedAt?: string
            share?: 'current' | 'all' | 'selected'
            shareDistrictIds?: string[]
            initVersionId?: string | null
          }
        )
      case 'deleteScript':
        return store.deleteScript(payload as string)
      case 'getScriptContent':
        if (payload && typeof payload === 'object' && 'id' in (payload as object)) {
          const body = payload as { id: string; encoding?: import('@shared/encoding').ScriptEncoding }
          return store.getScriptContent(body.id, body.encoding)
        }
        return store.getScriptContent(payload as string)
      case 'saveScriptContent':
        return store.saveScriptContent(
          payload as { id: string; content: string; encoding?: import('@shared/encoding').ScriptEncoding }
        )
      case 'setScriptEncoding':
        return store.setScriptEncoding(
          payload as { id: string; encoding: import('@shared/encoding').ScriptEncoding }
        )
      case 'searchScripts':
        return store.searchScripts(
          payload as { systemId: string; query: string; matchCase?: boolean; wholeWord?: boolean }
        )
      case 'setScriptArchived':
        return store.setScriptArchived(payload as { id: string; archived: boolean })
      case 'importScripts':
        return store.importScripts(payload as string)
      case 'createInitVersion':
        return store.createInitVersion(payload as { name: string; remark?: string })
      case 'updateInitVersion':
        return store.updateInitVersion(payload as { id: string; name: string; remark?: string })
      case 'deleteInitVersion':
        return store.deleteInitVersion(payload as string)
      case 'previewRelease':
        return store.previewRelease(payload as import('@shared/types').ReleaseParams)
      case 'executeRelease':
        return store.executeRelease(payload as import('@shared/types').ReleaseParams)
      case 'deleteRelease':
        return store.deleteRelease(payload as string)
      case 'setWindowChrome': {
        const body = payload as { on?: boolean; fill?: number }
        const win = BrowserWindow.fromWebContents(_event.sender)
        if (win) applyWindowChrome(win, Boolean(body?.on), Number(body?.fill))
        return
      }
      case 'minimizeWindow':
        BrowserWindow.fromWebContents(_event.sender)?.minimize()
        return
      case 'toggleMaximizeWindow': {
        const win = BrowserWindow.fromWebContents(_event.sender)
        if (!win) return
        if (win.isMaximized()) win.unmaximize()
        else win.maximize()
        return
      }
      case 'closeWindow':
        BrowserWindow.fromWebContents(_event.sender)?.close()
        return
      case 'isWindowMaximized':
        return BrowserWindow.fromWebContents(_event.sender)?.isMaximized() ?? false
      default:
        throw new Error(`未知操作：${action}`)
    }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
