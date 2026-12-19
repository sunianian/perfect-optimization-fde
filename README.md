# 当铺二当家笔记本 · 小蛛值班台

> 小蛛的值班笔记：账、货、客人，还有你什么时候犹豫。

《完美优化》直播间背后的 **当铺二当家笔记本**：一个无需构建工具的本地 Node Web 服务，包含实时 Dashboard、OBS 人物叠加层、MCP 透明代理、规则速查和 GitHub Pages 静态快照。

小蛛的官方黑蜘蛛形象见 [小蛛黑蜘蛛角色卡](reference/完美优化-小蛛角色卡.md)；第三位常驻角色、前代 FDE-00「老涣」的设定见 [老涣角色卡](reference/完美优化-老涣角色卡.md)。

**公共快照（演示数据）**：<https://sunianian.github.io/perfect-optimization-fde/>

> GitHub Pages 是静态快照：任何人可以随时打开，但**不会自动实时刷新**。实时版由本机 `npm start` 提供。
> 当前公共页面里的数字和“寒潮物流延误”等事件全部是 **DEMO 演示数据**，不是游戏真实战绩。

![当铺二当家笔记本预览](screenshots/dashboard-preview-cropped.webp)

## 它现在能做什么

- **实时 Dashboard**：现金、总资产、营业日净增、事件雷达、优化提案、小蛛行动时间线。
- **日常运营账本**：按营业日切换查看营收、商品成本、日常支出、净利、成交单数、售出件数、客流、成交率、客单价；下方有当日流水、小蛛批注和用时，再给一条有数字依据的蛛评。顶部值班快讯条与“小蛛值班嘴替”会随状态更新。
- **全店体征 / GAME PULSE**：六派系声望条（含隐藏的 13 区卡特尔）、最近成交对象（阵营、预算、不耐烦、需求、成交、声望变化）、门面吸引力与垃圾惩罚、排队、房租、夜服、代币、王尔德人情、特性、通缉海报、委托板、Exchange、库存与晨报原文。所有数字都从快照读取，未知显示 `—`。
- **价值复盘 / REVIEW**：活动不再是一条到底的流水账。默认只留下“值得看”的少量条目，显示落袋利润、省下时间、事件额外收益、声望变化；可按决策 / 成交 / 事件 / 对象 / 账本筛选，也可按营业日查。系统快照、读账等过程记录收进“全部”，不会冒充满屏价值。
- **视觉与口吻**：纸色年度报告、粗黑边、硬阴影、荧光绿标签；全店体征与老涣档案保留深色底。净利润与涨跌用 A 股习惯“红涨绿跌”。小蛛默认叫你“你”，偶尔用“您”是阴阳；嘴欠、腹黑、说人话，但不编数字、不辱骂、不威胁。角色卡与直播章程已按这个口径更新。
- **OBS 人物叠加层**：一个真正的小蛛人物形象——老板设计的**黑蜘蛛透明立绘**（圆护目镜、旧保温罐、贴满补丁的行李箱、八条腿）。画面 470px 宽、透明底，包含当前忙什么、AI 角色配音标识和三格实时摘要。
- **真实数据通道**：`scripts/mcp-proxy.mjs` 透明包着 `probably-stolen-mcp`，不改工具协议；它会自动采集 `get_live_shop` 的日/现金/房租/排队/当前客人、`get_shop_report` 的吸引力/通缉/委托/交易所/夜服/晨报、`list_live_inventory` 的库存快照，并保留 `reportEvents`。
- **可审计的指标**：所有汇总都从 `data/events.jsonl` 推导，原始事件保留。省时、资产差、事件关联收入、额外收益分开标注，不混成一张“AI 战绩”。
- **规则速查**：本地可搜索官方模组指南、MCP 实玩指南、工具说明和整理速查（`/api/rules/search?q=`）。网页右下角也直接可查。
- **小蛛可调用规则 CLI**：`node scripts/rules-query.mjs "罚款 被捕 条件"` 直接返回带来源章节的规则片段，无需 web 服务。
- **公共页面**：`npm run build:pages` 生成 `docs/`，由 GitHub Pages 托管；页面会读取 `data.json` 静态快照并标注最后更新时间。
- **公开页底部的老涣档案与抖音入口**：老涣的 FDE-00 旧人事档案区使用新全身透明立绘（旧账本、铅笔、钥匙串、搪瓷杯）；旁边是老板的抖音二维码。页头有“老涣旧档案 ↓”和“抖音二维码 ↓”锚点，窄屏下自动改为纵向卡片。

### 当前边界（必须先说清楚）

