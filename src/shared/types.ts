import type { ScriptEncoding } from './encoding'
export type { ScriptEncoding }

export type ScriptKind = 'incremental' | 'init'
export type ReleaseMode = 'range' | 'full' | 'init'
export type ScriptShare = 'current' | 'all' | 'selected'

export interface System {
  id: string
  name: string
  dbName: string
  remark: string
  createdAt: string
}

export interface District {
  id: string
  systemId: string
  name: string
  code: string
  createdAt: string
}

export interface DbUser {
  id: string
  systemId: string
  districtId: string
  name: string
  dbName: string
  remark: string
  createdAt: string
}

export interface InitVersion {
  id: string
  name: string
  remark: string
  createdAt: string
}

export interface Script {
  id: string
  systemId: string
  districtId: string
  userId: string
  title: string
  kind: ScriptKind
  initVersionId?: string | null
  remark: string
  recordedAt: string
  sortOrder: number
  archived?: boolean
  share?: ScriptShare
  shareDistrictIds?: string[]
  encoding?: ScriptEncoding
  createdAt: string
  updatedAt: string
}

export interface ReleaseFile {
  userId: string
  userName: string
  districtId?: string
  districtName: string
  dbName: string
  fileName: string
  scriptIds: string[]
  scriptTitles: string[]
  systemId?: string
  systemName?: string
  execOrder?: number
}

export interface Release {
  id: string
  systemId: string
  systemName: string
  districtId: string | null
  name: string
  mode: ReleaseMode
  initVersionId?: string
  initVersionName?: string
  systemIds?: string[]
  rangeFrom?: string
  rangeTo?: string
  releasedAt: string
  exportPath: string
  files: ReleaseFile[]
  remark: string
}

export interface AppState {
  systems: System[]
  districts: District[]
  users: DbUser[]
  scripts: Script[]
  releases: Release[]
  initVersions: InitVersion[]
}

export interface AppConfig {
  dataDir: string
}

export interface ReleaseParams {
  systemId: string
  districtId?: string | null
  name: string
  mode: ReleaseMode
  initVersionId?: string
  initFileOrder?: string[]
  rangeFrom?: string
  rangeTo?: string
  releasedAt: string
  exportPath?: string
  remark?: string
  scriptIds?: string[]
}

export interface ScriptSearchHit {
  scriptId: string
  title: string
  start: number
  end: number
  line: number
  preview: string
}

export interface ReleasePreview {
  files: ReleaseFile[]
  scriptCount: number
  warnings: string[]
}
