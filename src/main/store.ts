import { app, dialog, shell } from 'electron'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  rmSync
} from 'fs'
import { join } from 'path'
import type {
  AppConfig,
  AppState,
  DbUser,
  District,
  InitVersion,
  Release,
  ReleaseParams,
  Script,
  ScriptKind,
  ScriptSearchHit,
  ScriptShare,
  System
} from '@shared/types'
import { normalizeEncoding, type ScriptEncoding } from '@shared/encoding'
import { decodeBuffer, detectEncoding, encodeText } from './textEncoding'
import {
  ALL_DISTRICT_CODE,
  ALL_DISTRICT_NAME,
  buildInitReleaseFiles,
  buildMergedSql,
  buildReleaseFiles,
  collectShareWarnings,
  formatStamp,
  isAllDistrict,
  safeFileName,
  selectScripts,
  targetDistrictIds,
  uniqueSqlFileName
} from '@shared/release'

const EMPTY: AppState = {
  systems: [],
  districts: [],
  users: [],
  scripts: [],
  releases: [],
  initVersions: []
}

function uniqueDirName(parent: string, base: string): string {
  const stem = base.trim() || 'export'
  if (!existsSync(join(parent, stem))) return stem
  let index = 1
  while (existsSync(join(parent, `${stem}_${index}`))) index++
  return `${stem}_${index}`
}

function nowIso(): string {
  return new Date().toISOString()
}

function id(): string {
  return crypto.randomUUID()
}

function hitPreview(line: string, matchStart: number, matchLen: number, max = 120): string {
  const raw = line.replace(/\t/g, ' ')
  if (raw.length <= max) return raw
  const pad = Math.max(0, Math.floor((max - matchLen) / 2))
  let from = Math.max(0, matchStart - pad)
  let to = Math.min(raw.length, from + max)
  from = Math.max(0, to - max)
  return `${from > 0 ? '…' : ''}${raw.slice(from, to)}${to < raw.length ? '…' : ''}`
}

export class Store {
  private configPath: string
  private config: AppConfig
  private state: AppState = structuredClone(EMPTY)

  constructor() {
    this.configPath = join(app.getPath('userData'), 'config.json')
    this.config = this.readConfig()
    this.ensureDirs()
    this.state = this.readMeta()
    this.ensureDefaultDistricts()
    this.ensureSystemDbNames()
    this.ensureScriptSortOrders()
  }

  getConfig(): AppConfig {
    return { ...this.config }
  }

  getState(): AppState {
    this.ensureDefaultDistricts()
    this.ensureSystemDbNames()
    this.ensureScriptSortOrders()
    return structuredClone(this.state)
  }

