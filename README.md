# SQL 上线簿

本机离线使用的 SQL 脚本记录与上线发包工具。不连接数据库，只负责收录、分类和导出。

## 它做什么

- 按 **系统 → 区县 → 用户（库）** 组织脚本
- 每条脚本单独存成 `.sql` 文件
- 脚本分 **增量** / **初始化**
- 上线时做标记并记录时间，可选：
  - 时间范围（按脚本记录时间筛选增量脚本）
  - 全量上线（全部增量脚本）
  - 数据库初始化版（仅初始化脚本）
- 每个用户合并成一个文件，名称：`库名_日期.sql`

数据默认放在「文档\SQL上线簿」。左侧点 **数据目录** 可改路径、粘贴路径或打开文件夹。切换目录不会自动搬移旧文件；备份或给朋友时，把整个数据文件夹拷走即可。

## 开发运行

需要已安装 [Node.js](https://nodejs.org/)（建议 18+）。

在项目目录执行：

```bash
npm install
npm run dev
```

Windows 也可以双击 `start.bat`。它会走国内镜像下载 Electron。

如果 `npm install` 报 `ECONNRESET` 或 Electron 下载失败，在 **PowerShell** 里执行：

```powershell
cd C:\Users\fcolorful\Projects\sql-release
$env:ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/"
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
npm install
npm run dev
```

前面的 `deprecated` 警告可以忽略。若删除 `node_modules` 提示占用，先关掉杀毒软件或本项目窗口后再删。

## 打包发给朋友

朋友 **不需要安装 Node.js**。你在自己电脑上打好包，把安装包或便携版发给对方即可。

1. 先保证本机能 `npm run dev` 正常打开
2. 双击 `pack.bat`，或在项目目录执行：

```powershell
cd C:\Users\fcolorful\Projects\sql-release
$env:ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:CSC_IDENTITY_AUTO_DISCOVERY="false"
npm run dist
```

3. 完成后打开 `dist` 文件夹，发给朋友其中一个即可：
   - `SQL上线簿-安装包-1.0.0.exe`：安装到电脑，会生成桌面快捷方式
   - `SQL上线簿-便携版-1.0.0.exe`：不用安装，双击就能用

对方第一次打开后，数据会写到自己电脑的「文档\SQL上线簿」。如果要把你的脚本一起给他们，把你的数据文件夹拷过去，让对方在软件里点「数据目录」选中那个文件夹。

## 使用顺序

1. 新建系统
2. 在系统下新建区县
3. 在区县下新建用户，并填写库名
4. 为用户新建或导入 SQL
5. 点「上线」，选择方式后导出合并文件，同时留下上线记录