1. **它是执行层的观测/呈现/记录层，不是自带大模型的自动打游戏程序。** 真正做决策与调用工具的是你在 DSH 里的小蛛会话 + `probably-stolen-mcp`。
2. 游戏端桥还没在这台机器上启用，所以没有“真实游戏 e2e 已验证”的声明。公共页面是演示数据。
3. “节省时间”是**估算**：`configured-human-baseline-estimate`，默认人工基线是可改的配置，不是实测。实测部分只有 AI 自己的 `decision.seconds`。
4. `totalWealth` 是游戏的总资产估值，不是会计利润。日结缺少 `profit` 时，先用营收−商品成本−日常支出推算（标“流水推算”）；仍缺才用 `wealthEnd - wealthStart`（标“资产差估算”，带 `≈`）。
5. 事件“关联收入”只是挂在事件上的成交额；“额外收益”必须有独立依据才会显示。不要把全部关联收入说成因果增益。
6. 规则库不是“全部规则”的保证。它是可搜索的本地文档 + 整理速查；遇到不确定，以最新游戏状态和官方指南为准。

## 一分钟启动

```powershell
cd fde-console

# 可选：先灌入明确标注 DEMO 的七日演示账本
npm run seed:demo

npm start
```

然后打开：

- **Dashboard**：<http://127.0.0.1:8787/>
- **OBS 人物叠加层预览**：<http://127.0.0.1:8787/overlay.html?preview=1>
- **OBS 浏览器源（无预览背景）**：`http://127.0.0.1:8787/overlay.html`

不需要 `npm install`（只有 Node.js ≥22 内置模块）。

清空演示账本：

```powershell
npm run reset
```

## 架构

```text
DSH 里的小蛛会话
  │（MCP stdio）
  ▼
scripts/mcp-proxy.mjs ────── 透明转发 JSON-RPC ─────► npx -y probably-stolen-mcp
  │                                                  │
  │ /api/ingest：工具状态、get_live_shop、             └─► Game Mods Bridge → Probably Stolen
  │ get_shop_report、reportEvents
  ▼
server.mjs（127.0.0.1:8787）
  ├─ SSE /api/stream → Dashboard + OBS overlay（实时）
  ├─ data/events.jsonl（原始事件账本，逐行追加）
  └─ scripts/build-pages.mjs → docs/ → GitHub Pages（静态快照）
```

## 接入真实游戏

### 1. 让 FDE 真正能操作

先按 [《完美优化》第一季直播方案](reference/完美优化-第一季直播方案.md) 的准备步骤：使用**试验存档**，游戏内启用 `Probably Stolen MCP Bridge`，先 `PROBABLY_STOLEN_READ_ONLY=1` 做只读彩排。

### 2. 启动本地控制台

`npm start`，确认 <http://127.0.0.1:8787/api/health> 返回 `ok: true`。

### 3. 在 DSH 中把 MCP 命令换成透明代理

原来如果配置的是：

```text
command: npx
args: ["-y", "probably-stolen-mcp"]
```

改成：

```text
command: node
args: ["D:\...\fde-console\scripts\mcp-proxy.mjs"]
```

环境变量沿用原来的 `PROBABLY_STOLEN_READ_ONLY`。代理会把原 MCP 的 stdout/stdin 原样转发，不会替换工具结果；它只旁听并把状态/观察写进 `/api/ingest`。

可选环境变量：

| 变量 | 默认 | 说明 |
|---|---|---|
| `FDE_CONSOLE_URL` | `http://127.0.0.1:8787` | 本地控制台 |
| `FDE_INGEST_TOKEN` | 空 | 如果服务设置了该环境变量，控制台会要求 `Authorization: Bearer` |
| `FDE_MCP_COMMAND` | `npx` | 也可指向本机 `probably-stolen-mcp` 的 `dist/main.js` 或 node |
| `FDE_MCP_ARGS` | `["-y","probably-stolen-mcp@0.16.1"]` | JSON 数组 |

代理自动完成：

- `get_live_shop` → `day`、`credits`、`daysUntilRent` → `observation`；同时把 `queuedCustomers`、`rentAmount`、`wildFavor`、当前客人等送入 `shop.report`
- `get_shop_report` → `totalWealth`、`reportEvents` → `observation` / `event.observed`；同时把 `storeAttractiveness`、`trashAttractivenessPenalty`、`commissaryTokens`、`requests`、`wantedPosters`、`clientele`、`exchangeOffers`、`nightlyServices`、`activePerks` 等送入 `shop.report`
- `list_live_inventory` → 物品名称/数量/容器/重要标记 → `inventory.snapshot`
- 每次工具调用 → 现场状态 + 一条 `note` 时间线（耗时以 ms 记录）

