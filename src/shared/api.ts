import type {
  AppConfig,
  AppState,
  Release,
  ReleaseParams,
  Script,
  ScriptKind,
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
  createSystem: (payload: { name: string; remark?: string }) => Promise<unknown>
  updateSystem: (payload: { id: string; name: string; remark?: string }) => Promise<unknown>
  deleteSystem: (id: string) => Promise<unknown>
  createDistrict: (payload: { systemId: string; name: string; code?: string }) => Promise<unknown>
  updateDistrict: (payload: { id: string; name: string; code?: string }) => Promise<unknown>
  deleteDistrict: (id: string) => Promise<unknown>
  createUser: (payload: {
    systemId: string
    districtId: string
    name: string
    dbName: string
    remark?: string
  }) => Promise<unknown>
  updateUser: (payload: { id: string; name: string; dbName: string; remark?: string }) => Promise<unknown>
  deleteUser: (id: string) => Promise<unknown>
  createScript: (payload: {
    userId: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    content?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
  }) => Promise<Script>
  updateScript: (payload: {
    id: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
  }) => Promise<Script>
  deleteScript: (id: string) => Promise<unknown>
  getScriptContent: (id: string) => Promise<string>
  saveScriptContent: (payload: { id: string; content: string }) => Promise<Script>
  setScriptArchived: (payload: { id: string; archived: boolean }) => Promise<Script>
  importScripts: (userId: string) => Promise<Script[]>
  previewRelease: (payload: ReleaseParams) => Promise<unknown>
  executeRelease: (payload: ReleaseParams) => Promise<Release>
  deleteRelease: (id: string) => Promise<unknown>
}
