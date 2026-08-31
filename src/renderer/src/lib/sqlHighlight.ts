export type SqlTokenType =
  | 'text'
  | 'keyword'
  | 'function'
  | 'type'
  | 'string'
  | 'comment'
  | 'number'
  | 'operator'

export interface SqlToken {
  type: SqlTokenType
  value: string
}

const KEYWORDS = new Set(
  `
    add all alter and any as asc begin between by cascade case catch check close
    cluster coalesce collate column comment commit connect constraint create cross
    current cursor cycle database declare default delete desc distinct drop else
    elsif end except exclusive exec execute exists exit fetch first for foreign
    from full function go goto grant group having if immediate in index inner
    insert intersect into is isolation join key last left level like limit loop
    match merge minus mode next no not null of offset on only open option or
    order outer over partition percent primary procedure public raise range
    records references release rename replace restrict return revoke right
    rollback row rownum rows savepoint schema select set some start then to
    top tran transaction trigger truncate union unique update use using values
    view when whenever where while with within work xml
  `
    .trim()
    .split(/\s+/)
)

const FUNCTIONS = new Set(
  `
    abs avg cast ceil ceiling charindex coalesce concat convert count decode
    dense_rank floor getdate ifnull instr isnull lag lead length lower lpad
    ltrim max min nvl nvl2 now nullif number_format power rank replace round
    row_number rpad rtrim sign substr substring sum sysdate sys_guid to_char
    to_date to_number to_timestamp trim trunc upper year month day
  `
    .trim()
    .split(/\s+/)
)

const TYPES = new Set(
  `
    bigint binary bit blob bool boolean char clob date datetime datetime2
    decimal double float image int integer json long mediumint money nchar
    nclob number numeric nvarchar nvarchar2 raw real rowid serial smallint
    text time timestamp tinyint varchar varchar2 xml year
  `
    .trim()
    .split(/\s+/)
)

const CLASS_NAME: Record<SqlTokenType, string> = {
  text: 'sql-text',
  keyword: 'sql-keyword',
  function: 'sql-function',
  type: 'sql-type',
  string: 'sql-string',
  comment: 'sql-comment',
  number: 'sql-number',
  operator: 'sql-operator'
}

export function sqlClass(type: SqlTokenType): string {
  return CLASS_NAME[type]
}

function classifyWord(word: string): SqlTokenType {
  const key = word.toLowerCase()
  if (KEYWORDS.has(key)) return 'keyword'
  if (FUNCTIONS.has(key)) return 'function'
  if (TYPES.has(key)) return 'type'
  return 'text'
}

export function tokenizeSql(source: string): SqlToken[] {
  const tokens: SqlToken[] = []
  let i = 0
  const n = source.length

  const push = (type: SqlTokenType, value: string) => {
    if (!value) return
    const last = tokens[tokens.length - 1]
    if (last && last.type === type) last.value += value
    else tokens.push({ type, value })
  }

  while (i < n) {
    const ch = source[i]
    const next = source[i + 1]

    if (ch === '-' && next === '-') {
      let j = i + 2
      while (j < n && source[j] !== '\n') j++
      push('comment', source.slice(i, j))
      i = j
      continue
    }

    if (ch === '/' && next === '*') {
      let j = i + 2
      while (j < n && !(source[j] === '*' && source[j + 1] === '/')) j++
      j = Math.min(n, j + 2)
      push('comment', source.slice(i, j))
      i = j
      continue
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      let j = i + 1
      while (j < n) {
        if (source[j] === quote) {
          if (source[j + 1] === quote) {
            j += 2
            continue
          }
          j++
          break
        }
        j++
      }
      push('string', source.slice(i, j))
      i = j
      continue
    }

    if ((ch >= '0' && ch <= '9') || (ch === '.' && next >= '0' && next <= '9')) {
      let j = i + 1
      while (j < n && /[0-9.eExX]/.test(source[j])) j++
      push('number', source.slice(i, j))
      i = j
      continue
    }

    if (/[A-Za-z_#@$]/.test(ch) || (ch >= '\u4e00' && ch <= '\u9fff')) {
      let j = i + 1
      while (j < n && /[A-Za-z0-9_#@$]/.test(source[j])) j++
      const word = source.slice(i, j)
      push(classifyWord(word), word)
      i = j
      continue
    }

    if (/[+\-*/%=<>!&|^~]/.test(ch)) {
      let j = i + 1
      while (j < n && /[+\-*/%=<>!&|^~]/.test(source[j])) j++
      push('operator', source.slice(i, j))
      i = j
      continue
    }

    push('text', ch)
    i++
  }

  return tokens
}
