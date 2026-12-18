# RiverLab · 六人桌德州扑克训练

[打开训练桌](https://ldy-66.github.io/riverlab/)

一个中文、免安装的无限注德州扑克训练网页。使用虚拟筹码，无充值、提现或现金交易。可以游客开局，也可以在当前浏览器创建本机账号。每场六人各带 100 BB，盲注为 0.5 / 1 BB。每手结算后保留筹码，输光离桌。剩两人时庄家下小盲，翻前先行动、翻后后行动。你出局或赢下全部 600 BB 时本场结束。

## 训练

- 五个本地策略智能体分别采用松凶、紧凶、松被动、激进和均衡参数。它们根据自己的底牌、公共牌、对手行动及筹码做决定。教练是单独的分析模块。无需模型 API 或外部服务。
- 使用 Web Crypto 随机数和拒绝采样做 Fisher–Yates 洗牌。模拟胜率单独抽样，不消耗实战牌堆。牌局在浏览器内运行，不提供联网对战防作弊能力。
- 设置中可关闭实时建议，结束后查看每次决策的牌面、建议频率、下注尺度与扣分。F 弃牌，C 过牌或跟注，R 下注或加注。
- 桌面高亮最近的下注并逐人显示行动，默认停留 1.45 秒，可调为 0.8 秒或 2.3 秒。点「快进」跳到你下一次决策或结算。
- 复盘的「胜率怎么算」列出当时的独赢、平分和落败次数。独赢率是独赢次数除以模拟次数。两人平分算半次赢，三人平分算三分之一次赢，折算后再除以模拟次数得到预计底池份额。跟注保本门槛等于需补金额除以跟注后的可争取底池，假设之后没有追加下注。边池需分别估算。旧版未保存的模拟明细无法还原。

## 本机账号与续局

预设练习账号直接登录。注册新账号会导入当前游客牌局，登录已有账号则载入该账号的进度。游客记录刷新即失效。每个账号独立保存牌局、决策分数和未完赛进度。回到同一浏览器登录即可续局。「牌局复盘」按场次分组，旧版单独记录的手牌仍可查看。

账号名和旧版存档保存在本地存储，新牌局与进度保存在 IndexedDB，容量受浏览器限制。存档使用 PBKDF2-SHA-256（600,000 次、随机盐）派生的 AES-GCM 密钥加密。密码和记录不会上传，也不会跨设备同步。预设短密码只适合练习。请勿清除站点数据，遗失密码或删除存档后无法恢复。

## 对手记忆

默认开启针对性学习。点对手头像或「本场战绩 → 对手记忆」，查看五个席位各自的估计、原始机会次数和应对方向。复盘里的「对手如何针对你」展示计算时使用的倾向，最终动作仍按策略概率抽取。训练设置里可切换基础策略，从下次计算生效。两种模式都保存牌局，教练评分独立于这项设置。

对手每步根据本账号最近 300 手的公开位置、下注次序和金额，以及本手已发生的行动重新估计。已有记录也能使用。游客限当前页面，注册会导入游客牌局。登录后在同一浏览器恢复，切换账号相互隔离。模型不使用你的底牌、牌堆、收益或教练评分。你弃牌后，其余对手不再针对你。计算在本机完成。

| 对手 | 历史权重减半间隔 | 侧重点 |
| --- | ---: | --- |
| Blaze | 32 手 | 偷盲与开池防守 |
| Frost | 80 手 | 对加注范围的判断 |
| Mochi | 55 手 | 调整跟注与抓诈唬 |
| Rex | 18 手 | 近期弃牌与施压机会 |
| Echo | 120 手 | 长期行为，小幅调整 |

每项统计都按实际机会计数，至少 3 次后启用。近期样本指数加权，与当前席位直接对抗的反应权重为 1.5 倍，再与各席位的初始假设平滑合并。因此估计值可以不同于原始比例。初始假设和调整幅度是训练参数，不能当作标准打法。

翻前调整开池、偷盲、防守和再加注。翻后按下注频率修正对手范围，以各街弃牌率和面对河牌大注（底池的 75% 及以上）的弃牌率估计不同下注额被跟注的概率。单挑河牌在更新范围后求解，额外针对跟弃习惯的策略混合权重上限为 36%。下文的求解精度检查测量基础博弈，针对性学习会主动偏离基础策略。

## 用 Codex 复盘

在「牌局复盘」选择有本人决策的手牌，点击「用 Codex 复盘」预览。内容仅含训练参数、位置、本人底牌及截至最后一次决策的公共牌和行动。草稿不含账号、密码、对手暗牌、盈亏或教练评分。

通过[桌面端深层链接](https://learn.chatgpt.com/docs/app/commands)预填新对话。检查内容后自行发送，回复留在桌面端。链接过长或设备不支持时可直接复制。使用量按 [Codex 当前登录方式](https://learn.chatgpt.com/docs/pricing)计算。数学训练和本地评分独立运行。

## 五位对手如何决策

每次轮到某个席位时，浏览器将该席位自己的底牌和公开信息传给计算线程。五位对手使用同一个算法，各自有松紧与攻击偏好。等待时间和计算量分开，快进保留完整计算。牌局结束后在「本手复盘 → 对手计算记录」查看次数与实际耗时。毫秒数不含动画、线程启动和消息传输。

| 场景 | 每步计算 |
| --- | --- |
| 翻牌前 | 无人加注时模拟 2,000 次，面对加注时 3,600 次，结合位置、范围、价格、筹码深度决定入池与再加注 |
| 翻牌、多人转牌及多人河牌 | 按公开行动为各对手的底牌组合赋权，模拟 7,200 次。在相同样本上比较跟注或过牌与多个合法下注尺度的预期净收益 |
| 单挑转牌 | 按范围权重遍历 1,035 种底牌和各自 44 张河牌，共 45,540 种情况 |
| 单挑河牌 | 逐一计算 990 种合法对手底牌组合。有下注空间时用 CFR+ 迭代 480 轮，考虑阻断牌、分池、多种下注尺度、弃牌、跟注和先过牌再面对下注。面对全下时直接按范围胜率和跟注价格计算 |

对手的范围权重来自位置、历史下注大小、当时可见的牌面强度与听牌。翻前与非河牌模型有经验参数。翻牌和转牌的收益估算简化了后续下注，河牌求解没有展开全部再加注分支。枚举完整只表示覆盖了合法牌组，不表示对手范围已知或策略达到纳什均衡。

### 单挑河牌的数值检查

借鉴 [OpenSpiel 的最佳应对评估](https://github.com/google-deepmind/open_spiel/blob/master/open_spiel/python/algorithms/exploitability.py) 与 [postflop-solver 的精度检查](https://github.com/b-inary/postflop-solver/blob/main/examples/basic.rs)，独立实现了 `node audit/river-check.js`。计算双方各自单方面改用最佳策略时增加的收益，取平均并除以起始底池。数值越小，在指定范围和行动树内越难被利用。

| 固定测试局面 | 120 轮 | 480 轮 |
| --- | ---: | ---: |
| 后位 | 0.5248% | 0.0580% |
| 前位 | 0.5236% | 0.0766% |
| 面对 75% 底池下注 | 0.5852% | 0.1780% |
| 公共皇家同花顺 | 0.0017% | 0.0001% |

检查只覆盖特定单挑河牌模型，无法验证范围假设与真人的吻合度或六人桌全局均衡程度。

### 新旧版本内部对打

以下数据来自 6a9b486 与 5ae0901 的历史对比，早于河牌 480 轮调整。在 100 BB 六人桌上，每副牌让新版和旧版各占三席，固定整副牌和庄位后互换座位再打一次，双方使用相同的风格轮换规则。6 批各 700 副牌，共 8,400 手牌。新版 25,200 个参赛席位合计净赢 7,468.45 BB，约 +29.6 BB / 100 席位手。这个随机对打结果只适用于本次对旧版的比较，不能推断真人胜率或职业水平。

## 教练策略与评分边界

翻前用手工划分的起手牌层级、位置和加注压力估算频率。翻后将估算牌力映射到 16 档，使用 CFR+ 迭代 150 次求解一个单街单挑模型，选项包括过牌到摊牌、一个下注尺度及对手的跟弃。再结合人数、价格及启发式再加注规则估算动作频率。一般情况下教练每次决策模拟 1,800 次，参考对手翻前行动缩窄范围。没有进行全树六人桌均衡求解，也没有经过商业解算器校准。频率与评分仅作为练习参考，不代表精确 EV。

单挑河牌只剩跟注或弃牌时，按公开行动加权枚举 990 种合法组合。跟注 EV 为预计底池份额乘跟注后底池，减去需补筹码。弃牌 EV 为零。选择收益较低的动作时，扣分按收益差占当前底池的比例乘 75 并四舍五入，上限 75 分。已有历史分数保持不变。

其他场景的动作扣分为 75 × (1 − √(所选频率 / 最高频率))，四舍五入。主动下注另按新增投入与建议新增投入之比的 log₂ 绝对值乘 18 取整，最多再扣 25 分。单次决策从 100 分中扣除这两项，手牌分和训练平均分各自按决策取平均。结算收益不参与打分。无决策的手牌不计分。

## 本地运行

在项目目录执行 `python -m http.server 8774 --bind 127.0.0.1`，打开 http://127.0.0.1:8774/ 。运行测试使用 Node.js 22 以上版本执行 `node --test tests/*.test.js`。项目没有构建步骤或第三方脚本依赖。

## 美术

[六席头像图集](avatars.png) 由内置 image_gen 生成。

<details><summary>头像生成提示词</summary>

Use case: stylized-concept. Asset type: one 3:2 landscape rectangular game character sprite atlas, exactly 3 columns × 2 rows of six equal square tiles, edge to edge no gaps no borders. Each tile completely filled with single muted color background. Each has a different very cool charismatic anthropomorphic animal poker pro head and shoulders, expressive stylized high-end digital cel-shaded illustration, graphic dark clean outlines, sharp angular shapes, subtle vibrant rim lighting, striking contrast, like premium esports character icons. Each head CENTERED and LARGE with ears within tile, safe inside circular crop. Top row left: mysterious black panther in purple hoodie, glowing lavender eyes, violet background. Top middle: sly orange fox wearing black suit, amber background. Top right: fierce white gray wolf with icy blue eyes in navy jacket, steel blue background. Bottom left: cool panda in round dark shades, jade bomber jacket, mint green background. Bottom middle: proud orange bengal tiger in red jacket, scarlet background. Bottom right: wise brown horned owl with gold eyes in tailored purple jacket, indigo background. Clean silhouettes. No text, no type, no cards, no logos, no circles, no labels.

</details>
