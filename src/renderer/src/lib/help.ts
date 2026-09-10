export type HelpCalloutTone = 'tip' | 'note' | 'warn'

export type HelpFigureId = 'layout' | 'share' | 'editor' | 'filename' | 'history'

export type HelpBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'keys'; rows: Array<{ keys: string[]; action: string }> }
  | { type: 'callout'; tone: HelpCalloutTone; text: string }
  | { type: 'figure'; id: HelpFigureId; caption: string }

export interface HelpTopic {
  id: string
  title: string
  blocks: HelpBlock[]
}

export interface HelpChapter {
  id: string
  title: string
  topics: HelpTopic[]
}

export interface ChangelogEntry {
  date: string
  title: string
  items: string[]
}

export const MANUAL: HelpChapter[] = [
  {
    id: 'intro',
    title: '认识上线簿',
    topics: [
      {
        id: 'what',
        title: '它做什么',
        blocks: [
          {
            type: 'p',
            text: 'SQL 上线簿只在本机收录、分类和导出脚本，不连接数据库，也不会执行 SQL。'
          },
          {
            type: 'ul',
            items: [
              '按「系统 → 区县 → 脚本」整理日常变更。',
              '上线时按库名、日期、区县合并成 .sql 文件。',
              '每次发包留下履历，方便对照各区是否已上线。'
            ]
          },
          {
            type: 'figure',
            id: 'layout',
            caption: '主界面从左到右：系统、区县与脚本列表、SQL 编辑器。'
          }
        ]
      }
    ]
  },
  {
    id: 'start',
    title: '五步上手',
    topics: [
      {
        id: 'steps',
        title: '从新建到导出',
        blocks: [
          {
            type: 'ol',
            items: [
              '左侧点「新建」，填写系统名称和库名。库名会出现在脚本标题和导出文件名里。',
              '系统自带「全部区县」。再按需要添加具体区县，双击名称可以改名。',
              '选中区县后点「新建脚本」或「导入」。新脚本默认对全部区县可见。',
              '在编辑器里写 SQL，改类型、记录时间和适用范围，会自动保存。',
              '确认无误后点右上角「上线」，勾选脚本并导出。履历里可以回看每次发包。'
            ]
          },
          {
            type: 'callout',
            tone: 'tip',
            text: '第一次打开窗口是最小尺寸。系统栏、脚本列表宽度都可以拖，长按卡片还能排序。'
          }
        ]
      }
    ]
  },
  {
    id: 'system',
    title: '系统和库名',
    topics: [
      {
        id: 'dbname',
        title: '库名写在系统上',
        blocks: [
          {
            type: 'p',
            text: '库名不再按用户分开。点击中间栏的库名，或右键系统选「编辑信息」，都能改库名和备注。'
          },
          {
            type: 'ul',
            items: [
              '长按系统卡片可拖动调整顺序。',
              '侧栏左上角箭头可把系统栏收成图标，腾出编辑空间。',
              '脚本列表右侧竖条可左右拖，改变列表宽度。'
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'district',
    title: '区县和共用',
    topics: [
      {
        id: 'scope',
        title: '脚本给谁用',
        blocks: [
          {
            type: 'p',
            text: '顶部药丸切换区县。「全部区县」会列出这个系统里的全部脚本；点某个区县，只看适用于它的脚本。'
          },
          {
            type: 'figure',
            id: 'share',
            caption: '每条脚本可设为全部区县、仅当前区县，或勾选若干区县。列表里带「共用」的就是跨区县脚本。'
          },
          {
            type: 'callout',
            tone: 'note',
            text: '文件中查找会搜整个系统。点到其他区县的结果时，会自动切到能看到该脚本的区县，并滚到左侧对应位置。'
          }
        ]
      }
    ]
  },
  {
    id: 'script',
    title: '脚本和编辑器',
    topics: [
      {
        id: 'kinds',
        title: '类型、保存、归档',
        blocks: [
          {
            type: 'ul',
            items: [
              '增量：日常变更。初始化：建库或全量脚本，必须选择一个初始化版本。新建时标题按「库名_日期」生成。',
              '改标题、SQL、类型、记录时间或适用范围后会自动保存，右上角会显示保存状态。',
              '长按脚本可调整顺序。右键可归档（只读）或解锁。删除后可以马上再新建。'
            ]
          }
        ]
      },
      {
        id: 'editor',
        title: '查找、编码、快捷键',
        blocks: [
          {
            type: 'p',
            text: '工具都收在编辑器底栏，避免挡住代码。左侧点「编辑」或在编辑器里右键，即可查找、替换、改大小写和注释。'
          },
          {
            type: 'figure',
            id: 'editor',
            caption: '查找栏在编辑器上方。编码在右下角，双击后才能更改，避免误触。'
          },
          {
            type: 'ul',
            items: [
              'Aa：区分大小写。W：整词匹配。',
              '「文件中查找」搜当前系统全部脚本，点结果会打开对应脚本。',
              '编码分两种：「转换并保存」改文件编码；「重新打开为」按另一种编码重读，适合乱码时试探。'
            ]
          },
          {
            type: 'keys',
            rows: [
              { keys: ['Ctrl', 'F'], action: '查找' },
              { keys: ['Ctrl', 'H'], action: '替换' },
              { keys: ['Ctrl', 'Shift', 'F'], action: '文件中查找' },
              { keys: ['F3'], action: '下一个匹配，Shift+F3 上一个' },
              { keys: ['Ctrl', 'U'], action: '转小写，Ctrl+Shift+U 转大写' },
              { keys: ['Ctrl', '/'], action: '行注释，Ctrl+Shift+/ 块注释' },
              { keys: ['Ctrl', '滚轮'], action: '缩放字号' }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'release',
    title: '上线发包',
    topics: [
      {
        id: 'export',
        title: '勾选、导出、命名',
        blocks: [
          {
            type: 'ul',
            items: [
              '可按全部区县或某个区县筛选。默认勾选尚未在该范围内上线的脚本。',
              '三种方式：时间范围（按记录时间筛增量）、全量上线（全部增量）、数据库初始化版（按版本汇总各系统初始化脚本）。',
              '点「详情」看完整 SQL，再点详情区域可收起。'
            ]
          },
          {
            type: 'figure',
            id: 'filename',
            caption: '每个区县各导出一个文件：库名_日期_区县拼音首字母.sql。'
          },
          {
            type: 'callout',
            tone: 'tip',
            text: '例如杨浦区级会得到「库名_20260826_YPQJ.sql」。日期是上线当天。文件开头只有两行短注释，例如「系统 区县 日期 增量」和「库名  上线标记」。'
          }
        ]
      },
      {
        id: 'initver',
        title: '初始化版本',
        blocks: [
          {
            type: 'p',
            text: '初始化脚本要挂到一个版本上。版本名称可自己起，几个系统共用同一个名称就会打成一套。'
          },
          {
            type: 'ol',
            items: [
              '把脚本改成「初始化」时，在旁边选择或添加版本。名称可写成「杨浦+大桥 8月全量」这类，再用说明备注这次上什么。',
              '上线选「数据库初始化版」，再选同一个版本。列表里会出现各系统里挂了该版本的初始化脚本。',
              '用上移/下移调整执行顺序。导出名是「序号.库名_版本名.sql」。',
              '这些文件会放进以版本名命名的文件夹，方便按套发放。'
            ]
          },
          {
            type: 'callout',
            tone: 'note',
            text: '增量上线仍按当前系统和区县导出。初始化上线是跨系统打包，只看版本是否一致。当天序号只是可点的建议，不必用。'
          }
        ]
      }
    ]
  },
  {
    id: 'history',
    title: '履历和备份',
    topics: [
      {
        id: 'ledger',
        title: '上线履历',
        blocks: [
          {
            type: 'p',
            text: '左侧打开「上线履历」，点选某一批次。本次导出的区县格子会加深，并标出上线日期。'
          },
          {
            type: 'figure',
            id: 'history',
            caption: '选中批次后，本次上线的区县会加深高亮，格子里带上线日期；浅绿色是以前上过的。'
          },
          {
            type: 'p',
            text: '表头「修改内容」右侧可以拖动列宽，前面几列不会被挤扁。'
          }
        ]
      },
      {
        id: 'data',
        title: '数据目录',
        blocks: [
          {
            type: 'p',
            text: '默认放在「文档\\SQL上线簿」。本页「数据目录」可改路径、粘贴路径或打开文件夹。'
          },
          {
            type: 'callout',
            tone: 'warn',
            text: '改目录不会自动搬移旧文件。请先把整个文件夹拷到新位置，再在设置里切换路径。拷走该文件夹即可备份或给同事。'
          }
        ]
      },
      {
        id: 'appearance',
        title: '外观',
        blocks: [
          {
            type: 'p',
            text: '设置「外观」可开关整窗毛玻璃（含标题栏），并调节透明度。颜色跟纸色主题走。关掉后立刻恢复实色；改窗口框架需完全退出再打开。'
          }
        ]
      }
    ]
  }
]

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-09-09',
    title: '毛玻璃外观',
    items: [
      '设置「外观」改为整窗毛玻璃，含最上方标题栏，颜色跟纸色主题一致；透明度可调，关掉立刻恢复实色。'
    ]
  },
  {
    date: '2026-09-09',
    title: '系统列表提示未上线',
    items: ['左侧系统若还有未上线脚本，会用棕色底和字色标出来，收起侧栏时名称同样变色。']
  },
  {
    date: '2026-08-28',
    title: '导出注释精简',
    items: ['上线导出的 SQL 文件头改为两行短注释，去掉分隔线和逐条脚本说明。']
  },
  {
    date: '2026-08-27',
    title: '1.3：初始化版本与跨系统打包',
    items: [
      '脚本改为初始化时必须选择版本，名称可自定义（如「杨浦+大桥 8月全量」），也可加说明方便分辨场景；需要时还能改名。',
      '上线选「数据库初始化版」后按版本汇总各系统脚本，导出到以版本名命名的目录。',
      '可调整执行顺序，文件名带序号，例如 1.u_kfyth_20260827001.sql。',
      '上线履历会显示初始化版本，并在相关系统里都能看到这次跨系统发包。'
    ]
  },
  {
    date: '2026-08-26',
    title: '1.2：编辑器、查找与窗口',
    items: [
      '设置增加「使用手册」和「更新记录」，两者同一套阅读界面，之后的改动会记在这里。',
      '使用手册改为分章目录，配界面示意图、步骤和快捷键，方便对照功能。',
      '脚本编辑器增加查找、替换、文件中查找、转大小写、添加/取消注释块、选中高亮相同词语，以及编码格式设置。',
      '文件中查找会高亮关键词；点击结果会切到对应区县、打开脚本，并滚动到左侧列表中的位置。',
      '上线导出文件名改为「库名_日期_区县拼音首字母.sql」。',
      '首次打开使用最小窗口；没有选中脚本时，提示会在编辑区里水平和垂直居中。'
    ]
  },
  {
    date: '2026-08-25',
    title: '库名归系统，上线和履历更顺手',
    items: [
      '库名改到系统上，点击库名或右键系统即可编辑。',
      '系统栏可收起，脚本列表和 SQL 摘要列都可拖宽度；拖 SQL 列时前面几列不再变形。',
      '系统和脚本支持长按拖动排序。',
      '上线改为履历风格勾选：SQL 摘要、区县是否已上线、详情展开。',
      '上线履历从右侧滑出，可按全部/区县对照各区是否已上线。',
      '删除脚本后可立即再添加，不再误读旧文件。',
      '上线按区县导出，不再要求目标区县有同名用户。',
      '更换更简洁的应用图标。'
    ]
  },
  {
    date: '2026-08-21',
    title: '脚本跨区县共用',
    items: [
      '每个系统自带「全部区县」，切换区县时会记住当前选择。',
      '脚本可共享给全部区县或指定区县。',
      '上线勾选按履历列出 SQL 摘要，并标出是否已上线。',
      '履历支持全部/区县筛选，已上线拆成各区县列。'
    ]
  }
]