  async chooseDataDir(): Promise<string | null> {
    const result = await dialog.showOpenDialog({
      title: '选择数据目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    this.setDataDir(result.filePaths[0])
    return this.config.dataDir
  }

  setDataDir(dir: string): AppConfig {
    const next = dir.trim()
    if (!next) throw new Error('请选择数据目录')
    this.config.dataDir = next
    this.writeJson(this.configPath, this.config)
    this.ensureDirs()
    this.state = this.readMeta()
    this.ensureDefaultDistricts()
    this.ensureSystemDbNames()
    this.ensureScriptSortOrders()
    return this.getConfig()
  }

  resetDataDir(): AppConfig {
    return this.setDataDir(join(app.getPath('documents'), 'SQL上线簿'))
  }

  async chooseExportDir(): Promise<string | null> {
    const result = await dialog.showOpenDialog({
      title: '选择导出目录',
      defaultPath: join(this.config.dataDir, 'exports'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  }

  async openPath(target: string): Promise<void> {
    if (!target) return
    await shell.openPath(target)
  }

  createSystem(input: { name: string; dbName?: string; remark?: string }): System {
    const name = input.name.trim()
    const dbName = input.dbName?.trim() ?? ''
    if (!name) throw new Error('请填写系统名称')
    if (!dbName) throw new Error('请填写库名')
    const item: System = {
      id: id(),
      name,
      dbName,
      remark: input.remark?.trim() ?? '',
      createdAt: nowIso()
    }
    this.state.systems.push(item)
    this.state.districts.push({
      id: id(),
      systemId: item.id,
      name: ALL_DISTRICT_NAME,
      code: ALL_DISTRICT_CODE,
      createdAt: nowIso()
    })
    this.saveMeta()
    return item
  }

  updateSystem(input: { id: string; name: string; dbName?: string; remark?: string }): System {
    const item = this.requireSystem(input.id)
    const name = input.name.trim()
    const dbName = (input.dbName ?? item.dbName ?? '').trim()
    if (!name) throw new Error('请填写系统名称')
    if (!dbName) throw new Error('请填写库名')
    item.name = name
    item.dbName = dbName
    item.remark = input.remark?.trim() ?? ''
    for (const user of this.state.users) {
      if (user.systemId === item.id) user.dbName = dbName
    }
    this.saveMeta()
    return item
  }

  reorderSystems(ids: string[]): System[] {
    const known = new Set(this.state.systems.map((item) => item.id))
    const unique = [...new Set(ids.filter((id) => known.has(id)))]
    if (!unique.length) throw new Error('系统顺序无效')
    const map = new Map(this.state.systems.map((item) => [item.id, item]))
    const ordered = unique.map((id) => map.get(id)!)
    const rest = this.state.systems.filter((item) => !unique.includes(item.id))
    this.state.systems = [...ordered, ...rest]
    this.saveMeta()
    return this.state.systems
  }

  reorderScripts(ids: string[]): void {
    const known = new Set(this.state.scripts.map((item) => item.id))
    const unique = [...new Set(ids.filter((id) => known.has(id)))]
    if (!unique.length) throw new Error('脚本顺序无效')
    const items = unique.map((id) => this.requireScript(id))
    const orders = items.map((item) => item.sortOrder).sort((a, b) => a - b)
    items.forEach((item, index) => {
      item.sortOrder = orders[index]
    })
    this.saveMeta()
  }

  deleteSystem(systemId: string): void {
    const scripts = this.state.scripts.filter((s) => s.systemId === systemId)
    this.state.systems = this.state.systems.filter((s) => s.id !== systemId)
    this.state.districts = this.state.districts.filter((d) => d.systemId !== systemId)
    this.state.users = this.state.users.filter((u) => u.systemId !== systemId)
    this.state.scripts = this.state.scripts.filter((s) => s.systemId !== systemId)
    this.state.releases = this.state.releases.filter((r) => r.systemId !== systemId)
    for (const script of scripts) this.removeScriptFile(script.id)
    this.saveMeta()
  }

  createDistrict(input: { systemId: string; name: string; code?: string }): District {
    this.requireSystem(input.systemId)
    const name = input.name.trim()
    if (!name) throw new Error('请填写区县名称')
    if (
      (name === ALL_DISTRICT_NAME || input.code?.trim() === ALL_DISTRICT_CODE) &&
      this.state.districts.some((d) => d.systemId === input.systemId && isAllDistrict(d))
    ) {
      throw new Error('该系统已有「全部区县」')
    }
    const item: District = {
      id: id(),
      systemId: input.systemId,
      name,
      code: input.code?.trim() ?? '',
      createdAt: nowIso()
    }
    this.state.districts.push(item)
    this.saveMeta()
    return item
  }

  updateDistrict(input: { id: string; name: string; code?: string }): District {
    const item = this.requireDistrict(input.id)
    const name = input.name.trim()
    if (!name) throw new Error('请填写区县名称')
    item.name = name
    if (!isAllDistrict(item)) item.code = input.code?.trim() ?? ''
    this.saveMeta()
    return item
  }

  deleteDistrict(districtId: string): void {
    const district = this.requireDistrict(districtId)
    if (isAllDistrict(district)) throw new Error('系统默认的「全部区县」不能删除')
    const scripts = this.state.scripts.filter((s) => s.districtId === districtId)
    if (scripts.length) {
      throw new Error('该区县下还有脚本，请先删除后再试')
    }
    this.state.users = this.state.users.filter((u) => u.districtId !== districtId)
    this.state.districts = this.state.districts.filter((d) => d.id !== districtId)
    this.saveMeta()
  }

  ensureDefaultUser(systemId: string, districtId: string): DbUser {
    this.requireSystem(systemId)
    this.requireDistrict(districtId)
    const system = this.requireSystem(systemId)
    const existing = this.state.users.find((item) => item.systemId === systemId && item.districtId === districtId)
    if (existing) {
      if (!existing.dbName?.trim() && system.dbName?.trim()) {
        existing.dbName = system.dbName.trim()
        this.saveMeta()
      }
      return existing
    }
    return this.createUser({
      systemId,
      districtId,
      name: system.dbName?.trim() || system.name || '默认',
      dbName: system.dbName?.trim() || ''
    })
  }

  createUser(input: {
    systemId: string
    districtId: string
    name: string
    dbName?: string
    remark?: string
  }): DbUser {
    this.requireSystem(input.systemId)
    this.requireDistrict(input.districtId)
    const name = input.name.trim()
    if (!name) throw new Error('请填写用户名称')
    const system = this.requireSystem(input.systemId)
    const item: DbUser = {
      id: id(),
      systemId: input.systemId,
      districtId: input.districtId,
      name,
      dbName: input.dbName?.trim() || system.dbName?.trim() || '',
      remark: input.remark?.trim() ?? '',
      createdAt: nowIso()
    }
    this.state.users.push(item)
    this.saveMeta()
    return item
  }

  updateUser(input: { id: string; name: string; dbName?: string; remark?: string }): DbUser {
    const item = this.requireUser(input.id)
    const name = input.name.trim()
    if (!name) throw new Error('请填写用户名称')
    item.name = name
    if (typeof input.dbName === 'string') item.dbName = input.dbName.trim()
    item.remark = input.remark?.trim() ?? ''
    this.saveMeta()
    return item
  }

  deleteUser(userId: string): void {
    if (this.state.scripts.some((s) => s.userId === userId)) {
      throw new Error('该用户下还有脚本，请先删除后再试')
    }
    this.state.users = this.state.users.filter((u) => u.id !== userId)
    this.saveMeta()
  }

  createScript(input: {
    userId: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    content?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
    initVersionId?: string | null
  }): Script {
    const user = this.requireUser(input.userId)
    const title = input.title.trim()
    if (!title) throw new Error('请填写脚本标题')
    const ts = nowIso()
    const peers = this.state.scripts.filter((s) => s.systemId === user.systemId)
    const sortOrder = peers.length ? Math.min(...peers.map((s) => s.sortOrder)) - 1 : 0
    const item: Script = {
      id: id(),
      systemId: user.systemId,
      districtId: user.districtId,
      userId: user.id,
      title,
      kind: input.kind,
      initVersionId: input.kind === 'init' ? input.initVersionId || null : null,
      remark: input.remark?.trim() ?? '',
      recordedAt: input.recordedAt || ts,
      sortOrder,
      archived: false,
      share: input.share || 'all',
      shareDistrictIds: input.share === 'selected' ? input.shareDistrictIds ?? [] : [],
      encoding: 'utf-8',
      createdAt: ts,
      updatedAt: ts
    }
    this.state.scripts.push(item)
    this.writeScriptFile(item.id, input.content ?? '')
    this.saveMeta()
    return item
  }

  updateScript(input: {
    id: string
    title: string
    kind: ScriptKind
    remark?: string
    recordedAt?: string
    share?: ScriptShare
    shareDistrictIds?: string[]
    initVersionId?: string | null
  }): Script {
    const item = this.requireScript(input.id)
    this.assertWritable(item)
    const title = input.title.trim()
    if (!title) throw new Error('请填写脚本标题')
    item.title = title
    item.kind = input.kind
    item.initVersionId = input.kind === 'init' ? input.initVersionId || null : null
    item.remark = input.remark?.trim() ?? ''
    if (input.recordedAt) item.recordedAt = input.recordedAt
    if (input.share) {
      item.share = input.share
      item.shareDistrictIds =
        input.share === 'selected'
          ? input.shareDistrictIds?.length
            ? input.shareDistrictIds
            : [item.districtId]
          : []
    }
    item.updatedAt = nowIso()
    this.saveMeta()
    return item
  }

  deleteScript(scriptId: string): void {
    const item = this.requireScript(scriptId)
    this.assertWritable(item)
    this.state.scripts = this.state.scripts.filter((s) => s.id !== scriptId)
    this.removeScriptFile(scriptId)
    this.saveMeta()
  }

  getScriptContent(scriptId: string, encoding?: ScriptEncoding): string {
    if (!this.state.scripts.some((item) => item.id === scriptId)) return ''
    const path = this.scriptPath(scriptId)
    if (!existsSync(path)) return ''
    const buf = readFileSync(path)
    const item = this.state.scripts.find((s) => s.id === scriptId)
    const used = encoding || item?.encoding || detectEncoding(buf)
    return decodeBuffer(buf, used).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  }

  saveScriptContent(input: { id: string; content: string; encoding?: ScriptEncoding }): Script {
    const item = this.requireScript(input.id)
    this.assertWritable(item)
    if (input.encoding) item.encoding = normalizeEncoding(input.encoding)
    this.writeScriptFile(item.id, input.content, item.encoding)
    item.updatedAt = nowIso()
    this.saveMeta()
    return item
  }

  setScriptEncoding(input: { id: string; encoding: ScriptEncoding }): Script {
    const item = this.requireScript(input.id)
    item.encoding = normalizeEncoding(input.encoding)
    item.updatedAt = nowIso()
    this.saveMeta()
    return item
  }

  searchScripts(input: {
    systemId: string
    query: string
    matchCase?: boolean
    wholeWord?: boolean
  }): ScriptSearchHit[] {
    const query = input.query
    if (!query) return []
    const hits: ScriptSearchHit[] = []
    const scripts = this.state.scripts.filter((item) => item.systemId === input.systemId)
    for (const script of scripts) {
      const content = this.getScriptContent(script.id)
      const hay = input.matchCase ? content : content.toLowerCase()
      const needle = input.matchCase ? query : query.toLowerCase()
      let from = 0
      while (from <= hay.length - needle.length) {
        const index = hay.indexOf(needle, from)
        if (index < 0) break
        const leftOk = !input.wholeWord || !/[A-Za-z0-9_\u4e00-\u9fff]/.test(content[index - 1] ?? '')
        const rightOk = !input.wholeWord || !/[A-Za-z0-9_\u4e00-\u9fff]/.test(content[index + needle.length] ?? '')
        if (leftOk && rightOk) {
          const pre = content.slice(0, index)
          const lines = pre.split('\n')
          const lineStart = content.lastIndexOf('\n', index - 1) + 1
          let lineEnd = content.indexOf('\n', index)
          if (lineEnd < 0) lineEnd = content.length
          const line = content.slice(lineStart, lineEnd)
          hits.push({
            scriptId: script.id,
            title: script.title,
            start: index,
            end: index + query.length,
            line: lines.length,
            preview: hitPreview(line, index - lineStart, query.length)
          })
          if (hits.length >= 200) return hits
        }
        from = index + 1
      }
    }
    return hits
  }

  setScriptArchived(input: { id: string; archived: boolean }): Script {
    const item = this.requireScript(input.id)
    item.archived = Boolean(input.archived)
    item.updatedAt = nowIso()
    this.saveMeta()
    return item
  }

  async importScripts(userId: string): Promise<Script[]> {
    this.requireUser(userId)
    const result = await dialog.showOpenDialog({
      title: '导入 SQL 文件',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'SQL', extensions: ['sql'] }]
    })
    if (result.canceled) return []
    const created: Script[] = []
    for (const file of result.filePaths) {
      const content = readFileSync(file, 'utf8')
      const base = file.replace(/^.*[\\/]/, '').replace(/\.sql$/i, '')
      created.push(
        this.createScript({
          userId,
          title: base,
          kind: 'incremental',
          content
        })
      )
    }
    return created
  }

  createInitVersion(input: { name: string; remark?: string }): InitVersion {
    const name = input.name.trim()
    if (!name) throw new Error('请填写版本名称')
    if (this.state.initVersions.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('该版本名称已存在')
    }
    const item: InitVersion = {
      id: id(),
      name,
      remark: input.remark?.trim() ?? '',
      createdAt: nowIso()
    }
    this.state.initVersions.unshift(item)
    this.saveMeta()
    return item
  }

  updateInitVersion(input: { id: string; name: string; remark?: string }): InitVersion {
    const item = this.state.initVersions.find((version) => version.id === input.id)
    if (!item) throw new Error('初始化版本不存在')
    const name = input.name.trim()
    if (!name) throw new Error('请填写版本名称')
    if (
      this.state.initVersions.some(
        (version) => version.id !== item.id && version.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      throw new Error('该版本名称已存在')
    }
    item.name = name
    item.remark = input.remark?.trim() ?? ''
    this.saveMeta()
    return item
  }

  deleteInitVersion(versionId: string): void {
    if (this.state.scripts.some((script) => script.initVersionId === versionId)) {
      throw new Error('还有脚本使用该版本，请先改脚本再删')
    }
    const before = this.state.initVersions.length
    this.state.initVersions = this.state.initVersions.filter((item) => item.id !== versionId)
    if (this.state.initVersions.length === before) throw new Error('初始化版本不存在')
    this.saveMeta()
  }

  private requireInitVersion(id: string): InitVersion {
    const item = this.state.initVersions.find((version) => version.id === id)
    if (!item) throw new Error('请选择初始化版本')
    return item
  }

  previewRelease(params: ReleaseParams) {
    if (params.mode === 'init') {
      if (!params.initVersionId) {
        return { files: [], scriptCount: 0, warnings: ['请选择初始化版本'], systemName: '' }
      }
      const version = this.requireInitVersion(params.initVersionId)
      const scripts = selectScripts(this.state, params)
      const files = buildInitReleaseFiles(
        scripts,
        this.state.systems,
        this.state.users,
        version.name,
        params.initFileOrder
      )
      const warnings: string[] = []
      if (!files.length) warnings.push('该版本下没有可导出的初始化脚本')
      return {
        files,
        scriptCount: scripts.length,
        warnings,
        systemName: version.name
      }
    }

    const system = this.requireSystem(params.systemId)
    const scripts = selectScripts(this.state, params)
    const districts = this.state.districts.filter((d) => d.systemId === params.systemId)
    for (const script of scripts) {
      let targets = targetDistrictIds(script, districts)
      if (params.districtId) targets = targets.filter((id) => id === params.districtId)
      for (const districtId of targets) {
        this.ensureDefaultUser(params.systemId, districtId)
      }
    }
    const users = this.state.users.filter((u) => u.systemId === params.systemId)
    const files = buildReleaseFiles(
      scripts,
      users,
      districts,
      params.releasedAt || nowIso(),
      params.districtId,
      system.dbName
    )
    const warnings = collectShareWarnings(scripts, users, districts, params.districtId)
    if (!files.length) warnings.push('当前条件下没有可导出的脚本')
    return {
      files,
      scriptCount: scripts.length,
      warnings,
      systemName: system.name
    }
  }

  executeRelease(params: ReleaseParams): Release {
    const name = params.name.trim()
    if (!name) throw new Error('请填写上线标记')
    const releasedAt = params.releasedAt || nowIso()
    const preview = this.previewRelease({ ...params, releasedAt })
    if (!preview.files.length) throw new Error(preview.warnings[0] || '当前条件下没有可导出的脚本')

    const initVersion = params.mode === 'init' && params.initVersionId ? this.requireInitVersion(params.initVersionId) : null
    const system = params.mode === 'init' ? this.state.systems.find((item) => item.id === params.systemId) : this.requireSystem(params.systemId)
    const parentDir = params.exportPath?.trim() || join(this.config.dataDir, 'exports')
    const folderBase =
      params.mode === 'init' && initVersion
        ? safeFileName(initVersion.name)
        : `${formatStamp(releasedAt, 'folder')}-${safeFileName(name)}`
    mkdirSync(parentDir, { recursive: true })
    const exportPath = join(parentDir, uniqueDirName(parentDir, folderBase))
    mkdirSync(exportPath, { recursive: true })
    const usedOnDisk = new Set<string>()
    const existsOnDisk = (fileName: string) => existsSync(join(exportPath, fileName))

    const district = params.districtId ? this.state.districts.find((d) => d.id === params.districtId) : null
    const writtenFiles = []

    for (const file of preview.files) {
      const user = file.userId ? this.state.users.find((item) => item.id === file.userId) : undefined
      const scripts = file.scriptIds.map((scriptId) => {
        const meta = this.requireScript(scriptId)
        return {
          title: meta.title,
          kind: meta.kind,
          recordedAt: meta.recordedAt,
          remark: meta.remark,
          content: this.getScriptContent(scriptId)
        }
      })
      const fileSystem = file.systemId ? this.state.systems.find((item) => item.id === file.systemId) : system
      const sql = buildMergedSql({
        systemName: file.systemName || fileSystem?.name || system?.name || '',
        districtName: file.districtName || district?.name || '',
        userName: user?.name || file.userName || '',
        dbName: file.dbName || fileSystem?.dbName || system?.dbName || '',
        releaseName: initVersion ? `初始化 ${initVersion.name}` : name,
        mode: params.mode,
        rangeFrom: params.rangeFrom,
        rangeTo: params.rangeTo,
        releasedAt,
        scripts
      })
      const fileName = uniqueSqlFileName(file.fileName, usedOnDisk, existsOnDisk)
      writeFileSync(join(exportPath, fileName), sql, 'utf8')
      writtenFiles.push({ ...file, fileName })
    }

    const involved = Array.from(
      new Set(writtenFiles.map((file) => file.systemId).filter((id): id is string => Boolean(id)))
    )
    const release: Release = {
      id: id(),
      systemId: system?.id || involved[0] || params.systemId,
      systemName: system?.name || initVersion?.name || '',
      districtId: params.mode === 'init' ? null : params.districtId ?? null,
      name,
      mode: params.mode,
      initVersionId: initVersion?.id,
      initVersionName: initVersion?.name,
      systemIds: involved,
      rangeFrom: params.rangeFrom,
      rangeTo: params.rangeTo,
      releasedAt,
      exportPath,
      files: writtenFiles,
      remark: params.remark?.trim() ?? ''
    }
    this.state.releases.unshift(release)
    const archivedIds = new Set(writtenFiles.flatMap((file) => file.scriptIds))
    const ts = nowIso()
    for (const script of this.state.scripts) {
      if (!archivedIds.has(script.id) || script.archived) continue
      script.archived = true
      script.updatedAt = ts
    }
    this.saveMeta()
    return release
  }

  deleteRelease(releaseId: string): void {
    this.state.releases = this.state.releases.filter((r) => r.id !== releaseId)
    this.saveMeta()
  }

  private readConfig(): AppConfig {
    if (existsSync(this.configPath)) {
      try {
        return JSON.parse(readFileSync(this.configPath, 'utf8')) as AppConfig
      } catch {
        /* fall through */
      }
    }
    const dataDir = join(app.getPath('documents'), 'SQL上线簿')
    const config = { dataDir }
    mkdirSync(app.getPath('userData'), { recursive: true })
    this.writeJson(this.configPath, config)
    return config
  }

  private ensureDirs(): void {
    mkdirSync(this.config.dataDir, { recursive: true })
    mkdirSync(join(this.config.dataDir, 'scripts'), { recursive: true })
    mkdirSync(join(this.config.dataDir, 'exports'), { recursive: true })
  }

  private ensureDefaultDistricts(): void {
    let changed = false
    for (const system of this.state.systems) {
      const existing = this.state.districts.find(
        (item) => item.systemId === system.id && isAllDistrict(item)
      )
      if (existing) {
        if (existing.code !== ALL_DISTRICT_CODE) {
          existing.code = ALL_DISTRICT_CODE
          changed = true
        }
        continue
      }
      this.state.districts.unshift({
        id: id(),
        systemId: system.id,
        name: ALL_DISTRICT_NAME,
        code: ALL_DISTRICT_CODE,
        createdAt: nowIso()
      })
      changed = true
    }
    if (changed) this.saveMeta()
  }

  private ensureSystemDbNames(): void {
    let changed = false
    for (const system of this.state.systems) {
      if (system.dbName?.trim()) continue
      const fromUser = this.state.users.find((item) => item.systemId === system.id && item.dbName?.trim())
      system.dbName = fromUser?.dbName?.trim() ?? ''
      changed = true
    }
    if (changed) this.saveMeta()
  }

  private ensureScriptSortOrders(): void {
    const missing = this.state.scripts.some((item) => typeof item.sortOrder !== 'number' || Number.isNaN(item.sortOrder))
    if (!missing) return
    const ranked = [...this.state.scripts].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    const order = new Map(ranked.map((item, index) => [item.id, index]))
    for (const item of this.state.scripts) {
      item.sortOrder = order.get(item.id) ?? 0
    }
    this.saveMeta()
  }

  private metaPath(): string {
    return join(this.config.dataDir, 'meta.json')
  }

  private readMeta(): AppState {
    const path = this.metaPath()
    if (!existsSync(path)) return structuredClone(EMPTY)
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<AppState>
      return {
        systems: (parsed.systems ?? []).map((item) => ({
          ...item,
          dbName: typeof item.dbName === 'string' ? item.dbName : ''
        })),
        districts: parsed.districts ?? [],
        users: parsed.users ?? [],
        scripts: (parsed.scripts ?? []).map((item) => ({
          ...item,
          sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : Number.NaN
        })),
        releases: parsed.releases ?? [],
        initVersions: parsed.initVersions ?? []
      }
    } catch {
      return structuredClone(EMPTY)
    }
  }

  private saveMeta(): void {
    this.writeJson(this.metaPath(), this.state)
  }

  private writeJson(path: string, data: unknown): void {
    const tmp = `${path}.tmp`
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    if (existsSync(path)) unlinkSync(path)
    renameSync(tmp, path)
  }

  private scriptPath(scriptId: string): string {
    return join(this.config.dataDir, 'scripts', `${scriptId}.sql`)
  }

  private writeScriptFile(scriptId: string, content: string, encoding?: ScriptEncoding): void {
    const item = this.state.scripts.find((s) => s.id === scriptId)
    writeFileSync(this.scriptPath(scriptId), encodeText(content, encoding || item?.encoding))
  }

  private removeScriptFile(scriptId: string): void {
    const path = this.scriptPath(scriptId)
    if (existsSync(path)) rmSync(path)
  }

  private requireSystem(id: string): System {
    const item = this.state.systems.find((s) => s.id === id)
    if (!item) throw new Error('系统不存在')
    return item
  }

  private requireDistrict(id: string): District {
    const item = this.state.districts.find((d) => d.id === id)
    if (!item) throw new Error('区县不存在')
    return item
  }

  private requireUser(id: string): DbUser {
    const item = this.state.users.find((u) => u.id === id)
    if (!item) throw new Error('用户不存在')
    return item
  }

  private requireScript(id: string): Script {
    const item = this.state.scripts.find((s) => s.id === id)
    if (!item) throw new Error('脚本不存在')
    return item
  }

  private assertWritable(item: Script): void {
    if (item.archived) throw new Error('脚本已归档，解锁后才能修改')
  }
}
