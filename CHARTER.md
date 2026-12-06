# CHARTER — wunaiwuhuang.github.io

> 个人学术站点（Hugo + Stack + GitHub Pages）的首份项目规范。描述现状、约束扩展，不重写现有架构。
> 生效：2026-12-06 ｜ 审查：project-supervisor ｜ 人类确认后生效。

```yaml
project: wunaiwuhuang.github.io — Guojia Wu 学术主页
version: "2026-12-06"
goal: >
  在保持 Hugo + Stack + GitHub Pages 现有架构不变的前提下，稳定发布学术内容，
  并以纯前端 Tools 模块扩展站点功能。
non_goals:
  - 不更换静态站点生成器（Hugo）或主题（Stack），不重写现有布局体系
  - 不新增后端、数据库、账号系统、外部 API、CDN 依赖或访问追踪；主题既有的 Google Fonts（Lato）、主题主 JS、数学文章既有 KaTeX CDN 不计入新增依赖
  - 不做站点国际化/多语言（当前仅 en）
  - 不接管部署决策：push 与上线必须由人类批准
  - 不把本仓库做成通用 Web 应用/SaaS；Tools 仅限少量纯前端计算器

boundaries:
  root: D:\00DOCUMENT\Mygithub\wunaiwuhuang.github.io
  allowed_read:
    - 本仓库全部文件（themes/stack/** 与 .git 元数据只读）
    - D:\00DOCUMENT\Mygithub\AgentEngineer\**（规范）
    - D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\**（本机工具链）
    - D:\00DOCUMENT\Mygithub\99.temp\GAtool.md（本次 Gibson 规格，只读）
  allowed_write:
    - content/**
    - layouts/**
    - assets/**
    - static/**
    - archetypes/**
    - hugo.toml
    - README.md
    - CHARTER.md
    - docs/**            # 仅状态/说明文档，不含构建产物
  forbidden:
    - 修改 themes/stack/**：主题只读；升级/换主题属于单独任务并需人类批准
    - 修改 .github/workflows/**：CI 变更会改变部署行为，须单独授权
    - 提交 public/、resources/、.hugo_build.lock（构建产物与缓存）
    - 直接 checkout/commit/push gh-pages，或改写其历史
    - 将密钥、token、私钥、密码、未公开联系方式写入仓库、日志或提交信息
    - 在工具页引入后端、外部 API、远端字体/脚本、埋点或任何数据外发
    - git push、部署、强推、删除分支/历史（R2，须人类批准）
  temp_workspace:
    root: D:\AIagent\tmp\opencode
    note: 测试脚本、截图、Edge profile；不属于交付物；任务结束停止进程并可删除

commands:
  hugo: D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\hugo.exe   # Extended 0.169.0，与 CI 一致
  serve: '"D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\hugo.exe" server -D'
  build: '"D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\hugo.exe" --minify'
  test: '"D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\hugo.exe" --minify'   # 与 build 相同；build 通过即冒烟门槛
  lint: git diff --check   # build 暴露模板/TOML/front matter 错误
  ci: push master → hugo --minify → public/ 发布到 gh-pages（.github/workflows/gh-pages.yml）

structure:
  - path: hugo.toml
    purpose: 站点标题、菜单、组件、KaTeX/passthrough 等配置
  - path: content/posts/
    purpose: 12 篇笔记；首页 Latest 与 Archives 的唯一来源
  - path: content/projects/
    purpose: 4 个项目 + _index.md；卡片字段 project_type/period/github
  - path: content/{about,publications,contact,archives,search}/index.md
    purpose: 单页内容；archives/search 通过 layout 指定模板
  - path: layouts/
    purpose: Stack 覆盖模板（home、archives、projects/list、sidebar/right、widget/font-size）
  - path: assets/scss/custom.scss、assets/icons/、assets/jsconfig.json
    purpose: assets/scss/custom.scss、assets/icons/、assets/jsconfig.json 为现状；custom.scss 为全站自定义样式，Tools 样式统一追加于此；当前没有 /* Tools */ 区块，T2 在文件末尾新增该区块；assets/js/ 由 Tools 任务新增（Hugo Pipes 资源）
  - path: static/images/
    purpose: 图片根目录；文章图放 notes/<slug>/
  - path: themes/stack/
    purpose: Stack 主题 git submodule（v4.0.3, 3e123a3），只读
  - path: archetypes/default.md
    purpose: hugo new 的 front matter 模板
  - path: archetypes/tools.md
    purpose: 待建（T1）；hugo new tools/<slug>.md 的 YAML 模板
  - path: .github/workflows/gh-pages.yml
    purpose: master push 构建并发布 gh-pages

state:
  path: docs/state.md
  format: md
  note: 尚未创建；首个任务完成后建立，记录当前版本、最近改动、未决事项与下一步（保持短小，不写流水账）

content_conventions:
  front_matter: YAML；posts 必填 title/date/tags/categories/description
  projects: 另加 project_type/period；github 可选，无则省略；不要用保留字段 type 作徽章
  categories: Title Case；现有集合为 Coding Notes、Math Note、Machine Learning、Astronomy Note、Project
  tags: 每篇不超过 5 个
  images: 放 static/images/；文章图放 static/images/notes/<slug>/；Markdown 用根绝对路径 /images/...
  naming: 新文件用 kebab-case slug；已有下划线文件（如 evaluation_metrics.md）不强制改名，避免断链
  drafts: 设 draft 为 true 隐藏；本地用 serve -D 预览
  sections: Archives 只列 posts；projects/publications 各自成节，不混入

tools_module:
  purpose: 在线小工具（首个为 Gibson Assembly 计算器），纯前端、无后端
  files:
    - "content/tools/_index.md：列表页说明（首次建立）"
    - "content/tools/<slug>.md：单文件；front matter 含 tool/title/description/tool_type/tags"
    - "archetypes/tools.md：待建（T1）；hugo new tools/<slug>.md 的 YAML 模板"
    - "layouts/tools/list.html：自动枚举 .Pages，生成工具卡片"
    - "layouts/tools/single.html：按 .Params.tool 引用对应 partial（首次建立）"
    - "layouts/_partials/tools/<slug>.html：工具表单与结果区"
    - "assets/js/tools/<slug>.js：该工具的全部交互与计算"
    - "assets/scss/custom.scss：在文件末尾新增 /* Tools */ 区块"
  rules:
    - 工具代码只做浏览器内计算；不请求外部 API、不新增第三方脚本/字体/CDN、不做追踪或数据收集；主题既有的 Lato 字体与主 JS 不属于工具新增依赖。工具页不使用 KaTeX，避免新增 jsDelivr 请求。
    - 每个工具一个 slug；partial 与 js 文件名必须与 slug 完全一致
    - 工具不进入 Posts/Archives/首页 Latest（home 与 archives 已按 Type=posts 过滤）
    - Tools 入口在 hugo.toml 的 menu.main 单独添加，不塞进现有内容菜单
    - 新增工具须通过 build，并在桌面/移动端各验证一次输入与结果

acceptance:
  - 本地 build 退出码 0；CI 在 master 上成功，gh-pages 可访问
  - themes/stack 子模块 commit 保持 3e123a3，工作区无子模块改动
  - 新内容符合 content_conventions；无孤立图片、无断链
  - Tools 页面纯前端；工具代码无新增外部请求（主题既有 Lato/主 JS 除外），且不出现在 Posts/Archives/Latest
  - 提交前 git status 仅含预期文件；push/deploy 已获人类批准

risks:
  - 主题子模块：CI 用 submodules recursive；本地未初始化会导致构建失败。固定 v4.0.3（3e123a3），升级需单独验证
  - Hugo 版本固定 0.169.0 extended：本机与 CI 必须一致；升级可能影响 passthrough/KaTeX 与 Stack 兼容
  - CI 只在 master push 部署：其他分支与 PR 无构建门禁，错误可能到合并后才暴露
  - 无自动化测试与 linter：构建是唯一门禁；模板运行时错误可能只在特定页面出现
  - 项目此前无正式规范：本文件为首份；README 与本文件需同步，避免事实漂移
  - Tools 新增文件命名不一致会导致空白页/404；列表页与 single 分派需一起验收
  - 单页内容直接编辑：误改 front matter 会影响菜单、搜索与 SEO

approval:
  R1: 仅限 allowed_write 及 Task Spec 明确声明的 temp_workspace 内文件新增/修改；不 commit、不 push；保留 git 恢复点
  R2: push、部署、改 workflow、更新子模块、删除分支/历史、外部网络安装依赖、下载可执行文件、写项目根目录外（未在 Task Spec 声明的路径）；一次一个动作，人类批准后执行
  R2H: 密钥出网、force push、删除 gh-pages/仓库、批量外部通信；逐次审批，默认禁止

review:
  supervisor: project-supervisor
  mode: project
```

现状事实源为 `README.md`、`hugo.toml`、`.github/workflows/gh-pages.yml` 与 `.gitignore`；冲突时先修事实源或本文件，不得默默偏离。本文件经 `project-supervisor` 审查、人类确认后生效，每个里程碑后更新 `version`；与 `AgentEngineer/CONSTITUTION.md` 冲突时以总纲为准。
