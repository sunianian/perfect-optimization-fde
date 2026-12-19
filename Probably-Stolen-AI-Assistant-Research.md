# 《Probably Stolen》Steam 创意工坊与经营 AI 助手调研

调研快照：2026-12-19 13:30（北京时间）  
数据范围：Steam 工坊 App `4348910`、官方模组文档仓库、主要 AI 模组的 Steam/GitHub/npm 说明，以及本机游戏日志。  
本机状态：游戏 `1.0.1.5`、Steam build `27316719`；`Mods` 为空，游戏日志显示 0 个已启用模组、0 个已安装工坊物品，也还没有 `4348910` 的工坊缓存或 `ModData`。

> 本次没有安装模组，也没有改动游戏或存档。下面的“已验证”均指原作者或项目文档所述，不代表我已经在这台电脑上实机验收。

## 先看结论

1. **工坊规模很大。** 浏览页显示 6,085 个物品；我翻完全部 203 页拿到 6,084 个唯一 ID，差 1 个，推测是翻页期间榜单变化造成的重叠/漏项。完整清单已导出为 [workshop-mods-6084.csv](workshop-mods-6084.csv)。
2. **已经有人把“查看游戏—执行操作”的桥做出来了，不需要从零写游戏 Mod。** 目前最值得直接复用的是 [`Probably Stolen MCP Bridge`（创意工坊 3848134342）](https://steamcommunity.com/sharedfiles/filedetails/?id=3848134342)。对应开源项目是 [ctsquire/probably-stolen-mcp](https://github.com/ctsquire/probably-stolen-mcp)。它明确适配当前 `1.0.1.5`，有 48 个游戏内工具、只读模式和较完整的安全检查。
3. **你正在用 DSH，`当铺搭子`很对路，但要先验证兼容性。** [`当铺搭子`（3838517317）](https://steamcommunity.com/sharedfiles/filedetails/?id=3838517317)直接提供 DSH 插件，可把游戏接入已有的 DSH 会话，不需要另开模型 API。最后更新是 11 月 19 日，仓库中的清单只标到游戏 `1.0.0`，没有看到对 `1.0.1.5` 的确认，所以不要拿主存档直接试。
4. **省算力的关键，是让规则模组处理重复劳动，让 AI 处理例外和取舍。** 排序、换电池、按预算上货、自动酿酒/养鼠、记账和大量鉴定工作，都有成熟的确定性模组或游戏内自动化，不需要每一步都问模型。
5. **“合心意”的部分其实最适合自研，而且不用写 C#。** 把现有 MCP 当手和眼，在 DSH 侧写一层自己的经营章程、审批门槛、偏好评分和每日复盘即可。等某个习惯稳定下来，再把它做成宏或固定规则。

---

## 1. 创意工坊里到底都有些什么

抓取时的 6,084 条里，当前订阅数之和是 15,423,137，中位数是 77。订阅量高度集中在通用便利功能上。前十名如下：

| 排名 | 模组 | 当前订阅 | 作用 |
|---:|---|---:|---|
| 1 | [Smart Inventory Arrange](https://steamcommunity.com/sharedfiles/filedetails/?id=3829206666) | 710,158 | 同类物品成块排列，减少散乱空格 |
| 2 | [Client Demand Highlight](https://steamcommunity.com/sharedfiles/filedetails/?id=3828938065) | 645,561 | 高亮当前顾客想要的商品，并区分普通、赃物、违禁品 |
| 3 | [Reputation Pop](https://steamcommunity.com/sharedfiles/filedetails/?id=3829053332) | 535,689 | 显示每次交易实际获得的声望变化 |
| 4 | [Appraisal Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3828921912) | 516,861 | 显示真伪、正确估价、改造体与通缉犯提示 |
| 5 | [Shutter Events](https://steamcommunity.com/sharedfiles/filedetails/?id=3829019153) | 498,342 | 在卷帘门展示当天事件及价格效果 |
| 6 | [Item Details / 物品详情](https://steamcommunity.com/sharedfiles/filedetails/?id=3828868413) | 361,733 | 在提示框中显示真伪、价值、机器状态和隐藏属性 |
| 7 | [Better Liquid Scanner](https://steamcommunity.com/sharedfiles/filedetails/?id=3831472187) | 310,339 | 更清楚地列出液体成分 |
| 8 | [Appraisal Slip to Trash](https://steamcommunity.com/sharedfiles/filedetails/?id=3829353625) | 293,284 | 鉴定完成后自动丢弃鉴定单 |
| 9 | [Visible Item Durability](https://steamcommunity.com/sharedfiles/filedetails/?id=3831464547) | 270,155 | 直接显示耐久、剩余量和电量 |
| 10 | [Proper Signboards](https://steamcommunity.com/sharedfiles/filedetails/?id=3830874694) | 256,745 | 修正广告牌、灯牌的摆放与外观 |

这说明工坊的主体不是“AI 助手”，而是以下几类：

- **信息显示与 QoL**：高亮、排序、提示框、账本、额外信息、拖拽与容器操作优化。
- **确定性自动化**：自动换电池、自动上货、自动酿酒、自动养鼠/养鱼/水培、机器送料与产物入库。它们通常直接改游戏对象或运行游戏内流程，比让大模型逐步点按钮稳定得多。
- **经营分析与交易辅助**：如 [EnhancedTradeDisplay](https://steamcommunity.com/sharedfiles/filedetails/?id=3828924760)（36,556 订阅）、[BestDeal](https://steamcommunity.com/sharedfiles/filedetails/?id=3828971953)（1,103）、[Shop Decision Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3828882025)（1,140）、[Shopkeeping Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3835316039)（1,166）。
- **经营系统扩展**：[Station Economy](https://steamcommunity.com/sharedfiles/filedetails/?id=3838352344) 把供需、工资、公司、股票等做成完整模拟；[Probably Ledger](https://steamcommunity.com/sharedfiles/filedetails/?id=3837375087) 则专注收入、成本、商品和玩法投入产出，并支持 CSV 导出。
- **大量内容扩展与外观**：新物品、新顾客、新剧情、新机器、职业扩展、立绘、音乐、翻译和整店美化。仅从标题/简介关键词能看出立绘/美化、音乐、翻译都有不小的数量，但质量与兼容性差异很大。
- **修改器/作弊菜单**：现金、声望、物品生成、属性编辑等。若目的是做自动化助手，一般没必要把这些打开，反而会污染测试结果并扩大改动面。

一个容易踩的坑：**标题带 “AI” 的模组很多，但并不是“外部 AI 助手”**。例如 `Probably Regulars - AI Emporium` 只是把 Claude、Grok、Qwen 拟人成顾客；`真正的 AI 自学习模块`是游戏里的机器模块；还有大量模组只是在说明里写“本模组由 AI 制作”。这些不应混进 AI 操作层的候选里。

---

## 2. 真正能连接 AI 的模组

### 2.1 我的首选：Probably Stolen MCP Bridge（ctsquire）

- 工坊：[Probably Stolen MCP Bridge — 3848134342](https://steamcommunity.com/sharedfiles/filedetails/?id=3848134342)
- 项目：[ctsquire/probably-stolen-mcp](https://github.com/ctsquire/probably-stolen-mcp)，npm 包 `probably-stolen-mcp@0.16.1`，MIT 许可。
- 快照数据：18 个当前订阅、27 个累计订阅、2 票；最后更新 2026-12-12。它很新、很小众，这点必须说清楚。

**为什么仍把它排第一：**

1. **它明确跟上了当前版本。** README/CHANGELOG 记录了 1.0.1.5 的实机检查，包中桥接版本为 31；而当前游戏日志正好显示 `1.0.1.5`。
2. **覆盖范围大。** 当前版本有 48 个游戏内工具：6 个只读、22 个普通动作、20 个带破坏性标记的动作；另外还有 wiki 和成就查询。覆盖顾客与对话、买卖议价、鉴定、库存、夜间探索、王尔德网络、租金、产权、存档与机器等。
3. **为省 token 和安全做了设计。** 每次回包会附上 `actionHints`，说明当前可用的下一步；回包带会话/物品/报价令牌并要求动作后刷新，避免 AI 乱点；操作价格需要比对预期金额；`get_live_shop` 会报告 `gameVersion` 与 `dialoguePricesVerified`。
4. **有真正的只读模式。** 设置 `PROBABLY_STOLEN_READ_ONLY=1` 后，服务端只提供 6 个只读游戏工具和 wiki/成就等查询工具，不提供交易、移动、睡觉等动作。适合先验证连接与数据质量。
5. **安全面相对克制。** 游戏内 DLL 的清单只声明 `files` 权限，用游戏自己的 `ModData` 目录做短时请求/回复交换；游戏模组本身不监听网络端口。npm 包带有 registry provenance attestation，但预编译 DLL 仍属第三方代码，未经过独立审计。

**短板与边界：**

- 18 个当前订阅说明使用样本极小，不能把“作者说已验证”等同于所有存档、所有模组组合都稳定。
- 它明确写的官方接入示例是 Claude Desktop、Claude Code 和 Codex；任何支持本地 stdio MCP 的客户端原则上都能接，**DSH 需要自己通过 MCP stdio 配置接入，尚未在这台机器实测**。
- 它是外部总控，不是游戏内小助手人设；要“合心意”的长期陪伴感，需要你在 DSH 侧补人设和记忆。
- 睡觉会正常保存，且 `end_day` 被标为破坏性动作。即使开启动作模式，也建议设置审批门槛。

### 2.2 最贴近你当前环境：当铺搭子

- 工坊：[当铺搭子｜本地 AI 陪玩 · Codex / DSH — 3838517317](https://steamcommunity.com/sharedfiles/filedetails/?id=3838517317)
- 项目：[Fat1aoGod/pawnshop-companion](https://github.com/Fat1aoGod/pawnshop-companion)
- 快照数据：183 个当前订阅、299 个累计订阅、8 票；最后更新 2026-11-19。

**它已经做对了什么：**

- 提供正式的 DSH 插件：把游戏消息接到你选定的现有会话，不需要另买 API，也不要求新建一个失忆的 AI。
- 有游戏内立绘/气泡、聊天面板、每日纪事；只展示你们在当前存档里已经见过的东西，避免突然剧透。
- 通过“权限”页让玩家决定能做什么；能看到日历、行情、特性、声望、仓库、套娃箱子、机器状态，也能整理仓库、换电池、使用物品菜单和机器控件。
- 同一项目为 Codex 提供 26 个工具。

**为什么暂不建议直接把它当主控制层：**

- 最后更新是 11 月 19 日，仓库当前的 `game-adapter/manifest.xml` 是 `0.7.0` 且只声明覆盖 `1.0.0`；说明文字虽然更新到 0.8，但没有看到 `1.0.1.5` 的验证记录。游戏 `1.0.1` 和 12 月 10 日的扫描器改动都可能影响它。
- 它声明的是 `network` 权限，只连本机 `127.0.0.1`；这本身没大问题，但仍需要重新验证对当前版本的实际兼容。
- 它更像“陪玩 + 有限操作”的体验型助手，工具覆盖没有 ctsquire 的 48 个那么广。

**建议：** 如果你的第一诉求是“在 DSH 里有个熟悉的搭子一起看店”，值得先在存档副本上验证它；如果优先要可靠地接管完整经营流程，先用 ctsquire 的桥。两者一开始不要同时接管同一局。

### 2.3 其他 AI/MCP 方案横向对比

| 方案 | 当前订阅 / 最后更新 | 接入与能力 | 对当前 `1.0.1.5` 的证据 | 建议 |
|---|---:|---|---|---|
| [Probably Stolen MCP Bridge（3848134342）](https://steamcommunity.com/sharedfiles/filedetails/?id=3848134342) | 18 / 12-12 | stdio MCP；48 个游戏工具；只读模式；Node ≥22.18 | **明确验证 1.0.1.5** | **主推：直接拿来做控制层** |
| [当铺搭子](https://steamcommunity.com/sharedfiles/filedetails/?id=3838517317) | 183 / 11-19 | DSH 原生插件 + 现有会话；26 个 Codex 工具；陪玩与有限操作 | 仓库清单只标 1.0.0；待验证 | 想做 DSH 原生体验就先在副本试；否则借鉴其插件方式 |
| [深空当铺：小肥鱼当家](https://steamcommunity.com/sharedfiles/filedetails/?id=3833622336) | 109 / 11-11 | 游戏内置本机 MCP/HTTP；也可填 OpenAI 兼容 API 让 AI 自玩；需本机 token | 未标明；说明承认仅能读文字，视觉鉴定等还不行 | 可作备选；作者自己提醒不要拿长期存档冒险 |
| [Probably Not Human](https://steamcommunity.com/sharedfiles/filedetails/?id=3842466338) | 7 / 11-19 | Python 客户端 + MCP；74 个动作；全状态 JSON；等待条件；截图与虚拟键鼠；MIT | 作者只写在 1.0.0 测试 | 技术设计值得借鉴；“等待条件”很省 token，但当前版本待验证 |
| [Probably Stolen MCP / AI 游玩](https://steamcommunity.com/sharedfiles/filedetails/?id=3837662737) | 29 / 11-11 | stdio 桥接；本机 HTTP MCP；状态/交易/生产/电话；配套经营 Skill | 写明测试于 Build 26525552 / 100-Rev13（0.46D） | **重点借鉴它的 Skill 写法**，不宜直接当当前版主力 |
| [星际掌柜｜深空当铺 MCP](https://steamcommunity.com/sharedfiles/filedetails/?id=3840057532) | 8 / 11-15 | 游戏内直接监听 `127.0.0.1:20873/mcp`，无需 Python 或外部脚本；需 `network` 权限 | 仍是公测，未见 1.0.1.5 说明 | 如果只想少装运行环境，可关注；当前不是首选 |
| [深空当铺 MCP Bridge（yidengdengdashi）](https://steamcommunity.com/sharedfiles/filedetails/?id=3833038046) | 44 / 11-05 | 32 个工具；外部 Python MCP；明确列出不支持精密鉴定、大量机器只能部分适配 | 针对 100-REV6 / 0.46D | 版本偏旧，不建议作主力 |
| [PSAI — Probably Stolen Agent Interface](https://steamcommunity.com/sharedfiles/filedetails/?id=3838235633) | 14 / 11-12 | 原生 JSON 数据接口 + CLI/MCP，工具需 Node 24；需另接 Agent | 验证到 0.46D / 100-Rev13 | 可观察；当前版本未确认 |
| [深空当铺：智能交易核心](https://steamcommunity.com/sharedfiles/filedetails/?id=3841236898) | 6 / 11-19 | 填 OpenAI 兼容接口，AI 在营业时间自动经营；支持 DeepSeek/Kimi/GLM/OpenRouter/本地接口 | 说明只有一段，没有兼容、权限或停止机制细节 | **信息不足，不建议当基础**；先在副本验证 |

还有几类相关但定位不同的模组：

- [Pawnshop Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3836556528)（877 订阅，12-18 更新）：大型“助手生活/管理”模组，可以招募助手、修房、管理仓储、做经营工作流；AI 默认关闭，开启后可聊天、修改人设或起草工作流。它更像一个新玩法系统，适合想要“游戏内助手团队”的路线，不是轻量控制层。
- [Deep Space AI: Probably DeepSeek（小鲸）](https://steamcommunity.com/sharedfiles/filedetails/?id=3830081737)（859 订阅，11-04 更新）：游戏内女仆助手，可跑腿、整理、操作机器；亮点是**快捷回复 + 宏**，但版本较旧。它和 `ProbablyAI` 使用说明可以对照借鉴。
- [AI 对话 AI Talk](https://steamcommunity.com/sharedfiles/filedetails/?id=3829433867)（78 订阅，10-31）：让大模型扮演顾客，对话会影响价格、预算、去留和声望。它适合角色扮演，不是经营控制层；每句话都会调用一次 API。
- [Deep Space 陪玩 / Shinsekai 实时对话](https://steamcommunity.com/sharedfiles/filedetails/?id=3839603809)：只把状态写出来让角色卡吐槽，不做买卖或整理；还要额外装 Shinsekai 插件，不是控制层。
- [人工智能助手 AI Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3853229845)（4 订阅，12-09）：名字虽叫 AI，实际是**规则式可视化工作流编辑器**。不调用大模型，适合观察“确定性自动化”怎么做；但它很新、依赖固定点击坐标、不能表达 AND 条件，不适合直接托付全店。
- **开发用 MCP 桥**（[MCP Bridge — In-Game AI Agent Dev Bridge](https://steamcommunity.com/sharedfiles/filedetails/?id=3834799226) 与 [MCP 测试桥](https://steamcommunity.com/sharedfiles/filedetails/?id=3839603565)）：提供反射、刷物品、修改对象、热重载等 Mod 开发功能。写 Mod 时很有用，正常经营别开，权限面大得多。

### 2.4 现在最值得借鉴的设计

| 借鉴点 | 出处 | 为什么对你重要 |
|---|---|---|
| **AI 起草宏，玩家审核后本地执行** | 小鲸（ProbablyAI）说明 | 重复流程一旦跑通，就不需要每一步都消耗模型；适合水处理、酿酒、养鼠、枪械订单一类固定流程 |
| **快捷回复承载一段带停止条件的流程** | 小鲸说明 | 把“净化两批水，耗材不够或未知就停”写成可复用指令，减少每次重新解释 |
| **AI 只起草/修改工作流，用户保存前审核** | Pawnshop Assistant | 让模型帮你配置确定性规则，同时保留控制权 |
| **等待条件而不是反复轮询** | Probably Not Human | “等顾客就绪/对话结束/到第 12 天”能明显减少重复调用 |
| **分层经营 Skill + 明确的停止条件** | [cloud-1104/probably-stolen-player](https://github.com/cloud-1104/probably-stolen-player) | 把流派、周转、检查和安全规则放在按需读取的文档里，避免把整本攻略塞进每次上下文 |
| **只读模式、动作提示、报价确认、操作后强制刷新** | ctsquire 的 MCP Bridge | 既省 token，也降低 AI 在旧 ID、旧报价上误操作的概率 |
| **把资源写进偏好规则** | 你的需求 | “先留房租”“不卖生产原料”“稀有品只展示不卖”等，应该由你的章程表达，而不是指望模型临场猜 |

注意：cloud-1104 的 Skill 配的是它自己的 MCP 工具名，不能原样拿来驱动 ctsquire 的服务器；它的**结构**可以借鉴，具体调用要按 ctsquire 的工具重写。

---

## 3. 把重复工作交给确定性模组，省下模型算力

下面这些不是“AI 控制层”，但很适合成为 AI 的手下。它们用固定的游戏规则完成重复操作，AI 只在异常、优先级冲突和更高层目标上思考。

### 3.1 优先关注的模组

| 任务 | 可考虑模组 | 依据与注意事项 |
|---|---|---|
| 顾客配货、上货、库存保护 | [Shop Assist](https://steamcommunity.com/sharedfiles/filedetails/?id=3829106910)（32,718 订阅，12-13） | 自动上货、按需求/预算高亮、库存搜索与保护、自动配装、每日发票、声望账本、任务提醒。功能很多，选它时先关掉与之重复的模组 |
| 一键上货 | [顾客上货助手](https://steamcommunity.com/sharedfiles/filedetails/?id=3829653222)（11,626，12-11，说明写已适配 1.0.1.5）或 [DS 上货助手](https://steamcommunity.com/sharedfiles/filedetails/?id=3840945720)（3,844，12-14） | 两者功能重复，只选一个；和 Shop Assist/DangpuPlus 的重复功能也要关掉一边 |
| 全能 QoL / 总览 | [DangpuPlus](https://steamcommunity.com/sharedfiles/filedetails/?id=3828893950)（18,861，12-17） | 50+ 功能，从推荐商品、分类、堆叠、机器总览到自动化；方便但重叠多，建议单独开一个基线，再逐项验证 |
| 整理库存 | [Smart Inventory Arrange](https://steamcommunity.com/sharedfiles/filedetails/?id=3829206666)、[AutoStorage](https://steamcommunity.com/sharedfiles/filedetails/?id=3829304074)（24,855） | 排序是玩家最流行的需求；这些不花模型 token |
| 电力 | [AutoBatterySwap](https://steamcommunity.com/sharedfiles/filedetails/?id=3828963396)（66,221）、[Battery Manager](https://steamcommunity.com/sharedfiles/filedetails/?id=3829942816)（69,014） | 过夜前自动换满电电池；能显著减少每天重复检查 |
| 鉴定与真伪 | [Appraisal Assistant](https://steamcommunity.com/sharedfiles/filedetails/?id=3828921912)（516,861）、[Auto Appraisal](https://steamcommunity.com/sharedfiles/filedetails/?id=3828896513)（9,362） | 会直接揭示鉴定答案，降低手玩挑战；可逐项开关，按自己想要的体验决定 |
| 生产自动化 | [Auto Brew](https://steamcommunity.com/sharedfiles/filedetails/?id=3828930386)（4,502）；或按流派选全自动酿酒/化学/养鼠/养鱼/水培模组 | 完整自动机一般要 [Automation Core](https://steamcommunity.com/sharedfiles/filedetails/?id=3850451723) 作前置；常会改平衡、占空间、引入前置依赖，别一次装全家桶 |
| 详细经营复盘 | [Probably Ledger](https://steamcommunity.com/sharedfiles/filedetails/?id=3837375087)（135，12-15，明确写 1.0.1.5） | 每日收支、单品利润、玩法 ROI、回收拆解回本、6 种 CSV 导出；适合给 AI 或你做每周复盘 |
| 完整经济模拟 | [Station Economy](https://steamcommunity.com/sharedfiles/filedetails/?id=3838352344)（1,411，12-18） | 会把游戏经济变得复杂很多，适合想玩“大市场”的人；和其他改物品/顾客/酿酒的模组可能冲突 |

### 3.2 建议怎么搭配

不要一口气订阅所有高赞模组。先按下面顺序验证：

1. **纯原版 + ctsquire 桥**：只读模式读状态，确认 `bridgeVersion`、`gameVersion`、`atMainMenu` 和 `dialoguePricesVerified` 正确。
2. **加一个轻量确定性模组**：例如只加 `AutoBatterySwap`，看它是否与桥、游戏版本兼容，以及工具返回的物品/容器 ID 是否仍能正确操作。
3. **再选一个总控型 QoL**：`Shop Assist` 或 `DangpuPlus` 二选一。它们能覆盖上货、整理、库存保护和机器总装。**不要先同时装 Shop Assist、DangpuPlus、顾客上货助手和 DS 上货助手**，否则重复逻辑很容易抢同一批物品。
4. **最后按你的主玩法添加生产自动化**：主玩酿酒就选一套酿酒自动化；主玩水商/化学/养鼠就选对应的一套。优先选近一周有更新、说明明确写支持 1.0.1.5 的。

自动化和 MCP 桥都会改动物品容器与可执行动作。每加一个行为型模组，都重新做一次“只读清点 → 一轮小操作 → 回读验证”，比一次装满更省时间。

---

## 4. 想做出合心意的助手：自研一小层就够了

### 建议架构

```text
┌────────────────────────────────────────────┐
│ DSH 会话：你 + 助手                       │
│ 你的经营章程、目标、预算、偏好、审批、记忆 │
└───────────────────┬────────────────────────┘
                    │ 本地 stdio MCP（DSH 的 MCP 客户端）
┌───────────────────▼────────────────────────┐
│ probably-stolen-mcp（MCP 服务）            │
│ 只读查询 / 动作提示 / 报价校验 / 执行工具   │
└───────────────────┬────────────────────────┘
                    │ 本机 ModData 里的短时请求/回复文件
┌───────────────────▼────────────────────────┐
│ Probably Stolen 1.0.1.5                   │
│ ＋少量确定性模组：换电、上货、排序、账本等  │
└────────────────────────────────────────────┘
```

这层架构的好处是：**游戏对话和操作是全量可控的工具调用，不是让模型截屏乱点**。桥会用结构化数据返回当前状态，动作完成后再刷新；你只需要在 DSH 这一层添加自己的规则。

### 本机可以直接做的 4 件事

1. **经营章程（最重要）**  
   写一份简短的约定，放进 DSH 的系统提示/项目规则中：
   - 目标：先攒够未来 7 天租金和 200 周转金，再考虑买店；
   - 硬规则：现金低于安全线时不买设备；不卖指定生产原料；每类商品最低毛利；不碰某类风险商品；
   - 审批：睡觉/过夜、付房租、买店、超过 500 的采购、剧情选择、结束本轮，必须问我；
   - 语言与风格：中文、给结论和理由、不要反复念工具回包；
   - 停止条件：达到某金额/天数，或遇到不认识的界面就停。
2. **自主等级**  
   建议用 `L0 只看` → `L1 只提议` → `L2 允许低风险操作` → `L3 授权整日经营` 四档。先让 AI 连续几天只解释“如果它可以动，它会做什么”，检查符合你的偏好再升级。
3. **按日循环，减少无意义调用**
   - 早上：`get_live_shop` + `get_shop_report`，整理当天计划；不重复截图。
   - 顾客到来：先拿 `get_live_shop` 的结构化状态；只有在缺少视觉信息时才用 `capture_screen`；能用 `list_live_inventory` 的查询过滤就不要拉全量库存。
   - 打烊：让规则模组处理上货、换电、生产；AI 看 `Probably Ledger`/`get_shop_report` 的异常，做次日取舍。
   - 睡前：先给摘要，等你批准 `end_day`。
4. **每天写一条很短的复盘**  
   只记录实际发生了什么：哪类货卖得最好、哪次议价被拒、哪台机器又缺电、AI 哪一步判断错了。第二天把摘要带回来，而不是把整段对话永久塞入上下文。这就是你的“合心意”记忆：偏好会随经营沉淀，算力却不爆炸。

### 值得自研的部分

- 你的经营目标/偏好/审批规则（纯文字或小型 DSH 插件即可）。
- 每日摘要、决策结果记录和简单的 KPI（营收、周转、库存周转、机器闲置率）。可读取 Probably Ledger 导出的 CSV。
- “把重复决策提炼成规则/宏”的流程：先看 AI 重复做什么，再把稳定步骤做成固定动作；参考小鲸的“AI 起草宏、玩家审核、本地执行”。
- 如果未来要长期无人值守，再考虑定时启动、异常停机、手动接管和审批 UI；不要一开始就做全自动。

### 不建议自研的部分

- 游戏内读写桥、存档解析、Steam 创意工坊分发、C# 注入、通用物品/对话操作。现在已经有现成项目，重复做只会增加维护量。
- 从零重做鉴定、排序、电池、上货和生产自动化。先用规则模组，或直接复用它们。
- 一开始就调用视觉模型。结构化 JSON 能完成的事，用截图会让成本更高、稳定性更差。

---

## 5. 兼容性与安全边界

### 游戏侧

- 这游戏有原生 C# Mod API，`manifest.xml`、`IMod`、`ModHook`、`ModHelper` 等。官方建议优先挂游戏钩子，少用 Harmony 补丁；另外提供 `ModHelper.Expose/Lookup` 和消息通道做模组间松耦合。详见[官方中文指南](https://github.com/dragonpan2/probably-stolen-modding/blob/main/ModdingGuide.zh-CN.md)。
- **2026-12-10 的游戏安全更新很重要**：`threads`、`native`、`dynamic-code`、`reflection-external` 已一律拒绝；`files` 与 `network` 仍需玩家授权，创意工坊模组不再要求开发者白名单验证。这是 11 月更新的一批旧助手必须打问号的原因。参见[官方 API 变更](https://github.com/dragonpan2/probably-stolen-modding/blob/main/APIChanges.zh-CN.md)。
- 模组清单会声明能力，游戏会扫描 DLL，启用后要重启。`files` 可以读写文件，`steam`/`steam-auth`/`window`/`network` 各有不同风险；启用前看清弹窗。
- 工坊里的 `files`/`network` 模组仍是第三方代码，没经过游戏开发者的验证队列。请从可信来源安装，先备份存档，别一次启用很多重型模组。

### AI 侧

- **当前这台的推荐起点是只读**：`PROBABLY_STOLEN_READ_ONLY=1`，先观察 AI 是否看得懂你的局面，再允许交易。
- **睡觉会存档**：动作模式下不要让 AI 自动连续过夜；`end_day`、`buy_property`、`pay_rent`、`start_new_game`、`load_save_slot`、`quit_game` 等都应明确询问你。
- **游戏状态会进入模型上下文**：本地桥不等于本地模型。你选择哪个模型/DSH 会话，游戏文本和对话就可能发往该模型。不要把 API Key 写进游戏模组目录，也不要上传 `connection.json`、token 或 ModData 到公共渠道。
- **开发桥不是经营桥**：带反射、刷物品、改对象、热重载的开发工具不适合日常开着。
- **许可证**：ctsquire 的 `probably-stolen-mcp` 是 MIT；`Probably Not Human` 是 MIT。其他一些仓库没有明确许可证，官方 `probably-stolen-modding` 也没有在仓库根目录声明许可证。可以读、可以按接口对接；要复制大段源码或再发布，先确认许可。

---

## 6. 我建议的下一步

1. 把当前存档复制一份作为试验档，保留原档。
2. 订阅 [Probably Stolen MCP Bridge — 3848134342](https://steamcommunity.com/sharedfiles/filedetails/?id=3848134342)，在游戏 Mods 中启用并允许 `files`，重启游戏后留在主菜单。
3. 在 DSH 里用本地 stdio MCP 接 `probably-stolen-mcp`，先设 `PROBABLY_STOLEN_READ_ONLY=1`。验证它能否看到主菜单、当前版本与对话价格验证状态。
4. 只读跑一两天，然后读一次你的经营数据，写出个性化的“经营章程”。之后再切换到动作模式，且只开放低风险动作。
5. 需要省日常操作时，只加 `AutoBatterySwap`，再在 `Shop Assist` 和 `DangpuPlus` 中二选一试点；每次只动一个模组。
6. 如果你更看重 DSH 原生陪伴感，可以单独在试验档测试 `当铺搭子`。它和 ctsquire 的桥别同时在同一局里接管。

如果你愿意，我下一步可以在这个环境里帮你做**只读接入验证**，或者先写一份你的个性化经营章程。没有你明确许可，我不会往游戏 `Mods` 里安装东西，也不会碰你的存档。

---

## 数据与来源

- Steam 工坊（App `4348910`）：[创意工坊首页](https://steamcommunity.com/app/4348910/workshop/)；快照按订阅量排序的浏览源为 `workshop/browse/?appid=4348910&browsesort=toprated&section=readytouseitems`。
- 完整条目：[workshop-mods-6084.csv](workshop-mods-6084.csv)（UTF-8 BOM，可用 Excel 打开；按当前订阅量降序；包含 ID、标题、订阅、票数、更新日期、标签、Steam 链接和简短描述）。
- 官方仓库：[README.zh-CN.md](https://github.com/dragonpan2/probably-stolen-modding/blob/main/README.zh-CN.md)、[ModdingGuide.zh-CN.md](https://github.com/dragonpan2/probably-stolen-modding/blob/main/ModdingGuide.zh-CN.md)、[APIChanges.zh-CN.md](https://github.com/dragonpan2/probably-stolen-modding/blob/main/APIChanges.zh-CN.md)。
- ctsquire：[GitHub](https://github.com/ctsquire/probably-stolen-mcp)、[npm 0.16.1](https://www.npmjs.com/package/probably-stolen-mcp)、[工具清单](https://github.com/ctsquire/probably-stolen-mcp/blob/main/docs/tools.md)。
- 当铺搭子：[GitHub](https://github.com/Fat1aoGod/pawnshop-companion)、[DSH 接入说明](https://github.com/Fat1aoGod/pawnshop-companion/blob/main/docs/DSH.md)。
- 其他项目：[ProbablyAI](https://github.com/Mooooooon/ProbablyAI)、[Probably Not Human](https://github.com/TundraWork/ProbablyNotHuman)、[Probably Stolen Player / Skill](https://github.com/cloud-1104/probably-stolen-player)、[星际掌柜](https://github.com/Arom-corgi/probably-stolen-mcp)。
- 调研快照的原始数据与下载的文档保留在 `ai-assistant-research/data` 与 `ai-assistant-research/sources` 中；工坊数据为 2026-12-19 抓取，订阅量和榜单会继续变化。
