import { existsSync } from 'fs'
import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { Store } from './store'

const isDev = !app.isPackaged

let store: Store

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f3efe6',
    title: 'SQL 上线簿',
    webPreferences: {
      preload: existsSync(join(__dirname, '../preload/index.mjs'))
        ? join(__dirname, '../preload/index.mjs')
        : join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => win.show())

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
          }
        )
      case 'deleteScript':
        return store.deleteScript(payload as string)
      case 'getScriptContent':
        return store.getScriptContent(payload as string)
      case 'saveScriptContent':
        return store.saveScriptContent(payload as { id: string; content: string })
      case 'setScriptArchived':
        return store.setScriptArchived(payload as { id: string; archived: boolean })
      case 'importScripts':
        return store.importScripts(payload as string)
      case 'previewRelease':
        return store.previewRelease(payload as import('@shared/types').ReleaseParams)
      case 'executeRelease':
        return store.executeRelease(payload as import('@shared/types').ReleaseParams)
      case 'deleteRelease':
        return store.deleteRelease(payload as string)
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
