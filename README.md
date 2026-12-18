# RiverLab · 六人桌德州扑克训练

[打开训练桌](https://ldy-66.github.io/riverlab/)

一个中文、免安装的无限注德州扑克训练网页。使用虚拟筹码，无充值、提现或现金交易。可以游客开局，也可以在当前浏览器创建本机账号。每手独立重置 40、100 或 200 BB，庄位轮换，盲注为 0.5 / 1 BB。

## 训练

- 五个本地策略智能体分别采用松凶、紧凶、松被动、激进和均衡参数。它们根据自己的底牌、公共牌、对手行动及筹码做决定。教练是单独的分析模块。无需模型 API 或外部服务。
- 使用 Web Crypto 随机数和拒绝采样做 Fisher–Yates 洗牌。模拟胜率单独抽样，不消耗实战牌堆。牌局在浏览器内运行，不提供联网对战防作弊能力。
- 设置中可关闭实时建议，结束后查看每次决策的牌面、建议频率、下注尺度与扣分。F 弃牌，C 过牌或跟注，R 下注或加注。
- 注册时会导入当前游客记录。账号名保存在本地，最近 300 手历史通过 PBKDF2-SHA-256（600,000 次、随机盐）派生的 AES-GCM 密钥加密。密码不会提交给服务器。使用专用密码，清除站点数据、换浏览器或忘记密码后不能恢复。登录已有账号会重新开局。游客记录刷新即失效。

## 策略与评分边界

翻前用手工划分的起手牌层级、位置和加注压力估算频率。翻后将估算牌力映射到 16 档，使用 CFR+ 迭代 150 次求解一个单街单挑模型，选项包括过牌到摊牌、一个下注尺度及对手的跟弃。再结合人数、价格及启发式再加注规则估算动作频率。教练每次决策模拟 1,800 次，参考对手翻前行动缩窄范围。没有进行全树六人桌均衡求解，也没有经过商业解算器校准。频率与评分仅作为练习参考，不代表精确 EV。

动作扣分为 75 × (1 − √(所选频率 / 最高频率))，四舍五入。主动下注另按新增投入与建议新增投入之比的 log₂ 绝对值乘 18 取整，最多再扣 25 分。单次决策从 100 分中扣除这两项，手牌分和训练平均分各自按决策取平均。结算收益不参与打分。无决策的手牌不计分。

## 本地运行

在项目目录执行 `python -m http.server 8774 --bind 127.0.0.1`，打开 http://127.0.0.1:8774/ 。运行测试使用 Node.js 22 以上版本执行 `node --test tests/poker.test.js`。项目没有构建步骤或第三方脚本依赖。

## 美术

[六席头像图集](avatars.png) 由内置 image_gen 生成。

<details><summary>头像生成提示词</summary>

Use case: stylized-concept. Asset type: one 3:2 landscape rectangular game character sprite atlas, exactly 3 columns × 2 rows of six equal square tiles, edge to edge no gaps no borders. Each tile completely filled with single muted color background. Each has a different very cool charismatic anthropomorphic animal poker pro head and shoulders, expressive stylized high-end digital cel-shaded illustration, graphic dark clean outlines, sharp angular shapes, subtle vibrant rim lighting, striking contrast, like premium esports character icons. Each head CENTERED and LARGE with ears within tile, safe inside circular crop. Top row left: mysterious black panther in purple hoodie, glowing lavender eyes, violet background. Top middle: sly orange fox wearing black suit, amber background. Top right: fierce white gray wolf with icy blue eyes in navy jacket, steel blue background. Bottom left: cool panda in round dark shades, jade bomber jacket, mint green background. Bottom middle: proud orange bengal tiger in red jacket, scarlet background. Bottom right: wise brown horned owl with gold eyes in tailored purple jacket, indigo background. Clean silhouettes. No text, no type, no cards, no logos, no circles, no labels.

</details>
