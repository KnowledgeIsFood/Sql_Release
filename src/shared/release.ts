import type {
  AppState,
  DbUser,
  District,
  Release,
  ReleaseFile,
  ReleaseMode,
  ReleaseParams,
  Script,
  ScriptKind,
  ScriptShare,
  System
} from './types'

export const MODE_LABEL: Record<ReleaseMode, string> = {
  range: '时间范围',
  full: '全量上线',
  init: '数据库初始化版'
}

export function endOfDay(isoDate: string): number {
  const d = new Date(isoDate)
  if (Number.isNaN(d.getTime())) return Date.now()
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) d.setHours(23, 59, 59, 999)
  return d.getTime()
}

export function startOfDay(isoDate: string): number {
  const d = new Date(isoDate)
  if (Number.isNaN(d.getTime())) return 0
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function selectScripts(
  state: AppState,
  params: Pick<ReleaseParams, 'systemId' | 'districtId' | 'mode' | 'rangeFrom' | 'rangeTo' | 'scriptIds'>
): Script[] {
  let list = state.scripts.filter((s) => s.systemId === params.systemId)
  if (params.districtId) {
    list = list.filter((s) => scriptAppliesToDistrict(s, params.districtId as string))
  }

  if (params.mode === 'init') {
    list = list.filter((s) => s.kind === 'init')
  } else {
    list = list.filter((s) => s.kind === 'incremental')
    if (params.mode === 'range') {
      const from = params.rangeFrom ? startOfDay(params.rangeFrom) : 0
      const to = params.rangeTo ? endOfDay(params.rangeTo) : Date.now()
      list = list.filter((s) => {
        const t = new Date(s.recordedAt).getTime()
        return t >= from && t <= to
      })
    }
  }

  if (params.scriptIds) {
    const allow = new Set(params.scriptIds)
    list = list.filter((s) => allow.has(s.id))
  }

  return list.sort((a, b) => {
    const time = a.recordedAt.localeCompare(b.recordedAt)
    if (time !== 0) return time
    return a.title.localeCompare(b.title, 'zh')
  })
}

export function safeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'unnamed'
}

export function uniqueSqlFileName(
  base: string,
  used: Set<string>,
  existsOnDisk?: (name: string) => boolean
): string {
  const stem = base.replace(/\.sql$/i, '')
  const blocked = (name: string) => used.has(name.toLowerCase()) || Boolean(existsOnDisk?.(name))
  let name = `${stem}.sql`
  if (!blocked(name)) {
    used.add(name.toLowerCase())
    return name
  }
  let index = 1
  while (blocked(`${stem}_${index}.sql`)) index++
  name = `${stem}_${index}.sql`
  used.add(name.toLowerCase())
  return name
}

