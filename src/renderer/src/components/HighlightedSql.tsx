import { sqlClass, tokenizeSql } from '../lib/sqlHighlight'

export function HighlightedSql({ value }: { value: string }) {
  if (!value) return <p className="text-[12px] text-mute">没有可显示的 SQL。</p>
  return (
    <pre className="sql-static">
      {tokenizeSql(value).map((token, index) => (
        <span key={index} className={sqlClass(token.type)}>
          {token.value}
        </span>
      ))}
    </pre>
  )
}
