import type {
  AppConfig,
  AppState,
  InitVersion,
  Release,
  ReleaseParams,
  Script,
  ScriptKind,
  ScriptSearchHit,
  ScriptShare
} from './types'

export interface DesktopApi {
  getState: () => Promise<AppState>
  getConfig: () => Promise<AppConfig>
  chooseDataDir: () => Promise<string | null>
  setDataDir: (dir: string) => Promise<AppConfig>
  resetDataDir: () => Promise<AppConfig>
  chooseExportDir: () => Promise<string | null>
  openPath: (path: string) => Promise<void>
  createSystem: (payload: { name: string; dbName: string; remark?: string }) => Promise<unknown>
  updateSystem: (payload: { id: string; name: string; dbName: string; remark?: string }) => Promise<unknown>
  deleteSystem: (id: string) => Promise<unknown>
  reorderSystems: (ids: string[]) => Promise<unknown>
  reorderScripts: (ids: string[]) => Promise<unknown>
  createDistrict: (payload: { systemId: string; name: string; code?: string }) => Promise<unknown>
  updateDistrict: (payload: { id: string; name: string; code?: string }) => Promise<unknown>
  deleteDistrict: (id: string) => Promise<unknown>
  ensureDefaultUser: (payload: { systemId: string; districtId: string }) => Promise<{ id: string; name?: string; dbName?: string; remark?: string }>
  createUser: (payload: {
    systemId: string
    districtId: string
    name: string
    dbName: string
    remark?: string
  }) => Promise<{ id: string }>
  updateUser: (payload: { id: string; name: string; dbName?: string; remark?: string }) => Promise<unknown>
  createScript: (payload: {
    userId: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    content?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
    initVersionId?: string | null
  }) => Promise<Script>
  updateScript: (payload: {
    id: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
    initVersionId?: string | null
  }) => Promise<Script>
  deleteScript: (id: string) => Promise<unknown>
  getScriptContent: (id: string, encoding?: import('./encoding').ScriptEncoding) => Promise<string>
  saveScriptContent: (payload: { id: string; content: string; encoding?: import('./encoding').ScriptEncoding }) => Promise<Script>
  setScriptEncoding: (payload: { id: string; encoding: import('./encoding').ScriptEncoding }) => Promise<Script>
  searchScripts: (payload: {
    systemId: string
    query: string
    matchCase?: boolean
    wholeWord?: boolean
  }) => Promise<ScriptSearchHit[]>
  setScriptArchived: (payload: { id: string; archived: boolean }) => Promise<Script>
  importScripts: (userId: string) => Promise<Script[]>
  createInitVersion: (payload: { name: string; remark?: string }) => Promise<InitVersion>
  updateInitVersion: (payload: { id: string; name: string; remark?: string }) => Promise<InitVersion>
  deleteInitVersion: (id: string) => Promise<unknown>
  previewRelease: (payload: ReleaseParams) => Promise<unknown>
  executeRelease: (payload: ReleaseParams) => Promise<Release>
  deleteRelease: (id: string) => Promise<unknown>
  setWindowChrome: (payload: { on: boolean; fill: number }) => Promise<void>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<void>
  closeWindow: () => Promise<void>
  isWindowMaximized: () => Promise<boolean>
  onWindowState: (cb: (state: { maximized: boolean }) => void) => () => void
}
