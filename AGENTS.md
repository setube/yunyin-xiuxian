# Repository Guidelines

面向 AI 助手的仓库速查。语言以中文为主，聚焦"这里什么是真的、怎么不搞坏仓库"。

## Project Overview

**云隐修仙录** — 一款 Vue 3 驱动的文字修仙放置（idle）游戏，单机离线成长玩法。版本 1.47.0，`type: module`。支持 Web/PWA、Android（Capacitor）与 Windows 桌面（Electron）三端。许可证 CC BY-NC 4.0（禁止商用）；打包的楷体字型为 LXGW WenKai，SIL OFL 1.1（许可证文本在 `public/fonts/OFL.txt`，再分发时须保留）。

## Architecture & Data Flow

核心不变式是 **严格的分层数据流**，遵守它才不会破坏游戏：

```
src/data/  纯静态声明式内容，零副作用，唯一数据源
   ↓ 只读引用
src/core/  游戏逻辑（引擎/战斗/数值/存档），完全在 ts 内计算
   ↓ 状态提升
src/stores/ Pinia 状态（持久化 <-> 内存）
   ↓ 展示
src/ui/    展示层字符串/图标注册（非逻辑）
```

- **src/data/** — 纯静态声明式数据，无副作用、单一事实源。模块涵盖 realms、regions、enemies、equipment、affixes、statNames（属性键→中文名，唯一命名表）、gongfa、gongfaBranches、pills、artifacts、souls、xiangxiu、ziwei、yijing、qimen、daolu、endgame、mutators、constants（含 `TICK_MS`、`OFFLINE_MIN_SECONDS`、`AGE_YEARS_PER_HOUR`、`ACTIVE_STAMP_MS` 等）。**各模块的条目数以数据表为准，不在文档里复述。这里的数字就是真实游戏数值，改动会影响全流程。**
- **src/core/** — 游戏逻辑。关键模块：`engine.ts`（在线心跳 1000ms 单例，含 start/stop 与防重复 interval 守卫）、`combat.ts`（后台完整预演后回放）、`statsCalc.ts`（词缀递减 + 软上限）、`equipGen.ts`、`exploration.ts`、`offline.ts`、`progress.ts`（任务/成就横向总线）、`theme.ts`、`worldGen.ts`（终局世界生成，三重审计门）；另有若干 `*Service.ts` 与 `*Sim.ts` 平衡模拟器。
- **src/stores/** — Pinia store（另有非 store 的 `sanitizeAll.ts` 逐仓自愈入口）；除 `ui.ts` 外均经 `persistConfig('<id>')`（`utils/storage.ts`）持久化。**任何持久化 store 必须暴露 `sanitize()`** 修复损坏存档——`storeResilience.spec.ts` 会从源码正则 `/persistConfig\('([a-zA-Z]+)'\)/` 抓取列表并逐一跑恶意损坏用例，缺 `sanitize` 即测试红。
- **src/ui/** — 展示层数据（icons 注册、codex、enemyLore、releaseNotes、powerText、`*Text.ts`）。注意 "palette" 不是模块，是 `src/ui/palette.spec.ts` 治理测试。
- **src/utils/** — `GNum`（大数 `{m,e}=m×10^e`，`gn/ad/mul/div/powN/cmp/toNum`；**`toNum` 在 e>308 返回 Infinity，需守卫**）、`format`（formatGN/Num/Rate/Percent/Duration/Countdown/Clock/Years）、`random`（mulberry32 + RandomService 单例）、`storage`（前缀 `yunyin.`，SAVE_VERSION 2，AES 加密，节流合并写入 `SAVE_FLUSH_MS` 5000，`PERSISTED_STORES` 列表，`subscribeSaveWriteFailure`，preflightScan 隔离，v1→v2 迁移）、`saveShape`（asArray/asStringArray/asRecord/asRecordOf/asFiniteNumber 守卫）、`platform`、`colorToken`（tint）。
- **src/types/** — 领域类型（CombatResult、CombatSideStats、FoeOrigin、GNum、EquipSlot…）。

## Key Directories

| 路径 | 用途 |
| --- | --- |
| `src/data/` | 静态声明式游戏内容（唯一事实源） |
| `src/core/` | 游戏逻辑，测试与实现同目录共存 `*.spec.ts` |
| `src/stores/` | Pinia 状态（除 ui 外均自动持久化） |
| `src/ui/` | 展示层字符串 / 图标 |
| `src/utils/` | 大数、格式化、随机、存储、存档守卫 |
| `src/types/` | 领域类型 |
| `src/router/` | hash 路由 + 首启流程守卫 |
| `src/composables/` | useNow / useWallClock 等 |
| `scripts/` | test-report.mjs、ui-smoke.mjs、focus-check.mjs、aria-check.mjs、multitab-check.mjs、layout-check.mjs、offline-check.mjs、fonts/build-kai-font.py |
| `.github/workflows/` | CI（PR 检查、发布 Pages/PWA/Docker/APK） |

tsconfig paths `@/* → ./src/*`，开启 `strict` + `noUncheckedIndexedAccess` + `noUnusedLocals/Parameters`；`vue-tsc -b` 走 project references 做类型检查。

## Development Commands

包管理器 **Bun**（安装用 `bun install`，CI 用 `bun install --frozen-lockfile`）。

> ⚠️ **最大坑：`bun run test` ≠ `bun test`**。`bun run test` = `vitest run`（完整套件）；裸 `bun test` 会触发 Bun 自带 runner 而非 Vitest，**永远不要用**。

- `bun run dev` — Vite 开发服务器
- `bun run check` — `vue-tsc -b`（类型检查）+ `eslint src`（lint）。注意：**不含测试、不含构建**
- `bun run test` — `vitest run` 全量测试
- `bun run test:report` — `scripts/test-report.mjs`（vitest json + 按系统分桶 PASS/FAIL；用例失败、整文件失败、未归类文件、文档写回用例条数，或 vitest 非零退出（未处理错误）即退出 1；CI 限 maxWorkers=4）
- `bun run test:shuffle` — `vitest run --sequence.shuffle`：**打乱用例顺序**跑一遍全量。这不是可有可无的额外保险:常规 `bun run test` 按文件内书写顺序跑,而一批 describe 曾靠**前一条用例留下的 activePinia** 才过得去 —— 单独跑那条(`-t` 过滤)必红,打乱顺序约一半概率红,整文件顺序跑却永远绿。那种失败看起来像「偶发的环境问题」,实际是判据在错误状态下验证。实测修前全量 shuffle 5 次有 4 次失败,修后连跑 7 次全绿。定位方法:**只能以实际失败的用例为准**,不要静态扫「describe 内有没有 beforeEach」——那样会扫出大量误报,因为很多 describe 是在 `it` 内部各自调 `setActivePinia`,那是合法写法。要复现某一轮的顺序,加 `--sequence.seed=N`。
- `bun run build` — `vue-tsc -b && vite build`
- `bun run smoke` / `smoke:late` — 构建 + playwright ui-smoke
- `bun run layout-check` — 构建 + `node scripts/layout-check.mjs`（**仅本地**，已从 CI 移除；Windows 用 `node` 而非 bun，耗时约 10 分钟）
- `bun run perf-profile` / `perf-stress` — 构建 + `scripts/perf-profile.mjs`：15 个视图的帧间隔、**挂载期长任务**（导航→稳定的 PerformanceObserver 读数）、DOM 节点数。`--stress` 走 120 件满包夹具（行囊上限即 120，已是最坏情况）；`--no-save` 不注入存档走欢迎页，用来把启动开销与页面渲染分开。另有两个读数开关：`--startup` 打启动分段（`main.ts` / `engine.ts` 里的 `performance.mark`），`--shard` 仅 mutation-scan 有
  - **帧间隔列分不出页面贵贱**：浏览器稳定 60fps 时每帧都是 17ms，158 节点与 703 节点的页读数相同。要比开销看 `挂载期长任务` 那一列
  - **启动开销随存档大小增长,但略低于线性**:用 `--items=0/30/60/90/120` 扫主线程耗时 49.5 / 70.0 / 82.7 / 93.9 / 103.2ms —— 每 30 件依次 +20.5 / +12.7 / +11.2 / +9.3ms(0.68 → 0.31ms/件),整体 0→120 件 +53.7ms。**前 30 件的单价是后 30 件的两倍多**:固定成本(装配、水合首批分片)叠在零档上,摊到件数就显得陡。三段(preflightScan / sanitizeAllStores / app.mount)同比例增长 —— 都在处理同一份数据。其中 sanitizeAllStores 的 95% 是 Pinia 水合(解密+解析),sanitize 本身只 0.9ms。**这部分没有可省的重复工作**:不解密读不出存档,不自愈会把坏值渲给玩家。行囊上限锁死 120 件(≈36KB),故满包约 103ms 主线程就是天花板(预算 250ms,留两倍多余量)
  - **每页的浏览器 context 必须在 `finally` 里关**：记在 `try` 里的话，视图一抛异常就永远关不掉，后面几页接着开新 context 越堆越多 —— 实测 4x 限速下 `goto` 偶发超时，同一轮里 `codex` 与 `dongfu` 先后崩，而单独跑这两个都过。一个假崩溃会把后面几页一起拖红，读数全不可信。判据见 `perfProfileShape.spec`，故障注入（改回 `try` 里关）即红
  - `--memory` 量长会话驻留内存(配合 `--memory-rounds=N --memory-gap=MS --active`)。**必须加 `--active`**:不加时页面空闲,空闲心跳几乎不分配、量出来必然平,「没有泄漏」证明不了什么;加了才有真实负载(在途历练每 tick 打一场,战斗/掉落/战报都走)。**必须走 CDP 的 `Runtime.getHeapUsage`**:`performance.memory.usedJSHeapSize` 在本机 chromium 里是固定值,持有 40×20 万个元素的数组读数纹丝不动,拿它当判据等于空转。采样前强制 `gc()`,判据取首末差 >15MB 或斜率 >1.5MB/点(后者抓「匀速小涨但总量没到阈值」);12 点 55s 实测历练页 5.4→6.3MB(斜率 0.05)、背包页 5.6→5.9MB(0.02),阈值是噪声的三十倍以上。**「读数全程不变 = 度量失效」这条守卫必须看原始字节**,不能看显示值:显示值取整到 0.1MB,而 GC 后的驻留本身在几十 KB 量级随机游走(实测 4 点 5883664→5861740→5857920→5861580,取整后全成 5.6MB),拿显示值判会把一次正常的平坦测量误报成「这一档等于空转」
  - `--cpu=N` 限速到 1/N。此前所有读数都是**未限速的桌面 CPU**,而玩家可能在低端机上跑。实测 2x 下多数页面 129~206ms、4x 下 340~574ms —— 桌面看着过关不等于手机不卡。限速时两条预算都按倍数放宽(封顶 4x):挂载期与启动合计各乘 `min(cpu,4)`。250ms 本是给不限速基线留的近四倍余量,限速后同一条链路按 N 倍放大,拿同一个绝对值卡它只会误报。**限速必须在导航前装**,`--startup` 与 `--memory` 两个分支各自 `newPage()` 之后都要调 `throttle()`,漏掉一处那一段量的就是未限速的数
  - **首屏块数按 5 块走**(`vendor-vue` + `biz` 两个分组)。rolldown 默认把被多处引用的业务模块各自拆成小块,25 块里 16 块不到 5KB。弱网下这些请求要排队:28 请求 / 6 连接 = 5 轮 RTT,3G 的 300ms 一乘就是 1.5 秒。实测(4x CPU + 300ms RTT + 200KBps,各 5 次)25 块中位 3317ms、5 块中位 3160ms,快 157ms 且方差从 122ms 收到 14ms。代价 gzip 343 → 372KB(+29KB ≈ 0.15s),净赚
  - **测试服务器按真实部署压缩**。不压缩时首屏要传 918KB(28 个 JS 未压缩),Pages/Nginx 上只有 343KB —— 差 2.7 倍。少了 gzip,模拟弱网测出的启动会虚高近一倍(6443ms vs 3315ms),据此做判断会得出反的结论。只压文本类,woff2/png 不再压
  - `--rtt=MS --bw=KBPS` 模拟网络。本地服务器没延迟,20 个请求几乎免费 —— 只在本机测 chunk 数会得出「拆多拆少都一样」的结论,真实网络不是。**启动判据只比 `boot:start` 之后那一段**(主线程计算),前面是网络等待:弱网 3G 下总计 3.3s 但主线程只 208ms,拿 CPU 预算去卡网络只会得到「弱网很慢」这种没用的结论
  - 判据：最差帧 ≤100ms · 长帧 ≤2 · 挂载期长任务 ≤250ms×min(cpu,4) · 启动主线程 ≤250ms×min(cpu,4) · DOM ≥20 · 驻留内存首末差 ≤15MB 且斜率 ≤1.5MB/点
- `bun run perf-curve` — 构建 + `scripts/perf-profile.mjs --curve`：在**同一进程**里各量一次空包与满包(120 件),比「存档变大在启动路径上多花多少」。判据 `满包增量 ≤ 75ms`。**为什么要它**:`--items` 此前只是个手动开关,没有任何判据消费它,存档变大导致启动变贵时没人拦。**为什么必须同进程**:跨进程跑两次会把两次之间的机器负载差异算进来,比不出「存档变大的代价」。**为什么不卡绝对值**:机器快慢会整体平移,增量才是那个代价。阈值推导见脚本注释(四次实测 54.3/56.0/53.3/53.7,均值 54.3 × 1.4 ≈ 76;先按 60 定过一版,余量只剩 4ms,那是误报源)
- `bun run offline-check` — 构建 + SW 离线自检
- `bun run treasure-check` / `world-check` / `orb-check` — 构建 + 真浏览器验形制（得宝仪典 / 界域印与飞升跃升 / 法球界域形态）；三者都走后期存档夹具，前期档看不到顶档之物、四界与四态
- `bun run detail-check` — `scripts/detail-geometry.mjs`：二步确认的几何实测，五处场景逐一点前后量真实宽高（宽度档 320/340/360/375/390/414/430 七档 + **亮色主题两档**，不只测端点 —— 「重铸钮忽大忽小」本就是宽度敏感问题）—— 装备详情页脚（重铸/分解，含付不起档）、器魂散置行（含 390）、洞府「连升至」段（含 390）、构筑快照行（含 390）、灵脉连投段（弹窗内）；钮、行、段都不许变形，底行也不许折行。另挂**后期档**（大境界 18）扫十页的触控下限 ≥28px —— `aria-check` 挂默认前期档，悟道兑换/洞府灵脉/道童那些整块不渲染，量不到；再量两处**异常路径**的 UI：坏档提示里那颗「知道了」（塞非法分片触发 preflightScan）与名额满时的「收道童」拒因（填满四个道童，量钮面写没写「门中已满」、两态钮高是否一致）—— 巡页与 aria-check 拿好人存档，这两处永远不出现
- `bun run offline-reward` — `scripts/offline-reward.mjs`:**离线收益**在真浏览器里走一遍。`offline-check` 验的是 Service Worker(断网能否打开),`offline*` 那批单测验的是**算得对不对**(固定夹具调纯函数),没有一份验这条链通不通:存档里那个 `lastActiveAt` 被读出来、结算真发生、卷轴真弹、收益真入账、**而且只结算一次**。做法是建号后把 `yunyin.game` 分片解出来、`lastActiveAt` 往前拨 1 小时、重封、关页再开。判据:卷轴弹出、「此去」时长对得上、数字无坏值、收益为正、修为未倒退,**再重载两次都不得再弹**;`--away-hours=60` 那一档另判**「上限」必须写明**(洞府 0 级封顶 8 小时,不写则玩家以为整段都发了 —— 实测把源码里「上限 X」删掉即红)(同一段离开时长只能领一次 —— `settleOffline` 靠结算后盖 `lastActiveAt` 防重复,那条防线只有真浏览器才走得完)。**两处顺序坑**:① 读修为要 `goto` 修行页,导航会触发写盘把改过的戳盖回去 —— 必须先读修为再改戳;② 读完还要等一轮 `SAVE_FLUSH_MS`(5 秒)让排队的写盘落完,否则一样被盖。这两处不处理,卷轴 100% 不弹
- `bun run playthrough` — `scripts/playthrough.mjs`:**完整玩一局**，验数值与流程而非形制。现有九份实测脚本都拿铺好的存档起手、点几下就停，于是没有任何一份回答「连着玩下去数字还讲不讲得通」。本脚本从欢迎页起手（两级确认：`开 始 游 戏` → 勾同意 → `同意并开始` → 传送 2.5s → 建号），建号后挂历练、点突破、走六页、重载，判据是**单向**的：修为与灵石只增不减、突破成功时弹窗里 `from → to` 确有变化、页面无 NaN/Infinity/undefined/科学计数、重载仍在主界面。数值不写死（曲线一调，写死的期望就假红）。**战报行只记录不判失败** —— 它取决于「出 发」那一下点不点得成，而那颗钮会被顶栏提示条与引擎自动弹的窗盖住（实测六轮里三轮卡在这里），那是脚本时序不是游戏缺陷；修为会涨已经证明会话在跑。`file://` 下必须带 `--allow-file-access-from-files --disable-web-security`，否则 CORS 拦掉 JS/CSS、页面白屏且 `pageerror` 一条都不报（整份脚本 15 项全红就是这么来的）
- `bun run modal-check` — `scripts/modal-patrol.mjs`：逐扇推开 17 个能自动找到入口的弹窗 + **两扇引擎自动弹的**（悟道顿悟 / 洞府巡游），对每扇量触控下限 / 可访问名 / 禁用态对比度 / 面板名 / **同一水平行内按钮等高**，并对弹窗内的两步确认**点开确认态再量一遍几何**（装备详情的重铸、自动重铸、天道熔炉的全熔、灵脉的连投；只点前置触发钮，绝不点确认钮）。后两扇不由点击触发：引擎每 30s 轮询、按 `EARLY_EVENT_DECAY` 的概率自己浮上来，且**只在前期档出现**（`cavePatrol` 元婴期起衰减到 0），故单开一个炼气期上下文、**不钉死 `Math.random`**、等它自己弹；判据集与其余十七扇共用同一个 `judge()`，避免两处各写一份后加判据只改一处。默认 375 宽，`--width=320` 跑窄屏那一档、`--height=520` 跑矮屏那一档、`--theme=light` 跑亮色主题那一档（正文可滚时才量得出「滚到底后最后一块内容有没有被裁」）。`layout-check` 的弹窗巡逻只开四扇，巡页更量不到没打开的弹窗 —— 修行页那两枚 21px 的「兑换」钮就是这样漏掉的
- `bun run edge-check` — `scripts/edge-states.mjs`：造出十档**异常路径**（坏档 / 道童满员 / 资源归零 / 行囊塞满 / 存档写不进去 / 导入版本过新 / 闭关中不许历练 / 未拜师 / 欢迎页 / 建号页 / **首启全流程**），逐档检查界面有没有把状态解释清楚。「首启全流程」那一档验的是**流程能否走通**（欢迎页 → 勾同意 → 「同意并开始」→ 传送动画 → 建号页），不只是页面画得对不对。**传送动画有 2500ms**（`confirmStart` 的 `enterTimer`），判据等 3.2s；等短了会停在 `#/welcome` 上，看起来像「点了没反应」—— 实测踩过这回误判，`edgeStatesShape.spec` 钉着等待时长。后两档是唯二能进到 `/welcome` 与 `/create` 的检查 —— 其余脚本的 ROUTES 都不含它们,因为路由守卫 `if (game.started) return { name: home }` 会把已有存档弹回首页。巡页与弹窗巡逻拿的都是好人存档，这些 UI 根本不出现 —— 前几轮修的三处触控缺陷里有两处就是这么漏掉的。**坏值扫描要扫整页、且认五类**:`NaN/Infinity/undefined` 只认得「非有限」那一类,而 `Number.isFinite` 挡不住**有限的超范围值** —— 坏档写 `age: MAX_VALUE` / `lastAt: 8640000000000001`,分别印成 `1.7976931348623157e+308` 与英文 `Invalid Date`/`NaN月NaN日`(三者都是真浏览器实测)。科学计数要盖住两种写法:裸插值的 `1e+308` 与 formatGN 兜底的 `1.80e308`(后者指数无符号,只写 `e\+` 会漏)。夹具也必须灌**有限巨值**而不是 NaN:NaN 走的是另一条修复分支(实测只拆 age 上界、夹具仍灌 NaN 时照样全绿;换成 MAX_VALUE 后 18 个路由立刻全红)
- `bun run build:android` / `build:apk` — 安卓客户端打包
- `bun run build:electron --win` — Windows 桌面客户端打包，产物在 `pkg/`（完整包 + 增量包）
- 楷体打包：`uv run scripts/fonts/build-kai-font.py`

## Code Conventions & Common Patterns

- **提交信息：Conventional `type(scope): subject`**，commitlint（husky commit-msg）强制，header ≤200 字。**subject 与 body 都用中文**（中国古典文字修仙项目）。**Body 必须是逐条 bullet（`- x`），一条事实一行，禁止散文段落**——owner 用 filter-branch 重写过历史，要求干净的行项目。
- **提交粒度**：每个 commit 最小完备——单一主题、自包含、可独立评审/回滚，能单独看懂改了啥。body 仍逐条 bullet、一行一事实；特别小的 trivial 改动（几行、同主题）允许并入同一 commit，commit 数不设硬指标，以真实有效改动为准，绝不灌水凑数。
- **持久化 store 必须有 `sanitize()`**：见 storeResilience.spec.ts（从源码抓 `persistConfig` 列表逐一验证）。新增持久化 store 没有 sanitize → 测试直接红。
- **语义色禁用裸 hex**：颜色只以 `--color-x-rgb`（裸 RGB 通道变量）定义在 `src/style.css`；`tailwind.config.js` 的 `withAlpha` 构建 `rgb(var(--x)/<alpha-value>)` 支持 `bg-ink/10` 与 color-mix；暗色主题在 `html[data-theme='dark']` 下仅覆写通道变量。palette.spec.ts 红线：明暗 token 1:1、每 token 映射进 tailwind、无同值异名、源中引用的颜色名必须存在、slash-opacity 只能来自 config 步进、强文本 ≥4.5:1、印面 cream `#f6f1e5` 需匹配 `.btn-seal` 与双主题印底、CIE76 保证品质/元素层级可区分。
  - **朱/金/靛/紫印章上的 scarlet 印面文字用 `.seal-face` 类，不要用 `text-paper`**（dark 下 text-paper 会反成近黑）。
- **字体**：`font-kai` 仅用于标题/境界名/名号，正文用系统栈。捆绑楷体子集 1.5MB（"GB 屏幕阅读版"）；新增装饰字形须进 `build-kai-font.py` 的 `SYMBOLS_FROM_SYSTEM` 白名单，否则构建失败。
- **动画**：`@keyframes` 定义在 style.css；必须同时尊重 `@media (prefers-reduced-motion: reduce)` 与 `.reduce-motion` 块，且两处都要把 `animation-delay` 归零。键盘可访问：全局 `:focus-visible` 朱砂描边已存在，别用 `outline-none` 干掉；纯图标按钮要有 `aria-label`。
- **Big number 注意**：`GNum.toNum()` 在 e>308 返回 Infinity，处理超大数值前先守卫。
- **`Math.max` / `Math.min` 挡不住 NaN**（反复踩过）。`Math.max(0, NaN)` 与 `Math.min(1, NaN)` 都返回 NaN，两道钳制串起来也留不住它。坏档里的非法数字、`Number(undefined)`、`0/0` 都会产生 NaN，它会一路穿到渲染（界面印出 NaN）或音频（`gain.rampTo(NaN)` 污染参数）。钳制前先 `Number.isFinite` 判断，或直接用 `utils/saveShape` 的 `asFiniteNumber(v, fallback, min, max)`(四档都实打实生效:`min`/`max` 可省,给的顺序固定为先下限后上限;**别再各处手写 `Math.min(CAP, asFiniteNumber(...))`** —— 写漏一处不报错、也没有判据,`age` 与 `totalPlaySec` 两个缺陷就是这么漏的)。**判据要能证明抓到**：无音频/无 DOM 环境下 `applyPrefs` 之类会提前 return，经上层函数测「不抛」是抓不到回退的，得直接把纯函数导出来测值。
- **层级地雷（反复踩过）**：灵石相关的报价/奖励/花费曲线（经 `stoneByTier`）一律骑 `maxTierForMajor(major)` 的真实区域阶梯（至 32 阶）——**别拿境界大阶 `major`(0-20) 当层级**。坊市装备价、悬赏贡器门槛、`playerTier`(成就/每日/主线灵石奖励 + 灵脉投点/迁移费) 都曾固死在旧尺 `min(20, major*2+2)` 上、在混沌道祖处偏约 2.2e5 倍才被修掉。新增 `stoneByTier` 调用点前，先对照 `marketService.marketTier` / `bountyService` / `pillCraftCost` 确认用的是同一把尺。
- **数据流**：改数值去 `src/data/`，改逻辑去 `src/core/`，改展示去 `src/ui/`，不要跨层硬编码。
- **测试**：`describe/it` 用中文 given-when-then，真实断言，刻意故障注入证明测试能抓 bug。

## UI Copy（界面文案）

用户定的文案规范（2026-09-25；AI 自主生成约束 2026-10-01 补），按本单机离线项目改写。适用于全部界面文案（toast、错误信息、按钮、空态、提示、确认框），也适用于与用户的对话、任务过程说明与最终总结。**例外**：剧情、世界观、物品 / 功法 / 装备 / 首领描述、战报逐回合描写、版本说明、隐私条款正文，允许完整长句，但同样不劝导、不煽情、不车轱辘话。

> 最终原则：**少说，不解释，不劝导，不煽情，不文学化。** UI 文案是系统状态，不是对话。只告诉玩家现在是什么状态，不替玩家思考、做决定、规划下一步。

### 基本规则

1. **极度简短**：只写当前状态、结果或必要操作，不解释、不铺垫、不扩展。能用 4 个字就不写 8 个字；能用短语就不写句子；能不写就不写。不为「让玩家更容易理解」加背景、原因或操作建议。
2. **禁止 AI 式解释**：不主动解释「为什么」。禁用句式：「因为……所以……」「由于……」「当前……因此……」「请……以便……」「……后可以……」「……即可……」「……方便……」「……帮助你……」。禁用按钮上的拒因不算解释（见「固定写法」）。
3. **禁止主动给建议**：除非是明确的引导按钮或教程（如首页「第一步」格的「去历练」「去突破」、炼丹缺料的「去坊市续草」「去历练攒石」、修行志的「去办」、iOS「添加到主屏幕」三步提示），不告诉玩家下一步该做什么。
4. **禁止把系统状态写成客服话术**：「货架刚换新,请按新货再买」→「货架已刷新」。
5. **禁止无意义的世界观文案**：普通 UI 状态不为「游戏感」做文学化加工。「山风掠过,四下无声……」→「暂无战报」；「纪录待创」+「破界之时,自见分晓」→「暂无纪录」。
6. **优先标签，不用句子**：本项目常用状态词：「暂无战报」「暂无藏品」「暂无纪录」「未解锁」「已装备」「未装备」「行囊已满」「无可化尘」「强化已至上限」「闭关中」「历练在途」「导出失败」「存档写入失败」。
7. **删除礼貌废话**：「请稍后再试」「请耐心等待」「感谢您的理解」「建议您……」「你可以……」「如果……可以……」，除非确实承担明确的操作指引。
8. **一个状态只说一个事实**：状态、原因、操作分别由 UI 承担，不塞进一条文案。例：「已上锁:先在行囊解锁,方可分解」→ 分解钮（纯图标）的 aria-label / title 写「分解(已上锁)」，解锁交给同一弹窗里的锁定钮。
9. **长度上限**：普通 UI 状态 ≤ 8 个汉字；按钮 2～6 个汉字；提示尽量 ≤ 12 个汉字；错误信息 ≤ 10 个汉字。按汉字计，「应 战」中间的空格是排版。本项目按钮常在主词后带代价或拒因（「应 战(远征在途)」「投一点 · N 石」「确认开洗 · 至多 灵石N·尘×M」），这部分不计，主词守 2～6 个汉字（对原规范的适配，见「禁用即给原因」）。

### AI 自主生成文案的强制约束

自行设计界面、补交互、写空态 / 错误态 / 提示时：

- **默认不新增文案（最重要）**：需求没有明确要求加文案，不因自己的产品判断新增。确需状态提示时用最短表达。优先级：已有文案 > 状态词 > 短语 > 完整句子。
- **不替玩家思考**：不因推测玩家「可能不知道怎么办」就加原因解释、操作建议、下一步指引、使用技巧、功能说明、安慰 / 鼓励 / 礼貌性文字。
- **完整体验 ≠ 完整解释**：禁止「可能不知道为什么 → 给原因」「可能不知道怎么办 → 给建议」「可能觉得空 → 加一句提示」「页面太空 → 加氛围文案」「信息不够完整 → 补说明」。空白本身是合法 UI 状态；「暂无藏品」「未解锁」本身就是完整状态。
- **优先用 UI 表达**：能用按钮、标签、图标、数值、状态、Tooltip、颜色、禁用状态、进度条、空状态、页面标题表达的，不另写说明；UI 已经表达清楚时可以不写字。
- **不擅自设计客服式交互**：「请稍后再试」「你可以尝试……」「建议……」「可以前往……」「换一个再试」「如果仍然……」「为了……」「这样可以……」只在明确的操作引导或新手教程里允许。
- **不擅自制造世界观**：普通系统 UI 不加旁白、世界观描述、评价、情绪、玩笑、隐喻、文学化表达；除非该位置本身就是剧情、区域描述、首领描述或道途叙事等内容文本。
- **发现问题不自补方案**：灵石尚差不加「灵石自历练与悬赏来」；败于首领不加「需再蓄力」；导出失败不加「请检查存储空间后重试」；行囊已满不加「腾一席再来」。只写当前事实；第 3 条列的引导钮不在此列。
- **像系统输出，不像人说话**：✗「这个文件是空的,换一个再试」→ ✓「文件为空」；✗「复制失败 —— 异常记录就在「导出存档」里,可整份发给我们」→ ✓「复制失败」。
- **状态词不扩写**：✗「行囊中无可化尘之物」→ ✓「无可化尘」；✗「你正在闭关静修,心无旁骛,暂勿外出历练」→ ✓「闭关中」。

### 固定写法

- **缺资源**：知道差额写「X尚差 N」（「灵石尚差 20」），拿不到差额才写「X不足」；门槛写「灵气不足 · 需 N 缕」。缺哪样报哪样，两样都缺用「 · 」并列。
- **在途互斥**：拒因只用「闭关中」「历练在途」「身在秘境」「远征在途」（后三种以 `src/core/endgameActivity.ts` 的 `endgameBusy().reason` 为准，新代码取 `.reason`；按钮正文等处另有同词字面量，改词须全仓搜），不另造说法。
- **不可逆操作**：风险标「不可逆」；两步确认的取消钮写「再想想」，不用「取消」「确定」；确认钮默认写「确认 + 操作名」（确认删除 / 确认分解 / 确认散去 / 确认凝炼 / 确认返还 / 确认重写 / 确认熔尽 / 确认重铸 / 确认开洗），连 升 / 连 投 / 连 炼 / 开 炉 ×N / 清理化尘 / 改 立 这几处复述动作（「改 立」由 `src/core/veinVisibility.spec.ts` 钉着）；`src/ui/irreversibleConfirm.spec.ts` 只查它列出的文件。
- **禁用即给原因**：禁用按钮上直接写拒因（状态词或差额），如「应 战(远征在途)」「修为未至圆满」「灵石尚差 N」，不写句子；纯图标钮的拒因放 aria-label 与 title（分解钮「分解(已装备)」）。
- **空态**：优先「暂无 + 具体名词」（暂无战报 / 暂无丹药 / 暂无灵兽）；有对象但无可操作的写「无可 + 动词」（无可化尘）。
- **存档与文件回执**：失败写「X失败」（导出失败 / 复制失败 / 存档写入失败）；坏文件写「文件为空」「文件无法读取」。单机离线，不写连接、同步类状态词。

### 示例

| 错误 | 正确 |
| --- | --- |
| 此器已至锤炼之极,再锻无益 | 强化已至上限 |
| 行囊空空,去历练中寻些机缘吧 | 暂无藏品 |
| 器灵尘尚差 2,炉火难续(分解闲置装备可得) | 器灵尘尚差 2 |
| 导出没能完成,请稍后再试 | 导出失败 |
| 这个文件读不出来,换一个再试 | 文件无法读取 |
| 上次存档没能存下 —— 本机容量可能已满。请先「导出存档」留一份,再清理本机空间或换设备导入。 | 存档写入失败 |
| 此世气象尚未凝成。天地未就,不妨先去历练,待此世凝成再来。 | 此世未成 |
| 今日已兑满,明日再来 | 今日已用尽 |

### 写完先做删除测试

- 删掉一半，玩家还能理解吗？能 → 删。
- 删掉这句，玩家还能完成当前操作吗？能 → 删。
- 只是在解释系统为什么这样设计？→ 删。
- 只是在告诉玩家「你可以去做某事」，而 UI 已有对应按钮？→ 删（明确的操作引导除外）。
- 只是让玩家「感觉更容易理解」，或让空状态「不那么空」？→ 删。
- 像客服在和玩家说话？→ 改成系统状态。
- 能直接变成 2～6 个字的标签？→ 用标签。

### 对话与总结

同样适用：只报状态、结果、必要操作；不铺垫、不解释设计原因、不主动给建议、不客套；能用标签或短语就不用句子，一行一个事实；数字、路径、错误原文照实给出，不因求短省略事实。

## Commit Conventions

- **Conventional Commits**; **message in Chinese** (subject & body, this is a Chinese classical cultivation project); concise subject (`type(scope): summary`).
- Body is a **list of bullets** (one point per line), clear and **without redundant padding** — filler destroys the retrievability of the information.
- **Commit granularity (minimal, complete)**:
  - One commit = one logically complete, self-contained change (code + its tests landed together).
  - A one-line change does not get its own commit; fold it into a related small change to avoid fragmentation.
  - Do not cram thousands / tens of thousands of lines into a single commit; unless a deep review confirms it is inherently minimal-and-complete (mechanical refactor, codegen, wholesale migration), in which case note the exception in the message.
  - Don't split for splitting's sake; prefer merging like small changes together.
- Workflow: `commit_message.txt` → `git commit -F` → delete; **only commit when the user explicitly asks**.
- **NEVER** `--no-verify`, force-push `main`, or append a `Co-Authored-By` AI attribution.

## 文档提交（写作边界）

历史里文档提交长期压过代码提交：近 200 条里 **73 条 `docs(plans)`**（36.5%），
而 `docs/superpowers/plans/` 下的文档**几乎没有被代码或脚本引用过**（全仓仅 1 处，
来自 `format.ts` 的注释）。那不是文档，是流水账。

**默认不写。** 满足下面任一条才动笔，且单次提交不超过 30 行：

| 该写 | 不该写 |
| --- | --- |
| 修了一个缺陷，**根因不明显**（要读三处以上才看出来） | 「本轮查了 A、B、C，都没问题」 |
| 一个反直觉的取舍，**后人会想改回去** | 复述 CHANGELOG 已经写过的内容 |
| 一条新判据**为什么这样定阈值** | 列举跑过哪些命令、看到什么输出 |
| 删除/替换某个机制的理由 | 「下一步可以做什么」的规划 |

- **零发现不提交。** 没找到缺陷的那一轮，没有可交付物；把「查过且稳」并入已有的查稳表，
  单条一行，不另起一节。
- **CHANGELOG 归用户价值**（玩家能感知的变化），**plans 归根因与取舍**（维护者才关心的）。两边都写同一件事就是赘述。
- **CHANGELOG 详细，对外简短**：`CHANGELOG.md` 收全部版本，记根因与实测（给维护者）；`RELEASE_NOTES.md` **只放最新一版**，一行一条的玩家可感变化（给 Release 页）。历史版本的正文已固化在各自的 Release 页上，仓库里不重复存。
- 文档里**不写命令输出**。要证明什么，写成一句结论，别贴终端记录。
- 一次性文档（设计稿）在**实现落地后删除**：代码就是事实源。若某个 spec 需要读它做校验
  （如 `tribulationDoc.spec` 读界膜设计稿），那才保留，并在文档开头写明被谁读。
- `docs/` 根目录**不入库**（`.gitignore` 的 `docs/*`），本机审计文档放那里。

**判断方法**：写完问「删掉这段，下一次改这块代码的人会做错什么？」答不上来就删。

## Important Files

- `package.json` — 版本/脚本/依赖入口
- `src/main.ts` — 应用入口
- `src/style.css` + `tailwind.config.js` — 设计系统（颜色/字体/动画/dark 主题）
- `src/core/engine.ts` — 在线心跳单例
- `src/core/offline.ts` — 离线结算（sanitizeOfflineInputs → engine.start 时调用各持久化 store 的 `.sanitize()`）
- `src/utils/storage.ts` — 存档持久化/加密/迁移（SAVE_PREFIX、SAVE_VERSION、PERSISTED_STORES）
- `src/utils/gnum.ts` — 大数
- `src/router/` — 路由与首启守卫
- `scripts/test-report.mjs`、`ui-smoke.mjs`、`focus-check.mjs`、`aria-check.mjs`、`multitab-check.mjs`、`layout-check.mjs`、`offline-check.mjs`、`treasure-check.mjs`、`world-check.mjs`、`orb-check.mjs`、`detail-geometry.mjs`、`modal-patrol.mjs`、`edge-states.mjs`
- `.github/workflows/` — CI 定义
- `vite.config.ts` / `vitest.config.ts` / `tsconfig*.json`

## Runtime/Tooling Preferences

- 必需运行时：**Bun**（开发与构建）。Windows 上 `layout-check` 等个别脚本需用 `node`。
- 包管理：`package.json` 锁定，安装用 `bun install`。
- Node/TS 栈：Vue 3.5、Pinia 3、TS 6.0 strict、Vite 8、Tailwind 3.4、Vitest 5、lucide-vue-next、Tone.js（音频）、CryptoJS（存档 AES）。Capacitor 8 / PWA。
- Browserslist：Chrome≥51 / Android≥7 / iOS≥12 / Safari≥12。

## Testing & QA

- **框架**：Vitest 5；测试与实现同目录共存 `*.spec.ts`。用例条数与分目录明细不写进文档（`bun run test:report` 每次自己打；`bun scripts/docs-check.mjs` 只核 README 里那一处总数）。
- **运行**：全量 `bun run test`；分桶报告 `bun run test:report`。
- **红线测试（改了相关逻辑必须保住）**：
  - `storeResilience.spec.ts` — 持久化 store 必须带 `sanitize`，且经恶意损坏用例。
  - `palette.spec.ts` — 颜色 token/对比度/印面色不变式。
  - `dataIntegrity.spec.ts` — 每个声明的 key 可读可写。
  - `importCorruption` — 半损坏/垃圾存档要么水合要么干净拒绝，且保留本地存档。
  - `combat.spec.ts` — 无死循环，HP 在 0..1。
  - `offlineCap.spec.ts` — 离线上限生效，混沌道祖 5 条离线台词有限。
- **惯用模式**：TTL / 去重淘汰用 `vi.useFakeTimers`。
- **QA 脚本**：`test-report.mjs`（按系统分桶，失败/整文件失败/未归类/文档例数/vitest 非零退出即退出 1）；`ui-smoke.mjs`（375x812 交互冒烟，pageerror + 坏值泄漏即失败，跳过破坏性按钮）。**坏值模式表与 edge-states 同口径，两处都要认**：`NaN/Infinity/undefined` 只覆盖「非有限」那一类，还须有 `Invalid Date`、`[object Object]`、以及**用正则**匹配的科学计数 `[0-9]e\+?[0-9]{2,}`（裸插值带 `+`、formatGN 兜底不带，字面量 includes 永远匹配不到任意指数）。两边各写各的表历史上就分叉过 —— `edgeStatesShape.spec` 拿同一批样本喂两张表比对结论；`layout-check.mjs`（38 项自检：无横向溢出、双栏 dvh 固定、触控目标 ≥28px、模态触控巡逻、tab-rail 粘性、无纵向挤压/孤行标点/数字单位断行、a11y 图标 aria；约 10 分钟，仅本地）；`focus-check.mjs`（**切页焦点落回 main** + **弹窗内 Tab/Shift+Tab 不逃逸** + **17 页可点元素都能 Tab 到** + **首启两页的键盘可达性**）。首启那两页必须用**没存档的新上下文**：17 页那份清单铺了 lateSlices，而路由守卫 `if (game.started) return { name: 'home' }` 会把带存档的访问弹回首页，故 `/welcome` 与 `/create` 从来不在清单里，它们的可点元素（同意勾选、随机道号、逆天改命、踏入仙途）也从未验过能不能 Tab 到；`edge-states` 能进这两页但只验状态解释与触控尺寸。走法是「点开始 → Tab 到同意勾选 → 空格勾上 → 同意并开始 → 等传送动画」，等待须 ≥3.5s（`enterTimer` 2500ms，等短了停在 /welcome 会让建号页那段整段不执行）。判据不止 tabIndex，还要回读 `checked` —— 只验能不能聚焦、不验勾选逻辑，勾选坏了照样绿。最后那一条是后加的：此前只验「焦点在哪」不验「能不能到」，真有 17 个可点元素 Tab 不到 —— 一查全是 `role="tab"` 的 roving tabindex（整个 tablist 只留一个 `tabindex=0`，靠左右键走），那是 WAI-ARIA 的正确做法。故判据须**排除规矩的 roving**（在 `role=tablist` 里 + 自己是 `role=tab` + 同组另有 `tabindex=0` 的兄弟，三条同时成立才豁免），否则报的全是假阳性；而豁免条件写松了又会把真缺陷一起漏掉 —— `focusShape.spec` 五个方向钉住它。`offline-check.mjs`（SW 接管 + 离线启动 + 发布接管）；`main-quest-end.mjs`（主线走到末章后不再重复发赏：注入「末章待领」存档，跨过引擎 30 秒的补扫周期看提示条与存档下标有没有再动）；`treasure-check.mjs` / `world-check.mjs` / `orb-check.mjs` / `detail-geometry.mjs`（形制实测：量的是真实 DOM 上的层级、几何、命中与读屏属性，单测只能证明「源码里写了那一句」）。CI 对 `test-report` 限 maxWorkers=4。
- **以上 17 份 QA 脚本 CI 一份都不跑**（`pr-check.yml` 只跑 `check` / `test:report` / `build` / `mutation-scan` / `commitlint`；`build.yml` 是发版流程，不在 PR 上跑）。故 CI 绿只代表类型、单测、构建与变异扫描四件事,界面坏了它看不出来 —— 改动 UI 或存档路径后须本地跑对应的那几份。`layout-check` 早注明「仅本地」,其余十几份此前没写,容易被当成 CI 也会跑。清单在 `distGuardCoverage.spec` 的 `QA_SCRIPTS` 里,新增脚本记得同时登记。
- **Git 保护**:main 仅通过 PR merge,禁止 force-push;v* release tag 只由发布流水线打。PR 校验 CI = 类型检查 + lint + 单测 + 生产构建全部绿。**CHANGELOG.md 需更新**(新增 / 调整与优化 / 修复 三节,格式 `## [ver] — date · 副标题`);`RELEASE_NOTES.md` 换成当前版本那一节(只留最新)。
- **历史线性**:main 历史必须线性,禁止 merge 提交。合入 PR 一律用 `gh pr merge --rebase`,逐提交保留分支历史——**默认不要用 `--squash`**:合入用 squash 会把分支上那几个「可独立评审」的提交并成一个,提交条目在 main 历史里就没了(除非用户明确要压成单个提交);严禁「Create a merge commit」/ `gh pr merge --merge`(会在 main 上引入双亲 merge 节点,破坏线性)。同步主干一律 `git rebase main`,禁止「Merge main into …」式提交(`.github/workflows/history-linear.yml` 会把这类提交判为失败,其权威合并期闸门是分支规则集「Require a linear history」)。
- **PR 承载多 commit**：一个 PR 可承载多个 commit；PR 内每个 commit 都须能被独立评审，且 PR 作为整体说明改动主题。
