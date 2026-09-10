import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi } from '@shared/api'

const invoke = <T>(action: string, payload?: unknown): Promise<T> =>
  ipcRenderer.invoke('api', action, payload)

const api: DesktopApi = {
  getState: () => invoke('getState'),
  getConfig: () => invoke('getConfig'),
  chooseDataDir: () => invoke('chooseDataDir'),
  setDataDir: (dir: string) => invoke('setDataDir', dir),
  resetDataDir: () => invoke('resetDataDir'),
  chooseExportDir: () => invoke('chooseExportDir'),
  openPath: (path: string) => invoke('openPath', path),
  createSystem: (payload) => invoke('createSystem', payload),
  updateSystem: (payload) => invoke('updateSystem', payload),
  deleteSystem: (id) => invoke('deleteSystem', id),
  reorderSystems: (ids) => invoke('reorderSystems', ids),
  reorderScripts: (ids) => invoke('reorderScripts', ids),
  createDistrict: (payload) => invoke('createDistrict', payload),
  updateDistrict: (payload) => invoke('updateDistrict', payload),
  deleteDistrict: (id) => invoke('deleteDistrict', id),
  ensureDefaultUser: (payload) => invoke('ensureDefaultUser', payload),
  createUser: (payload) => invoke('createUser', payload),
  updateUser: (payload) => invoke('updateUser', payload),
  createScript: (payload) => invoke('createScript', payload),
  updateScript: (payload) => invoke('updateScript', payload),
  deleteScript: (id) => invoke('deleteScript', id),
  getScriptContent: (id, encoding) => invoke('getScriptContent', encoding ? { id, encoding } : id),
  saveScriptContent: (payload) => invoke('saveScriptContent', payload),
  setScriptEncoding: (payload) => invoke('setScriptEncoding', payload),
  searchScripts: (payload) => invoke('searchScripts', payload),
  setScriptArchived: (payload) => invoke('setScriptArchived', payload),
  importScripts: (userId) => invoke('importScripts', userId),
  createInitVersion: (payload) => invoke('createInitVersion', payload),
  updateInitVersion: (payload) => invoke('updateInitVersion', payload),
  deleteInitVersion: (id) => invoke('deleteInitVersion', id),
  previewRelease: (payload) => invoke('previewRelease', payload),
  executeRelease: (payload) => invoke('executeRelease', payload),
  deleteRelease: (id) => invoke('deleteRelease', id),
  setWindowChrome: (payload) => invoke('setWindowChrome', payload),
  minimizeWindow: () => invoke('minimizeWindow'),
  toggleMaximizeWindow: () => invoke('toggleMaximizeWindow'),
  closeWindow: () => invoke('closeWindow'),
  isWindowMaximized: () => invoke('isWindowMaximized'),
  onWindowState: (cb) => {
    const listener = (_event: unknown, state: { maximized: boolean }) => cb(state)
    ipcRenderer.on('window-state', listener)
    return () => ipcRenderer.removeListener('window-state', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
