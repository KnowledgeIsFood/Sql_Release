import type {
  AppState,
  DbUser,
  District,
  Release,
  ReleaseFile,
  ReleaseMode,
  ReleaseParams,
  Script,
  ScriptKind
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
    list = list.filter((s) => s.districtId === params.districtId)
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

export function buildReleaseFiles(
  scripts: Script[],
  users: DbUser[],
  districts: District[],
  releasedAt: string
): ReleaseFile[] {
  const userMap = new Map(users.map((u) => [u.id, u]))
  const districtMap = new Map(districts.map((d) => [d.id, d]))
  const grouped = new Map<string, Script[]>()

  for (const script of scripts) {
    const list = grouped.get(script.userId) ?? []
    list.push(script)
    grouped.set(script.userId, list)
  }

  const date = formatStamp(releasedAt, 'file')
  const usedNames = new Set<string>()
  const files: ReleaseFile[] = []

  for (const [userId, list] of grouped) {
    const user = userMap.get(userId)
    if (!user) continue
    const district = districtMap.get(user.districtId)
    const fileName = uniqueSqlFileName(`${safeFileName(user.dbName)}_${date}`, usedNames)
    files.push({
      userId,
      userName: user.name,
      districtName: district?.name ?? '',
      dbName: user.dbName,
      fileName,
      scriptIds: list.map((s) => s.id),
      scriptTitles: list.map((s) => s.title)
    })
  }

  return files.sort(
    (a, b) =>
      a.districtName.localeCompare(b.districtName, 'zh') || a.userName.localeCompare(b.userName, 'zh')
  )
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