/** 库名_yyyyMMdd，同一天已有则追加 _1、_2… */
export function nextDatedDbTitle(dbName: string, existingTitles: string[], at = new Date()): string {
  const stamp = formatStamp(at.toISOString(), 'file')
  const base = `${safeFileName(dbName)}_${stamp}`
  const used = new Set(existingTitles.map((item) => item.trim().toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  let index = 1
  while (used.has(`${base}_${index}`.toLowerCase())) index++
  return `${base}_${index}`
}

export function isDatedDbTitle(title: string, dbName: string): boolean {
  const base = safeFileName(dbName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${base}_\\d{8}(_\\d+)?$`, 'i').test(title.trim())
}

export function systemDbName(system?: Pick<System, 'name' | 'dbName'> | null, fallback = ''): string {
  return system?.dbName?.trim() || fallback.trim() || system?.name?.trim() || 'db'
}

export function formatStamp(iso: string, pattern: 'date' | 'file' | 'folder' | 'display' = 'date'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (pattern === 'file' || pattern === 'date') return `${y}${m}${day}`
  if (pattern === 'folder') return `${y}${m}${day}-${hh}${mm}`
  return `${y}-${m}-${day} ${hh}:${mm}`
}

export const ALL_DISTRICT_NAME = '全部区县'
export const ALL_DISTRICT_CODE = '__all__'

export function isAllDistrict(district: District): boolean {
  return district.code === ALL_DISTRICT_CODE || district.name === ALL_DISTRICT_NAME
}

/** 上线范围：全部区县视为整个系统，不按区县过滤。 */
export function releaseScopeDistrictId(districtId: string | null | undefined, districts: District[]): string | null {
  if (!districtId) return null
  const district = districts.find((item) => item.id === districtId)
  if (!district || isAllDistrict(district)) return null
  return districtId
}

export function scriptIsUnreleased(
  script: Script,
  scopeDistrictId: string | null,
  districts: District[],
  releasedDistrictIds: Set<string>
): boolean {
  const targets = targetDistrictIds(script, districts)
  const scoped = scopeDistrictId ? targets.filter((id) => id === scopeDistrictId) : targets
  if (!scoped.length) return false
  return scoped.some((id) => !releasedDistrictIds.has(id))
}

export function sortDistricts(list: District[]): District[] {
  return [...list].sort((a, b) => {
    const av = isAllDistrict(a) ? 0 : 1
    const bv = isAllDistrict(b) ? 0 : 1
    if (av !== bv) return av - bv
    return a.createdAt.localeCompare(b.createdAt)
  })
}

export function selectedShareDistrictIds(script: Pick<Script, 'districtId' | 'share' | 'shareDistrictIds'>): string[] {
  const ids = script.shareDistrictIds ?? []
  return ids.length ? ids : [script.districtId]
}

export function editorDistrictSelection(
  script: Pick<Script, 'districtId' | 'share' | 'shareDistrictIds'>,
  districts: District[]
): string[] {
  const allDistrict = districts.find((item) => isAllDistrict(item))
  const realIds = districts.filter((item) => !isAllDistrict(item)).map((item) => item.id)
  const share = scriptShare(script as Script)
  if (share === 'all') return allDistrict ? [allDistrict.id] : realIds
  if (share === 'current') return [script.districtId]
  return selectedShareDistrictIds(script).filter((id) => realIds.includes(id))
}

export function shareFromSelection(
  ids: string[],
  districts: District[],
  originId: string
): { share: ScriptShare; shareDistrictIds: string[] } {
  const allDistrict = districts.find((item) => isAllDistrict(item))
  const realIds = districts.filter((item) => !isAllDistrict(item)).map((item) => item.id)
  if (allDistrict && ids.includes(allDistrict.id)) {
    return { share: 'all', shareDistrictIds: [] }
  }
  const selectedReal = ids.filter((id) => realIds.includes(id))
  if (!selectedReal.length) {
    return { share: 'all', shareDistrictIds: [] }
  }
  if (selectedReal.length === 1 && selectedReal[0] === originId) {
    return { share: 'current', shareDistrictIds: [] }
  }
  return { share: 'selected', shareDistrictIds: selectedReal }
}

export function toggleDistrictSelection(
  districtId: string,
  currentIds: string[],
  districts: District[],
  originId: string
): { share: ScriptShare; shareDistrictIds: string[]; selectedIds: string[] } {
  const allDistrict = districts.find((item) => isAllDistrict(item))
  const realIds = districts.filter((item) => !isAllDistrict(item)).map((item) => item.id)
  const checked = currentIds.includes(districtId)

  // 已选中的不能再次点击取消
  if (checked) {
    const normalized = shareFromSelection(currentIds, districts, originId)
    return {
      ...normalized,
      selectedIds: editorDistrictSelection(
        { districtId: originId, share: normalized.share, shareDistrictIds: normalized.shareDistrictIds },
        districts
      )
    }
  }

  let next: string[]
  if (allDistrict && districtId === allDistrict.id) {
    next = [allDistrict.id]
  } else {
    next = [...currentIds.filter((id) => !allDistrict || id !== allDistrict.id), districtId]
    // 各个具体区县都选中时，改为只选「全部区县」
    if (allDistrict && realIds.length > 0 && realIds.every((id) => next.includes(id))) {
      next = [allDistrict.id]
    }
  }

  const normalized = shareFromSelection(next, districts, originId)
  return {
    ...normalized,
    selectedIds: editorDistrictSelection(
      { districtId: originId, share: normalized.share, shareDistrictIds: normalized.shareDistrictIds },
      districts
    )
  }
}

export function scriptShare(script: Script): ScriptShare {
  return script.share || 'current'
}

export function scriptAppliesToDistrict(script: Script, districtId: string): boolean {
  const share = scriptShare(script)
  if (share === 'all') return true
  if (share === 'selected') return selectedShareDistrictIds(script).includes(districtId)
  return script.districtId === districtId
}

export function targetDistrictIds(script: Script, districts: District[]): string[] {
  const inSystem = districts.filter((item) => item.systemId === script.systemId && !isAllDistrict(item))
  const share = scriptShare(script)
  if (share === 'all') return inSystem.map((item) => item.id)
  if (share === 'selected') {
    const allow = new Set(selectedShareDistrictIds(script))
    return inSystem.filter((item) => allow.has(item.id)).map((item) => item.id)
  }
  const current = districts.find((item) => item.id === script.districtId)
  if (current && isAllDistrict(current)) return inSystem.map((item) => item.id)
  return [script.districtId]
}

export function resolveUserForDistrict(script: Script, districtId: string, users: DbUser[]): DbUser | undefined {
  const origin = users.find((item) => item.id === script.userId)
  const inDistrict = users.filter((item) => item.districtId === districtId && item.systemId === script.systemId)
  if (origin?.districtId === districtId) return origin
  if (!origin) return inDistrict[0]
  return inDistrict.find((item) => item.name === origin.name) || inDistrict.find((item) => item.dbName === origin.dbName)
}

export function shareLabel(script: Script, districts: District[]): string {
  const share = scriptShare(script)
  if (share === 'all') return '全部区县'
  if (share === 'selected') {
    const names = selectedShareDistrictIds(script)
      .map((id) => districts.find((item) => item.id === id)?.name)
      .filter(Boolean)
    return names.length ? names.join('、') : '指定区县'
  }
  return districts.find((item) => item.id === script.districtId)?.name || '当前区县'
}

export function previewSql(text: string, lines = 4): string {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return '（空脚本）'
  const parts = normalized.split('\n')
  return parts.slice(0, lines).join('\n') + (parts.length > lines ? '\n…' : '')
}

export function buildReleaseFiles(
  scripts: Script[],
  users: DbUser[],
  districts: District[],
  releasedAt: string,
  scopeDistrictId?: string | null,
  dbName?: string
): ReleaseFile[] {
  const grouped = new Map<string, Script[]>()

  for (const script of scripts) {
    let targets = targetDistrictIds(script, districts)
    if (scopeDistrictId) targets = targets.filter((id) => id === scopeDistrictId)
    for (const districtId of targets) {
      const user = resolveUserForDistrict(script, districtId, users)
      if (!user) continue
      const list = grouped.get(user.id) ?? []
      if (!list.some((item) => item.id === script.id)) list.push(script)
      grouped.set(user.id, list)
    }
  }

  const date = formatStamp(releasedAt, 'file')
  const usedNames = new Set<string>()
  const files: ReleaseFile[] = []
  const districtMap = new Map(districts.map((item) => [item.id, item]))

  for (const [userId, list] of grouped) {
    const user = users.find((item) => item.id === userId)
    if (!user) continue
    const district = districtMap.get(user.districtId)
    const fileDbName = systemDbName({ name: user.dbName, dbName: dbName || user.dbName }, user.dbName)
    const fileName = uniqueSqlFileName(`${safeFileName(fileDbName)}_${date}`, usedNames)
    files.push({
      userId,
      userName: user.name,
      districtId: user.districtId,
      districtName: district?.name ?? '',
      dbName: fileDbName,
      fileName,
      scriptIds: list.map((item) => item.id),
      scriptTitles: list.map((item) => item.title)
    })
  }

  return files.sort(
    (a, b) =>
      a.districtName.localeCompare(b.districtName, 'zh') || a.userName.localeCompare(b.userName, 'zh')
  )
}

export function collectShareWarnings(
  scripts: Script[],
  users: DbUser[],
  districts: District[],
  scopeDistrictId?: string | null
): string[] {
  const warnings: string[] = []
  for (const script of scripts) {
    let targets = targetDistrictIds(script, districts)
    if (scopeDistrictId) targets = targets.filter((id) => id === scopeDistrictId)
    for (const districtId of targets) {
      if (resolveUserForDistrict(script, districtId, users)) continue
      const district = districts.find((item) => item.id === districtId)
      warnings.push(`「${script.title}」在${district?.name || '区县'}没有同名用户，已跳过`)
    }
  }
  return [...new Set(warnings)]
}

export function buildMergedSql(options: {
  systemName: string
  districtName: string
  userName: string
  dbName: string
  releaseName: string
  mode: ReleaseMode
  rangeFrom?: string
  rangeTo?: string
  releasedAt: string
  scripts: Array<{ title: string; kind: ScriptKind; recordedAt: string; remark: string; content: string }>
}): string {
  const modeText =
    options.mode === 'range' && options.rangeFrom && options.rangeTo
      ? `${MODE_LABEL[options.mode]} ${options.rangeFrom} ~ ${options.rangeTo}`
      : MODE_LABEL[options.mode]

  const header = [
    `-- ============================================================`,
    `-- SQL 上线簿 导出`,
    `-- 系统：${options.systemName}`,
    `-- 区县：${options.districtName || '-'}`,
    `-- 用户：${options.userName}`,
    `-- 库名：${options.dbName}`,
    `-- 上线标记：${options.releaseName}`,
    `-- 方式：${modeText}`,
    `-- 上线时间：${formatStamp(options.releasedAt, 'display')}`,
    `-- 脚本数量：${options.scripts.length}`,
    `-- ============================================================`,
    ``
  ]

  const bodies = options.scripts.map((script, index) => {
    const lines = [
      `-- ------------------------------------------------------------`,
      `-- [${index + 1}/${options.scripts.length}] ${script.title}`,
      `-- 类型：${script.kind === 'init' ? '初始化' : '增量'}`,
      `-- 记录时间：${formatStamp(script.recordedAt, 'display')}`
    ]
    if (script.remark) lines.push(`-- 备注：${script.remark}`)
    lines.push(`-- ------------------------------------------------------------`, script.content.replace(/\s+$/, ''), '')
    return lines.join('\n')
  })

  return `${header.join('\n')}${bodies.join('\n\n')}\n`.replace(/\n{3,}/g, '\n\n')
}

export interface ScriptReleaseHit {
  releaseId: string
  name: string
  releasedAt: string
}

export function buildScriptReleaseIndex(releases: Release[]): Map<string, ScriptReleaseHit[]> {
  const map = new Map<string, ScriptReleaseHit[]>()
  for (const release of releases) {
    const seen = new Set<string>()
    for (const file of release.files) {
      for (const id of file.scriptIds) {
        if (seen.has(id)) continue
        seen.add(id)
        const list = map.get(id) ?? []
        list.push({
          releaseId: release.id,
          name: release.name,
          releasedAt: release.releasedAt
        })
        map.set(id, list)
      }
    }
  }
  return map
}

export function buildDistrictReleaseIndex(
  releases: Release[],
  users: DbUser[],
  districts: District[]
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>()
  const userMap = new Map(users.map((item) => [item.id, item]))
  const nameToId = new Map(districts.map((item) => [item.name, item.id]))
  for (const release of releases) {
    for (const file of release.files) {
      const districtId = file.districtId || userMap.get(file.userId)?.districtId || nameToId.get(file.districtName)
      if (!districtId) continue
      for (const scriptId of file.scriptIds) {
        const set = map.get(scriptId) ?? new Set<string>()
        set.add(districtId)
        map.set(scriptId, set)
      }
    }
  }
  return map
}