### 4. 让 FDE 记录高层事件（交易/决策/日结/事件利用）

代理能“看到工具”，但只有 FDE 知道它为什么这样做、利润是否已确认、哪一单利用了事件。用 CLI 把这些问题记成结构化事件：

```powershell
# 一次决策（seconds 为本次 AI 实际处理用时；人工基线在 config.json）
node scripts/fde-ingest.mjs '{"type":"decision","day":6,"kind":"trade","summary":"接住包装食品大单","seconds":12,"outcome":"当日最高营收"}'

# 一笔成交：day 用来归属营业日；items 用来算售出件数
node scripts/fde-ingest.mjs '{"type":"trade","day":6,"summary":"批量包装食品：老主顾回单","revenue":160,"cost":102,"items":[{"name":"包装食品","qty":2}]}'

# 一个事件被利用（linkedRevenue 是关联成交，extraProfit 必须注明 basis）
node scripts/fde-ingest.mjs '{"type":"event.used","eventId":"event-id-from-reportEvents","used":true,"summary":"寒潮窗口优先卖水库存","linkedRevenue":320,"extraProfit":45,"basis":"estimate"}'

# 一个营业日结账：日常运营数据 + 日结净利
node scripts/fde-ingest.mjs '{"type":"day.close","day":6,"revenue":510,"cost":330,"expenses":55,"visitors":16,"trades":4,"profit":125,"wealthStart":835,"wealthEnd":960,"creditsStart":545,"creditsEnd":670,"note":"记录利润"}'

# 优化提案状态
node scripts/fde-ingest.mjs '{"type":"proposal","proposalId":"p-001","title":"先优化老板的犹豫时间","detail":"决策超过15秒，默认采用小蛛的方案","status":"signed","day":1}'

# 一次成交对象画像（budget/impatience/wants 可空）
node scripts/fde-ingest.mjs '{"type":"customer.encounter","day":6,"name":"埃莉诺","factionId":"FACTION_UPPER_LEVEL","intent":"buy","budget":300,"impatience":10,"outcome":"deal","tradeValue":160,"reputationDelta":4,"wants":"包装食品","note":"第二次来，认品质不认赠品。"}'

# 派系声望快照（amount 是游戏 StoreReputation 原值，不是估算）
node scripts/fde-ingest.mjs '{"type":"reputation.snapshot","day":8,"factions":[{"factionId":"FACTION_LOWER_LEVEL","name":"下层区","amount":42},{"factionId":"FACTION_SECURITY","name":"治安部","amount":20}]}'

# 店况/委托/库存，一般由 mcp-proxy 自动写；也可手工补
node scripts/fde-ingest.mjs '{"type":"shop.report","day":8,"storeAttractiveness":58,"trashAttractivenessPenalty":12,"queuedCustomers":3,"rentAmount":300,"rentIsActive":true,"nightlyServicesCost":75,"commissaryTokens":18,"wildFavor":4,"propertyPrice":1800,"propertyPaid":false,"activePerks":["八面玲珑","舌灿莲花"],"wantedPosters":"李北文\n屠夫","requests":[],"exchangeOffers":[],"nightlyServices":[]}'
```

也可以给 `fde-ingest.mjs` 传 `--file event.json` 或 `-`（从 stdin 读）。这需要 FDE 的会话有本地命令工具；若没有，可让老板的监听脚本代发。

## 事件账本的字段

事件是 JSON Lines，每行一个；`ts` 会被规范成 ISO 时间。`demo: true` 的事件会被界面识别为演示数据。

