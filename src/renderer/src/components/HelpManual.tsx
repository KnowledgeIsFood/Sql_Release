import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CHANGELOG,
  MANUAL,
  type ChangelogEntry,
  type HelpBlock,
  type HelpCalloutTone,
  type HelpChapter,
  type HelpFigureId,
  type HelpTopic
} from '../lib/help'

export function HelpManual() {
  const [active, setActive] = useState(MANUAL[0]?.topics[0]?.id ?? '')
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = bodyRef.current
    if (!root) return
    const nodes = [...root.querySelectorAll<HTMLElement>('[data-help-id]')]
    if (!nodes.length) return

    const onScroll = () => {
      const top = root.getBoundingClientRect().top
      let current = nodes[0]
      for (const node of nodes) {
        if (node.getBoundingClientRect().top - top <= 72) current = node
      }
      const id = current.dataset.helpId
      if (id) setActive(id)
    }

    onScroll()
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => root.removeEventListener('scroll', onScroll)
  }, [])

  function go(id: string) {
    setActive(id)
    const root = bodyRef.current
    const target = root?.querySelector<HTMLElement>(`[data-help-id="${id}"]`)
    if (!root || !target) return
    root.scrollTo({ top: target.offsetTop - 8, behavior: 'smooth' })
  }

  return (
    <div className="help-layout">
      <nav className="help-toc" aria-label="手册目录">
        {MANUAL.map((chapter) => (
          <div key={chapter.id} className="help-toc-group">
            <div className="help-toc-chapter">{chapter.title}</div>
            {chapter.topics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                className={`help-toc-item ${active === topic.id ? 'is-active' : ''}`}
                onClick={() => go(topic.id)}
              >
                {topic.title}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="help-body" ref={bodyRef}>
        {MANUAL.map((chapter, index) => (
          <ManualChapter key={chapter.id} chapter={chapter} index={index} />
        ))}
      </div>
    </div>
  )
}

export function HelpChangelog() {
  return (
    <div className="help-layout help-layout-single">
      <div className="help-body help-changelog">
        {CHANGELOG.map((entry) => (
          <ChangelogSection key={`${entry.date}-${entry.title}`} entry={entry} />
        ))}
      </div>
    </div>
  )
}

function ManualChapter({ chapter, index }: { chapter: HelpChapter; index: number }) {
  return (
    <section className="help-chapter">
      <header className="help-chapter-head">
        <span className="help-chapter-num">{String(index + 1).padStart(2, '0')}</span>
        <h3>{chapter.title}</h3>
      </header>
      {chapter.topics.map((topic) => (
        <ManualTopic key={topic.id} topic={topic} />
      ))}
    </section>
  )
}

function ManualTopic({ topic }: { topic: HelpTopic }) {
  return (
    <article className="help-article" data-help-id={topic.id}>
      <h4>{topic.title}</h4>
      {topic.blocks.map((block, index) => (
        <HelpBlockView key={`${topic.id}-${index}`} block={block} />
      ))}
    </article>
  )
}

function HelpBlockView({ block }: { block: HelpBlock }) {
  if (block.type === 'p') return <p>{block.text}</p>
  if (block.type === 'ul') {
    return (
      <ul>
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    )
  }
  if (block.type === 'ol') {
    return (
      <ol className="help-steps">
        {block.items.map((item, index) => (
          <li key={item}>
            <span className="help-step-num">{index + 1}</span>
            <span>{item}</span>
          </li>
        ))}
      </ol>
    )
  }
  if (block.type === 'keys') {
    return (
      <table className="help-keys">
        <tbody>
          {block.rows.map((row) => (
            <tr key={row.action}>
              <td>
                {row.keys.map((key, index) => (
                  <span key={`${row.action}-${key}`}>
                    {index > 0 ? <span className="help-key-plus">+</span> : null}
                    <kbd>{key}</kbd>
                  </span>
                ))}
              </td>
              <td>{row.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  if (block.type === 'callout') return <Callout tone={block.tone}>{block.text}</Callout>
  return (
    <figure className="help-figure">
      <HelpFigure id={block.id} />
      <figcaption>{block.caption}</figcaption>
    </figure>
  )
}

function Callout({ tone, children }: { tone: HelpCalloutTone; children: ReactNode }) {
  const label = tone === 'warn' ? '注意' : tone === 'tip' ? '提示' : '说明'
  return (
    <aside className={`help-callout is-${tone}`}>
      <strong>{label}</strong>
      <p>{children}</p>
    </aside>
  )
}

function HelpFigure({ id }: { id: HelpFigureId }) {
  if (id === 'layout') return <LayoutFigure />
  if (id === 'share') return <ShareFigure />
  if (id === 'editor') return <EditorFigure />
  if (id === 'filename') return <FilenameFigure />
  return <HistoryFigure />
}

function LayoutFigure() {
  return (
    <div className="help-mock" aria-hidden>
      <div className="help-mock-bar">
        <span />
        <span />
        <span />
        <em>SQL 上线簿</em>
      </div>
      <div className="help-mock-cols">
        <div className="help-mock-side">
          <small>系统</small>
          <div className="help-mock-card is-on">业务系统 A</div>
          <div className="help-mock-card">业务系统 B</div>
        </div>
        <div className="help-mock-list">
          <div className="help-mock-pills">
            <b>全部区县</b>
            <i>杨浦</i>
            <i>浦东</i>
          </div>
          <small>库名 db_biz</small>
          <div className="help-mock-card is-on">db_biz_20260826</div>
          <div className="help-mock-card">初始化脚本</div>
        </div>
        <div className="help-mock-editor">
          <code>
            <b>SELECT</b> id, name
            <br />
            <b>FROM</b> t_user
          </code>
        </div>
      </div>
    </div>
  )
}

function ShareFigure() {
  return (
    <div className="help-share" aria-hidden>
      <div className="help-share-item is-all">
        <span>全部区县</span>
        <small>每个区县列表都能看到</small>
      </div>
      <div className="help-share-item">
        <span>当前区县</span>
        <small>只出现在新建时的那个区县</small>
      </div>
      <div className="help-share-item is-pick">
        <span>指定区县</span>
        <small>勾选杨浦、浦东等若干个</small>
      </div>
    </div>
  )
}

function EditorFigure() {
  return (
    <div className="help-mock" aria-hidden>
      <div className="help-mock-find">
        <span className="help-mock-input">查找关键词</span>
        <em>Aa</em>
        <em>W</em>
        <b>文件中查找</b>
      </div>
      <div className="help-mock-code">
        <code>
          UPDATE t_order <mark>SET</mark> status = 1
        </code>
      </div>
      <div className="help-mock-status">
        <span>编辑</span>
        <span>行 12，列 8</span>
        <strong>UTF-8</strong>
      </div>
    </div>
  )
}

function FilenameFigure() {
  return (
    <div className="help-file" aria-hidden>
      <span className="is-db">库名</span>
      <span className="is-sep">_</span>
      <span className="is-date">20260826</span>
      <span className="is-sep">_</span>
      <span className="is-dist">YPQJ</span>
      <span className="is-ext">.sql</span>
    </div>
  )
}

function HistoryFigure() {
  return (
    <div className="help-grid" aria-hidden>
      <div className="help-grid-row is-head">
        <span>脚本</span>
        <span>杨浦</span>
        <span>浦东</span>
      </div>
      <div className="help-grid-row">
        <span>改用户表</span>
        <span className="is-yes">已上线</span>
        <span className="is-no">未上线</span>
      </div>
      <div className="help-grid-row">
        <span>补索引</span>
        <span className="is-yes">已上线</span>
        <span className="is-yes">已上线</span>
      </div>
    </div>
  )
}

function ChangelogSection({ entry }: { entry: ChangelogEntry }) {
  return (
    <article className="help-article help-log">
      <h3>
        <span className="help-date">{entry.date}</span>
        {entry.title}
      </h3>
      <ul>
        {entry.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </article>
  )
}
