const LETTER_STARTS: Array<[string, string]> = [
  ['A', '阿'],
  ['B', '八'],
  ['C', '嚓'],
  ['D', '哒'],
  ['E', '妸'],
  ['F', '发'],
  ['G', '旮'],
  ['H', '哈'],
  ['J', '讥'],
  ['K', '咔'],
  ['L', '垃'],
  ['M', '妈'],
  ['N', '拿'],
  ['O', '哦'],
  ['P', '趴'],
  ['Q', '七'],
  ['R', '然'],
  ['S', '撒'],
  ['T', '塌'],
  ['W', '挖'],
  ['X', '夕'],
  ['Y', '丫'],
  ['Z', '匝']
]

const PLACE_POLYPHONE: Record<string, string> = {
  重: 'C',
  长: 'C',
  乐: 'L',
  厦: 'X',
  行: 'H',
  会: 'H',
  区: 'Q',
  县: 'X',
  市: 'S',
  级: 'J'
}

const collator = new Intl.Collator('zh-CN')

function letterOf(ch: string): string {
  if (/[A-Za-z0-9]/.test(ch)) return ch.toUpperCase()
  if (PLACE_POLYPHONE[ch]) return PLACE_POLYPHONE[ch]
  if (!/[\u4e00-\u9fff]/.test(ch)) return ''
  for (let i = LETTER_STARTS.length - 1; i >= 0; i--) {
    if (collator.compare(ch, LETTER_STARTS[i][1]) >= 0) return LETTER_STARTS[i][0]
  }
  return ''
}

export function pinyinInitials(text: string): string {
  return Array.from(text.trim())
    .map(letterOf)
    .join('')
    .replace(/[^A-Z0-9]/g, '')
}