| `type` | 必填/常用字段 | 用途 |
|---|---|---|
| `session.start` / `session.end` | `title`, `sessionId` | 值班状态 |
| `status` | `state`, `label`, `line` | OBS 上“此刻在忙”与人物状态 |
| `observation` | `day`, `credits`, `totalWealth`, `daysUntilRent` | 只更新实际带上的字段，后到的部分快照不会清空其他字段 |
| `event.observed` | `eventId`, `name`, `kind`, `description`, `priceEffects`, `firstDay`, `lastDay` | 晨报事件 |
| `event.used` | `eventId`, `used`, `summary`, `linkedRevenue`, `extraProfit`, `basis`（`estimate`/`measured`） | 是否利用、关联收入、额外收益 |
| `decision` | `kind`, `summary`, `seconds`, 可选 `day`, `baselineSeconds` | 节省时间的计算基础；带 `day` 时也归入当天运营面板 |
| `trade` | `day`, `summary`, `revenue`, `cost`, `items`（`name`/`qty`）, 可选 `profit`, `eventId`, `eventUsed` | 交易与事件关联；`day` 用于归入营业日 |
| `day.close` | `day`, `revenue`, `cost`, `expenses`, `visitors`, `profit` 或 `wealth...` | 营业日账本；还支持 `expenseNote`, `note`, `review` |
| `shop.report` | 任一店况字段：`storeAttractiveness`, `trashAttractivenessPenalty`, `queuedCustomers`, `rentAmount`, `nightlyServicesCost`, `commissaryTokens`, `wildFavor`, `requests`, `exchangeOffers`, `nightlyServices`, `wantedPosters`, `clientele`, `activePerks`, `propertyPrice`, `propertyPaid`, … | 店况快照；后到的部分快照按字段合并 |
| `reputation.snapshot` | `day`, `factions: [{ factionId, name, amount, color?, perks?, strength?, influence? }]` | 派系声望；`amount` 是游戏原值 |
| `customer.encounter` | `day`, `name`, `factionId`, `intent`, `budget`, `impatience`, `wanted`, `isAug`, `outcome`, `tradeValue`, `reputationDelta`, `wants`, `note` | 成交对象画像与本次关系变化 |
| `inventory.snapshot` | `day`, `items: [{ name, quantity, category? }]`, `containers` | 库存快照（由 `list_live_inventory` 自动写入） |
| `proposal` | `title`, `detail`, `status` | “优化提案” |
| `alert` / `note` | `message`, `detail`, `level` | 风控警告、过程记录 |

指标口径详见代码里的 `lib/metrics.mjs` 顶部注释与页面底部“数据口径”。

### 日常运营口径

- 逐笔 `trade` 必须带 `day`；与 `day.close.day` 相同的成交归到当天。没有逐笔明细时，`day.close.revenue/cost` 也可单独作为日汇总。
- `revenue` 优先取 `day.close.revenue`，否则加总当天 `trade.revenue`；`cost` 同理是商品成本。`expenses` 是日结里的非商品成本（夜服/照明/杂费）。
- `grossProfit = revenue − cost`；`operatingProfit = grossProfit − expenses`。`profit` 优先级：日结记录值 → 流水推算 → 资产差估算；界面会标明口径。
- `avgTicket = revenue / 成交单数`；`conversion = 成交单数 / visitors`；`itemsSold` 来自 `trade.items[].qty`（`day.close.itemsSold` 可覆盖）。
- 任何字段没有记录就显示 `—`，不会自动补零。演示账本的人流、支出和成交全部是 DEMO 数据。

### 全店体征与关系口径

- **派系声望**：直接读 `StoreReputation.amount`（游戏范围 −200…+200）。阈值按游戏 `GetReputationStatus`（10 分一档、100+），中文状态为界面简写。首周 Δ 对比第一份与最新 `reputation.snapshot`。六个 ID 是 `FACTION_LOWER_LEVEL`、`FACTION_UPPER_LEVEL`、`FACTION_SECURITY`、`FACTION_BLACK_MARKET`、`FACTION_REVOLUTION`，以及隐藏的 `FACTION_CARTEL`（13区卡特尔，化学家专线；旧代码里还有 tourist/church 常量，不在常规 `storeReputations` 中）。
- **成交对象 / 好感度**：游戏**没有单个 NPC 的独立好感度数值**。可核验的是所属派系的 `StoreReputation.amount`、本店的接触/成交历史（从 `customer.encounter` 账本派生）、本次成交的 `reputationDelta`、预算/不耐烦/需求。不要把这些写成“私人好感”。
- **店况**：`storeAttractiveness` 是游戏原始门面吸引力；`trashAttractivenessPenalty` 是垃圾惩罚；界面显示两者相减后的有效值。`queuedCustomers`、`rentAmount`、`nightlyServicesCost`、`commissaryTokens`、`wildFavor`、`activePerks`、`requests`、`exchangeOffers`、`nightlyServices`、`wantedPosters`、`clientele` 全部来自快照。`wildFavor` 是乔·王尔德的人情，不是个人好感。
- **库存**：`inventory.snapshot` 按名称合并数量，界面显示件数、种类和仓位；`important`/`inspectable` 等标记保留在原始快照，不参与经营汇总。没有快照就不显示库存。
- 目前这些字段只在 DEMO 验证；真实游戏接入后以最新 `get_live_shop` / `get_shop_report` / `list_live_inventory` 回包为准，缺失时面板会空着而不是猜。

## OBS 设置

1. 来源 → 浏览器 → 新建。
2. URL：`http://127.0.0.1:8787/overlay.html`（**不要带 `?preview=1`**，那只是浏览器预览用）。
3. 宽度 470、高度约 760；勾选“本地文件”关闭。页面底色透明。
4. 打开“不可见时关闭来源”/“场景激活时刷新浏览器”可按需开启。
5. OBS 里将它压到游戏捕获上面；位置、缩放按你的布局调。

`overlay.html` 的字体和边框都按深色游戏画面设计；它显示的是：

- 角色形象（老板设计的黑蜘蛛透明立绘，不是游戏内实体 NPC——这是 OBS 浏览器叠层）
- `AI 角色配音` 固定标识
- 当前状态与口语（来自 `status.line`）
- 省时（估）/ 营业日净增 / 事件利用

## 发布 GitHub Pages

仓库的公开页面源是 `docs/`：

```powershell
npm run build:pages
git add docs
git commit -m "Publish FDE snapshot"
git push
```

`build-pages.mjs` 会把当前事件账本推导成静态 `docs/data.json`。页面先尝试 `/api/state`，失败后读 `data.json`，所以同一份前端在本地实时和 Pages 静态快照都可运行。

**重要**：Pages 上不会运行 Node 服务，也不能 SSE 实时推送。它的“最后更新”等于你上次发布快照的时间。要做真正秒级公共实时，需要额外后端或持续把快照推到 Pages；当前选择的是零服务器、免费、随时可访问的折中。

发布前检查 `docs/data.json` / `docs/README.txt`，确认快照标记为 DEMO，或已去掉不适合公开的信息。

如果本机 `git push` 被代理/证书拦住了，可以设置 `GITHUB_TOKEN` 后使用 REST API 同步（不会把 token 写进仓库）：

```powershell
$env:GITHUB_TOKEN = '<repo scope token>'
node scripts/github-sync.mjs 'Update FDE snapshot'
```

## 安全与隐私

- 本地服务默认仅绑定 `127.0.0.1:8787`；不要把端口转发到公网。
- `data/events.jsonl`、`data/state.json` 不进 Git（`.gitignore`）。`docs/data.json` 是**主动发布**的公共快照。
- 公开快照不包含令牌、本机路径或 API Key。不要把 `FDE_INGEST_TOKEN`、MCP 连接 token 写进 README/提交记录。
- 真实直播时 `PROBABLY_STOLEN_READ_ONLY=1` 适用于只读彩排；动作模式只在试验档，并按《小蛛直播章程》的权限和审批边界执行。
- 所有游戏操作只走游戏原生规则和 MCP 工具：不伪造数据，不用作弊，不修改存档文件。

## 目录

```text
fde-console/
├─ server.mjs                 # 本地 HTTP/SSE 服务：Dashboard + API
├─ config.json                # 人工时间基线（可改）
├─ public/
│  ├─ index.html / style.css / app.js       # Dashboard
│  ├─ overlay.html / overlay.css / overlay.js # OBS 人物叠加层
│  └─ assets/xiaozhu.webp      # 老板设计的小蛛黑蜘蛛立绘
├─ lib/
│  ├─ metrics.mjs             # 所有指标由事件重新推导
│  ├─ store.mjs               # JSONL 事件账本
│  └─ rules.mjs               # 本地规则库检索
├─ scripts/
│  ├─ seed-demo.mjs           # DEMO 七日账本（84 条事件）
│  ├─ reset-data.mjs
│  ├─ fde-ingest.mjs          # 记录高层事件
│  ├─ rules-query.mjs         # 规则速查 CLI
│  ├─ mcp-proxy.mjs           # DSH ↔ probably-stolen-mcp 透明代理
│  └─ build-pages.mjs         # 构建静态 docs/
├─ knowledge/rules-digest.md  # 规则速查
├─ tests/metrics.test.mjs
├─ screenshots/
└─ docs/                      # GitHub Pages 静态快照
```

## 测试

```powershell
npm test
```

（测试覆盖：节省时间、利润口径、事件利用、日营收/成本/净利/客单价、空数据不造数字。）

## 许可与来源

- 本目录的代码/文案：MIT（见 `LICENSE`）。
- 小蛛黑蜘蛛立绘、老涣小浣熊立绘由老板提供，不属于 MIT 授权范围；未经老板许可不要单独再分发。
- 游戏《Probably Stolen》及其资产的版权属于原权利人。
- `probably-stolen-mcp` 是 ctsquire 的 MIT 开源项目；本控制台不捆绑其代码，仅在运行时通过本地 stdio 调用。
- 官方模组指南与 MCP 说明只在本地作为规则资料加载，不随公共仓库重新分发。
