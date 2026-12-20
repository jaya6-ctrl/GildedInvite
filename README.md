# GildedInvite · 一纸鎏金

[English](README.en.md) | **简体中文**

> 微信小程序婚礼请帖与回执系统

一套可自己部署的微信婚礼请帖与来宾回执系统：**原生微信小程序 + 腾讯云 CloudBase 云函数（Node.js 24）+ PG 文档型数据库 + 私有云存储**。同一份小程序可以管理多套模板、多场婚礼；亲友从分享卡片直接读帖，新人用一次性绑定码认领自己的婚礼，管理员在小程序内完成编辑、开放分享、审批绑定和查收回执。

![演示插画：月下梅枝（由仓库脚本从零生成的虚构示意，不是真实照片，也不是线上截图）](cloudfunctions/wedding/seed/cover.jpg)

> 上图是 `scripts/generate-demo-art.py` 用 Pillow 从零绘制的演示插画，画面上已标注「示例插画 · 非真实照片」。本仓库不包含任何真实婚礼资料、真实人物照片或线上截图。

## 项目起因与现状

朋友结婚时发现，市面上的商业电子邀请函大多按模板或份数收费，功能和样式也未必合适；在 GitHub 上同样很难找到贴合中式审美、能自己部署、还能同时管好多场婚礼和回执的现成项目。于是作者自己做了这套「一纸鎏金」（GildedInvite）：用原生小程序保证打开即用，用 CloudBase 云函数和 PG 文档型数据库保存模板、请帖、绑定与回执，用私有云存储保管合影。

**项目已按微信小程序流程上线发布，并用于实际婚礼邀请**（本仓库不提供线上入口，也不包含线上环境信息）。当前仓库是在上线版本基础上整理的**脱敏、可复用版本**：

- 内置演示资料与五张演示插画全部为虚构内容（见[演示数据与素材](#演示数据与素材)）；
- 补全了首次配置、环境变量、管理员引导、云函数打包、测试与上线合规说明。

> 本仓库**未附项目整体 LICENSE**，字体、音乐、插画等素材各有来源与许可，详见[许可与致谢](#许可与致谢)。如要二次分发，请先阅读该节。

## 功能亮点

- **多模板、多场婚礼**：模板与请帖各自独立保存。模板可只填部分资料；从模板生成的请帖是独立快照，之后改模板不会影响已生成请帖。同一对新人可以从同一模板分别生成多场宴席（如午宴、晚宴），各场绑定、回执互不影响。两套配色：朱砂描金（`wine`）与青玉花笺（`jade`）。
- **有质感的长页请帖**：封面月洞门展开、题字与正文、婚宴信息、五处照片槽位（封面 / 拱窗 / 并肩 / 牵手 / 落款；留空时自动换成喜字、纹样或双燕装饰）、婚礼倒计时与婚后祝福、落款、加入手机日历、地图导航（GCJ-02）或复制地址、新人左右站位可换。
- **音乐、寄语与动画**：背景音乐循环播放，按乐句时间轴逐句显示寄语，可点选任一句跳转播放、隐藏字幕、静音（偏好只存在本机）；点按封面有翻纸音效。滚动时照片与落款渐入，金箔、红绳亮点、边光与花瓣随音乐节奏变化。
- **开放 / 暂停分享（私密可控，但不是按来宾白名单鉴权）**：请帖默认不公开，未开放时外部无法读取；管理员确认无误后才开放；暂停后原卡片链接无法再读取，恢复后原链接继续有效。**开放后任何拿到分享卡片、链接或二维码的人都能阅读**，项目没有实现按来宾白名单、手机号或密码的访问控制。在尚无绑定与回执的前提下更改新人姓名会重置随机分享标识，避免旧卡片指向新婚礼。好友卡片与朋友圈分享使用同一个随机后缀；朋友圈单页模式（场景 `1154`）只展示请帖，不提供回执与导航。
- **管理后台（小程序内）**：「我的婚礼」在管理员身份下变为「喜帖工作室」，可管理模板、请帖与待确认申请；在编辑页改婚宴资料、文字、主题和照片，预览后生成请帖；在管理页开放 / 暂停分享、生成并转发绑定码与小程序码、审批绑定、查看与删除回执。
- **新人绑定码与核对号**：管理员分别为新娘、新郎生成 16 位绑定码（一次有效、24 小时过期、重新发码旧码作废，可配小程序码）；新人输入后提交申请并得到 6 位核对号，经原有可信私聊发给管理员；管理员人工核实后输入核对号批准。待确认状态 24 小时失效；管理员不能审批自己的申请；同一微信在同一场婚礼只能占一个角色；各场独立授权，可拒绝、撤销、解绑或由新人撤回。没有「先到先得」的管理员入口。
- **赴宴回执**：自愿填写称呼、出席意向与人数（含本人 1–8 人）；每个微信每场婚礼保留一份，可修改、撤回；婚礼次日北京时间零点停止接收；管理员可按场删除不实回执。新人待确认期间看不到回执，批准后只能看到本场回执，不能删除。
- **隐私与安全边界**：客户端对数据库与存储均无直接读写权限，全部经云函数校验；云函数用环境变量 `WEDDING_APPID` 校验调用来源（除公开阅读 `view` 外都必须匹配）；照片保存在私有存储中，只通过临时链接返回；绑定码只存哈希，日志只记操作阶段与错误码，不记录绑定码、账号或回执内容；写操作有版本号 / 事务与频率限制。
- **开箱即用的演示模板**：管理员可一键「导入示例请帖」，得到一套虚构资料 + 五张从零生成的抽象插画模板，用来熟悉流程后再替换成自己的资料。
- **可复现的工程化**：无第三方前端框架，无第三方测试依赖；`node --test` 覆盖核心服务与页面逻辑；提供通用云函数打包脚本、GitHub Actions CI 和演示插画生成脚本。

## 技术栈

| 层次 | 选型 | 说明 |
| --- | --- | --- |
| 小程序端 | 原生微信小程序（JavaScript + WXML + WXSS） | 5 个页面 + 1 个回执组件；无第三方 UI 框架；内嵌字体子集 |
| 云函数 | 腾讯云开发 CloudBase，Node.js 24，`wx-server-sdk@5.0.1-beta.2` | 单个 `wedding` 云函数，按 `action` 路由；入口 `index.main` |
| 数据库 | CloudBase **PG 文档型数据库** | 单集合 `wedding_records`，按 `kind` 存模板、请帖、照片、回执、绑定码、限流记录 |
| 存储 | CloudBase 私有云存储 | 照片写入 `wedding/` 前缀；云函数返回临时访问链接 |
| 微信接口 | `wxacode.getUnlimited` | 生成绑定用小程序码；权限声明在 [config.json](cloudfunctions/wedding/config.json) |
| 测试 | Node.js 内置 `node:test` + `node:assert` | 使用内存数据库与模拟 `wx`，不访问网络；Node.js 24 |
| 打包 | Windows PowerShell + npm + `tar.exe` | [scripts/package-wedding.ps1](scripts/package-wedding.ps1)，按锁文件安装生产依赖 |
| CI | GitHub Actions | [.github/workflows/ci.yml](.github/workflows/ci.yml)，Node 24 运行单元测试 |
| 演示插画 | Python + Pillow（仅开发时） | [scripts/generate-demo-art.py](scripts/generate-demo-art.py) 从零绘制，不读取任何照片 |

## 架构

```mermaid
flowchart TB
  subgraph MP["微信小程序 miniprogram/"]
    H["home 首页<br/>示例 / 我的婚礼 / 新人绑定"]
    I["invite 请帖长页<br/>+ rsvp-form 回执组件"]
    S["studio 我的婚礼 / 喜帖工作室<br/>绑定申请 / 模板与请帖列表"]
    E["editor 模板与请帖编辑<br/>婚宴资料 / 文字 / 照片"]
    M["manage 请帖管理<br/>开放分享 / 绑定码 / 回执"]
  end

  subgraph CF["CloudBase 云函数 wedding（Node.js 24）"]
    IDX["index.js<br/>WEDDING_APPID 来源校验<br/>管理员识别 / 错误收敛"]
    SVC["service.js<br/>业务规则 / 权限 / 事务 / 版本号"]
    IDX --> SVC
  end

  subgraph DATA["云端数据与资源"]
    DB[("PG 文档型数据库<br/>wedding_records<br/>template · invite · photo<br/>reply · code · limit")]
    COS[("私有云存储<br/>wedding/ 照片<br/>仅临时 URL")]
    WX["微信开放接口<br/>wxacode.getUnlimited"]
  end

  U(["亲友 · 持分享卡片或链接"]) -->|"view / myReply / rsvp / withdraw"| I
  H --> S
  E -->|"seed / photo / edit / save"| IDX
  M -->|"manage / publish / issue / qr / approve / clear / deleteReply"| IDX
  I -->|"wx.cloud.callFunction（action）"| IDX
  S -->|"desk / apply / leave / qr"| IDX
  SVC --> DB
  SVC -->|"uploadFile / getTempFileURL"| COS
  SVC -->|"生成绑定小程序码"| WX
  ENV["云函数环境变量<br/>WEDDING_APPID · WEDDING_ADMINS · CODE_VERSION"] -.-> IDX
```

一次典型请求：

1. 小程序用 `wx.cloud.callFunction({ name: 'wedding', data: { action, ... } })` 发起调用；[miniprogram/lib/api.js](miniprogram/lib/api.js) 统一解包 `{ ok, ... }` 或抛出中文错误。
2. 云函数入口校验来源 AppID（`view` 除外），再由 `WEDDING_ADMINS` 判断管理员身份，把 `{ openid, admin }` 交给 [service.js](cloudfunctions/wedding/service.js)。
3. 业务层做字段、权限、状态、版本与事务校验后读写 `wedding_records`；照片另经云存储上传 / 取临时链接；返回给页面的内容已按调用者身份裁剪（待确认的新人只看到核对号，看不到婚宴资料与分享标识）。

### 数据模型速览

`wedding_records` 单集合，文档用 `kind` 区分；`_id` 规则由服务端生成：

| `kind` | `_id` | 用途 |
| --- | --- | --- |
| `template` | 随机 32 位十六进制 | 模板内容 `data`、`version`、`updated` |
| `invite` | 随机 32 位十六进制 | 请帖内容 `data`、随机 `shareId`、`published`、`version`、`source`、`hasReplies`，以及顶层 `bride` / `groom` 两个绑定槽（与 `data.bride` 姓名不同） |
| `photo` | 随机 32 位十六进制 | 记录云存储 `file` 与创建时间；`data.photos` 里只存该 ID |
| `reply` | `reply_<sha256(inviteId:用户标识)>` | 每微信每场一份：`name`、`attending`、`guests`、`invite`、`updated` |
| `code` | `code_<sha256(绑定码)>` | 绑定码哈希、所属请帖与角色、过期时间 |
| `limit` | `limit_<scope>_<用户标识>` | 60 秒窗口的调用计数（申请绑定 6 次/分，回执 5 次/分） |

照片本身不存数据库，只存云存储 `fileID`；查看照片时由云函数换取临时 URL。

## 目录结构

```text
GildedInvite/
├── .env.example                    # 环境变量占位说明（不会被代码自动读取）
├── .github/workflows/ci.yml        # Node 24 单元测试 CI
├── .gitignore
├── OFL.txt                         # 内嵌字体的 SIL OFL 1.1 许可全文（保留，请勿删除）
├── README.md                       # 中文说明（本文件）
├── README.en.md                    # English README
├── project.config.json             # miniprogramRoot / cloudfunctionRoot / 占位 AppID
├── cloudfunctions/
│   └── wedding/
│       ├── config.json             # 云函数 openapi 权限（wxacode.getUnlimited）
│       ├── index.js                # 云函数入口：来源校验、管理员识别、错误收敛
│       ├── package.json            # wx-server-sdk 5.0.1-beta.2（Node 24）
│       ├── package-lock.json
│       ├── service.js              # 业务规则、权限、事务、限流
│       └── seed/
│           ├── data.js             # 虚构演示资料（务必替换）
│           └── *.jpg               # 五张从零生成的演示插画（脚本可重绘）
├── miniprogram/
│   ├── app.js / app.json / app.wxss / sitemap.json
│   ├── assets/                     # 题字、双燕插画、SVG 装饰与图标、音频
│   │   ├── title.png               # 「喜帖」金色题字
│   │   ├── swallow.png             # 双燕红梅装饰（无人物）
│   │   ├── *.svg                   # 喜字、回纹、丝带、红绳、图标等线稿
│   │   ├── wedding.mp3             # 婚礼进行曲主题（约 58.5 秒）
│   │   └── paper.mp3               # 翻纸音效
│   ├── components/rsvp-form/       # 回执表单组件（预览 / 正式两用）
│   ├── lib/
│   │   ├── api.js                  # 云函数调用、提示、确认、跳转
│   │   ├── content.js              # 字段槽位、空白表单、公开示例与显示计算
│   │   └── desk.wxss               # 后台页面共用样式
│   └── pages/
│       ├── home/                   # 首页、示例入口、隐私说明
│       ├── invite/                 # 请帖长页；score.js 寄语时间轴；fonts.wxss 字体子集
│       ├── studio/                 # 我的婚礼 / 喜帖工作室 / 绑定申请
│       ├── editor/                 # 模板与请帖编辑
│       └── manage/                 # 请帖管理、绑定码、回执
├── scripts/
│   ├── generate-demo-art.py        # Pillow 从零生成演示插画（开发用）
│   └── package-wedding.ps1         # 云函数部署 zip 打包脚本
└── tests/
    ├── invite.test.js              # 请帖页面、音乐时间轴、分享与回执交互
    ├── wedding.test.js             # 服务层、权限、绑定、回执、页面流程、来源校验
    └── rsvp-fixture.js             # 回执组件测试夹具
```

已从仓库移除的样板与旧内容：`cloudfunctions/quickstartFunctions`、旧回执函数 `cloudfunctions/submitRsvp`、`pages/index`、`pages/example`、`components/cloudTipModal`、`miniprogram/images`（模板截图与示例图标）、`envList.js`、未使用的 `assets/g1–g3.jpg` 与 `p_bride.jpg` / `p_groom.jpg`、以及不完整的 `uploadCloudFunction.sh`。`project.config.json` 的 `packOptions.ignore` 已清空，不再指向任何已删除目录。

> **旧版回执不再部署**：早期环境的 `submitRsvp` 云函数已从仓库干净移除，仓库不再提供「停用兼容版」。若你的历史环境里曾部署过它，请到 CloudBase 控制台删除或停用该函数；新回执全部走 `wedding`，历史回执不会自动迁移。`quickstartFunctions` 同样无需部署。

## 演示数据与素材

**本仓库内所有姓名、婚期、酒店、地址、坐标、文案与图片均为虚构演示，不对应任何真实婚礼、真实人物或真实场地。** 演示资料只是为了让项目一导入就能看到完整效果；真正使用前请**全部替换**，并在真机核实。

- **演示资料**（[cloudfunctions/wedding/seed/data.js](cloudfunctions/wedding/seed/data.js)，管理员「导入示例请帖」时写入模板）：
  - 新人：林知遥 / 沈嘉树（虚构）；婚期：2027-05-20（农历四月十五，星期四）；
  - 场地：示例花园宴会厅；地址：示例省示例市示例区示例路 1 号（虚构演示地址）；
  - 坐标：`30.000000, 120.000000`（GCJ-02 占位值，只用于演示导航交互，**不是任何真实宴会场地**）；
  - 题字「佳期有约」、正文、落款、分享语均为通用虚构文案，不含真实地名、姓名或日期暗示。
- **公开示例**（[miniprogram/lib/content.js](miniprogram/lib/content.js) 的 `sample`）：首页「欣赏示例请帖」使用的固定虚构资料（小满 / 知夏，2027-05-20，花园小厅，「示例请帖 · 不对应实际宴会」），不回执、不读取云端；它与 `seed` 是两套独立的演示数据。
- **五张演示插画**（`cloudfunctions/wedding/seed/{cover,glance,together,hands,spring}.jpg`）：由 [scripts/generate-demo-art.py](scripts/generate-demo-art.py) 仅用 Pillow 的几何绘制、渐变与噪声从零生成，**不读取、不派生、不复制任何原照片像素**；固定随机种子，重复运行得到相同画面。尺寸沿用原槽位比例：cover `1320×1980`、glance `1320×880`、together `1120×1721`、hands `1120×1680`、spring `1120×1680`，单张约 120–250 KB。每张底部都印有「示例插画 · 非真实照片」，不画人物，不是真实婚礼照片，也不是线上截图。图片不含 EXIF / 文本 / GPS 等个人信息元数据。
- **`original` 演示标记**：只有初始为 `true` 的请帖（导入示例模板，或基于该模板生成的请帖）在 `cover` 非空、且 `bride` / `groom` / `date` / `venue` / `district` / `street` 六项与 `seed/data.js` 完全一致时，服务端才保留 `original: true`；页面据此采用内置演示的封面展示方式与专属寄语文案，并在封面下部显示「示例模板 · 虚构资料」提示。改动任一关键字段或更换封面 / 拱窗 / 落款照片后自动变为 `false`，提示消失并改用通用寄语与常规版式。它只是演示标记，不承担权限判断。
- **安全装饰**：`title.png` 是「喜帖」金色题字装饰；`swallow.png` 是双燕红梅插画（旧说明记录为项目内 imagegen 生成，无人物）；`assets/*.svg` 是喜字、回纹、丝带、红绳与图标线稿。它们不含真实人物或身份信息。`miniprogram/images/avatar.png` 等示例头像 / 截图类素材均已删除，未随仓库交付。
- **音频元数据**：仓库内两张 MP3 已去除 ID3 标签（原标签只含曲名、作曲者与编码器，不含个人姓名、路径或设备信息），并已用 ffmpeg 解码验证完整。许可说明见[许可与致谢](#许可与致谢)。
- **真实照片请使用编辑页上传**：不要把真实婚礼照片放进 `cloudfunctions/wedding/seed/` 或仓库任何目录——`seed` 目录会随云函数部署包进入云函数。上线后由管理员在编辑页选择照片，客户端压缩后上传到私有云存储。

如需重绘演示插画（需要 Python 3、Pillow 和一款系统中文字体）：`python scripts/generate-demo-art.py --out cloudfunctions/wedding/seed`。脚本只写入这五张演示图，重复运行画面一致；不要把它指向真实照片目录。

> 请真机核实：替换后逐项检查新人姓名与站位、公历 / 农历、宴会厅、详细地址、GCJ-02 坐标、导航入口、分享标题与落款，再开放分享。演示坐标只是占位值，直接使用会导航到错误位置。

## 首次配置

以下步骤面向**自己的**微信小程序与 CloudBase 环境。控制台菜单名称可能随版本调整，以当前界面为准。

### 0. 准备

- 一个已注册的微信小程序账号（拿到自己的 **AppID**）和微信开发者工具；
- 一个已开通的腾讯云开发 CloudBase 环境，并启用 **PG 文档型数据库**（原线上环境使用此模式；本仓库未在旧版非 PG 文档库上测试）；
- Node.js 24（含 npm），用于测试与在 Windows 上打包云函数；
- 了解[数据隐私与上线合规](#数据隐私与上线合规)与[已知限制](#已知限制)。

### 1. 导入项目，替换 AppID 与环境 ID

1. 用微信开发者工具导入仓库根目录。`project.config.json` 里的 `appid` 是 `touristappid`（游客占位，云能力不可用），请换成**你自己的 AppID**。该字段不是密钥，但也不建议把个人配置提交到公开仓库。
2. 打开 [miniprogram/app.js](miniprogram/app.js)，把 `globalData.env` 填成你的 CloudBase 环境 ID；留空 `''` 时会使用当前小程序的默认云开发环境。**不要把环境 ID 写进 README 或示例。**
3. 确认 [project.config.json](project.config.json) 的 `miniprogramRoot` 为 `miniprogram/`、`cloudfunctionRoot` 为 `cloudfunctions/`；本仓库没有需要忽略的旧页面或旧图片，`packOptions.ignore` 为空。若开发者工具生成了 `project.private.config.json`，它已被 `.gitignore` 忽略，请勿提交。

### 2. 创建数据库集合与私有存储

1. **数据库**：在 CloudBase 控制台启用 PG 文档型数据库，在 `pgdoc_data` 下创建集合 `wedding_records`，权限选择 **无权限（ADMINONLY）**。小程序端不直接读写数据库，全部经由 `wedding` 云函数；PG 文档型数据库使用集合级基础权限，一般无需填写 JSON 安全规则。数据量增大后，可按需为常用查询字段（如 `kind`、`shareId`、`bride.user`、`groom.user`、`invite`）建立索引，界面以控制台为准。
2. **存储**：在云存储中准备名为 `wedding` 的私有存储桶（或私有 `wedding/` 前缀），**禁止客户端直接读写**。云函数会把照片上传到 `cloudPath: 'wedding/' + <随机ID>.<jpg|png>`，再通过 `getTempFileURL` 返回临时链接。不同版本的存储桶配置界面略有差异，关键是：上传路径落在私有存储中、客户端没有直读写权限、云函数可以正常上传并换取临时链接。导入示例模板或上传照片前必须先准备好存储，否则会报照片读取 / 上传失败。

### 3. 部署 `wedding` 云函数并配置环境变量

云函数名必须是 `wedding`，运行环境 **Node.js 24**，入口 **`index.main`**，建议超时 **30 秒**。保留 [cloudfunctions/wedding/config.json](cloudfunctions/wedding/config.json) 里的 `wxacode.getUnlimited` 接口权限（打包脚本会自动带上它）。

两种部署方式任选其一：

- **方式 A（开发者工具）**：在 `cloudfunctions/wedding` 目录上右键，选择「上传并部署：云端安装依赖」。适合首次跑通；依赖为 `wx-server-sdk@5.0.1-beta.2`。
- **方式 B（控制台 zip，推荐可复现）**：先用[打包脚本](#打包云函数)生成 zip，在 CloudBase 控制台上传并选择「直接部署」，**关闭在线安装依赖**。ZIP 根目录包含 `index.js`、`package.json`、`config.json` 和 `runtime/`（内含业务代码、种子素材与已安装的依赖）；入口仍是 `index.main`。

部署后，在 **云函数 → wedding → 环境变量** 中设置（不是在仓库文件里写真实值）：

| 变量 | 是否必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `WEDDING_APPID` | **必填** | 无 | 填你自己小程序的 AppID。除公开阅读 `view` 外，所有操作都要求调用方 `APPID` 与它**完全相等**。未配置时只允许 `view`，其余操作会被拒绝并提示「服务尚未完成配置，请联系管理员设置 WEDDING_APPID」；配置错误则提示「请从本小程序进入」。 |
| `WEDDING_ADMINS` | 首次可留空 | 空 | 管理员账号标识列表，英文逗号或空白分隔。先留空，完成[管理员引导](#4-配置管理员)后再填。 |
| `CODE_VERSION` | 选填 | `release` | 生成绑定小程序码时传入的 `envVersion`：`release`（正式版）、`trial`（体验版）、`develop`（开发版）。用体验版测试小程序码时改为 `trial`。 |

说明：

- **先配 `WEDDING_APPID`，再进入后台。** 没有它，连「我的婚礼」都会报配置错误；公开请帖仍可通过 `view` 阅读，但来宾提交回执（`myReply` / `rsvp` / `withdraw`）也属于非 `view` 操作，必须配置后才能使用。
- 环境变量只放在 CloudBase 控制台，保存后按提示等待生效（必要时重启函数或重新部署）。[.env.example](.env.example) 只是占位说明，**不会被任何代码自动读取**；不要提交真实值、API Key 或任何密钥。
- 若使用云函数 V2 且控制台要求配置 API Key，请按当前环境要求只放在控制台；不要把密钥写进小程序或仓库。
- `CODE_VERSION` 只在调用 `qr` 生成绑定小程序码时使用；小程序码不可用时可复制文本绑定码。

### 4. 配置管理员

系统**没有**「首位访问者自动成为管理员」的入口，也没有前端提权入口；管理员只由云函数环境变量 `WEDDING_ADMINS` 决定。每个管理员对应一个 64 位账号标识，由服务端按 `sha256('wedding:' + openid)` 计算，页面不会拿到原始 OpenID。

1. 在准备好 `WEDDING_APPID`、`WEDDING_ADMINS` 暂时留空的前提下，用**准备作为管理员的那个微信**打开小程序（体验版或开发版均可）。
2. 首页点「我的婚礼」，确认后进入「我的婚礼」页；此时还不是管理员。滑到页面底部，点「复制我的账号标识」，得到 64 位十六进制字符串。
3. 把这个标识写入云函数环境变量 `WEDDING_ADMINS`（多位管理员用英文逗号分隔），保存并等待生效。
4. 回到首页，再次点「我的婚礼」。若配置正确，页面顶部应显示「喜帖工作室」，并出现「请帖 / 模板 / 待确认」标签页，说明管理员身份生效。

注意：

- 只加入你本人核实过的账号标识；拥有管理员身份即可查看所有婚礼、编辑模板与请帖、审批绑定、删除回执。
- 管理员不能审批自己的绑定申请；如需以新人身份绑定某场婚礼，请让另一位管理员批准（因此正式使用建议配置至少两位可信管理员）。
- 更换 AppID、迁移环境或重新部署后，请重新检查 `WEDDING_APPID`、`WEDDING_ADMINS`、`CODE_VERSION` 是否已在新环境设置。

### 5. 导入示例模板，生成第一份请帖

1. 以管理员进入「喜帖工作室 → 模板」，点「导入示例请帖」：云函数会把五张演示插画上传到私有存储，创建一个虚构资料的私有模板，并打开编辑页。每次导入都会新建一个模板。
2. 在编辑页「婚宴」里修改名称、新人姓名、左右站位、日期、农历、地点、地址、坐标与回执开关；「文字」里改题字、正文、结尾、落款、分享标题与音乐开关；「照片」里上传已获同意的合影（留空处用装饰图）。
3. 点「预览」检查整份请帖；确认满意后保存。模板可以留空部分资料；从模板「用此模板生成请帖」时会要求补全必填项。同一对新人需要两场宴席时，可以再次从同一模板生成；换人时先「换一对新人」，并检查仍保留的正文和地址。
4. 生成后的请帖默认未开放。进入管理页核对照片、导航、文字与回执开关，再点「开放分享」。之后可把绑定码私发给新娘 / 新郎，或打开请帖用右上角菜单转发给亲友。
5. 正式使用前，**把演示资料、演示插画、示例坐标全部替换**为真实且已核实的内容；开放前在真机检查地图、日历、音乐和分享。

## 打包云函数

仓库**不提供**预构建 zip；请用脚本自行生成。要求：Windows（PowerShell 5.1 或 7+）、Node.js 24（npm 可用）、系统自带的 `tar.exe`。

```powershell
# 默认输出到 artifacts/wedding-cloudfunction.zip（artifacts/ 已加入 .gitignore）
./scripts/package-wedding.ps1

# 指定输出目录（目录不存在会自动创建）
./scripts/package-wedding.ps1 -OutputDirectory ../release

# 直接指定 zip 路径；已存在时默认拒绝覆盖，可加 -Force
./scripts/package-wedding.ps1 -OutputFile D:/deploy/wedding.zip -Force

# 本机 npm 缓存完整时离线安装依赖
./scripts/package-wedding.ps1 -Offline
```

脚本行为（见 [scripts/package-wedding.ps1](scripts/package-wedding.ps1)）：

- 在系统临时目录建立构建目录，把 `index.js`、`service.js`、`seed/`、`package.json`、`package-lock.json` 复制到 `runtime/`，并在 zip 根目录写入薄入口 `index.js`（`exports.main = require('./runtime/index.js').main`）、精简的 `package.json` 与 `config.json`；
- 在 `runtime/` 中执行 `npm ci --omit=dev --ignore-scripts --no-audit --no-fund`，严格按锁文件安装生产依赖；若发现 `.node` 原生模块会中止，提示改用 Linux 构建；
- 用 `tar.exe` 打包 `index.js`、`config.json`、`package.json` 与 `runtime/`，排除 `.map`、`node_modules/.bin` 等开发文件；完成后清理临时目录；
- 可传 `-NpmRegistry <url>` 切换 npm 源；默认 `https://registry.npmjs.org`。

生成的 zip 直接上传到 CloudBase 控制台即可（选择直接部署、关闭在线安装依赖）。zip 内含 `seed/` 的五张演示插画和业务代码，**不包含**你上传到云存储的真实照片，也不包含任何环境变量；部署后仍需在控制台设置 `WEDDING_APPID` 等变量。上传前请自行核对 zip 内容，不要把它提交到仓库。

## 使用流程与权限模型

### 管理员视角

- **模板**：新建 / 导入示例 / 编辑 / 生成请帖。模板可以只填部分资料；保存模板不会影响已生成的请帖。
- **请帖**：从模板生成时创建独立快照，包含自己的随机 `shareId`。生成后默认未开放；暂停后才能再次编辑；有绑定码、申请、已绑定身份或曾收到回执时，不能直接改新人姓名，需要从模板另生成一份。修改新人姓名（在允许的前提下）或换人后，`shareId` 会重置，旧卡片失效。
- **开放 / 暂停分享**：开放后任何拿到分享卡片、链接、二维码或朋友圈页面的人都能看到请帖；暂停后新请求无法读取，但已经打开的画面、截图、缓存或未过期的临时照片链接可能仍然存在。
- **绑定码**：分别为新娘、新郎生成 / 重发，16 位（大写字母与数字，去掉易混淆字符），一次有效、24 小时过期；重发会废止旧码。可将文本码或小程序码私发给本人。
- **审批**：在「待确认」里看到申请后，用原有、可信的私聊与本人核对 6 位核对号，再在管理页输入核对号批准；可拒绝、撤销或解绑。审批会被 `ref`（申请引用）与核对号双重校验，防止误批旧申请。
- **回执**：管理页汇总「赴宴人数 / 确认份数 / 缺席份数」，可按场逐条删除；删除时校验更新时间，避免误删刚被修改的回执。

### 新人视角

1. 管理员给新娘、新郎各发一个绑定码。新人从首页「新人绑定」输入，或扫管理员提供的小程序码进入绑定页。
2. 提交后，页面只显示 6 位核对号和角色（新娘 / 新郎）；此时还看不到婚礼资料、分享入口或回执。请在 24 小时内把核对号通过原有私聊发给管理员。
3. 管理员批准后，新人可在「我的婚礼」看到自己这一场，并可查看本场回执（不含删除按钮）；可撤回待确认申请或解除绑定。同一对新人的两场婚礼需要分别绑定、分别确认。
4. 新人被批准且请帖已开放时，可以在管理页点「查看请帖」，再用右上角菜单转发给亲友；未批准或未开放时不能读取请帖内容。

### 来宾视角

- 亲友**无需登录或绑定**，点开新人转发的卡片 / 朋友圈 / 链接即可阅读已发布请帖。任何持有该链接的人都能阅读，请勿在请帖中放入不愿公开的信息。
- 若请帖开启了回执且仍处于开放期，来宾可在原页填写或修改称呼、出席意向与人数，或主动撤回。
- 朋友圈单页模式（场景 `1154`）只提供阅读，不提供回执、日历与导航；需要这些功能时请从完整小程序打开。示例与编辑预览不读取也不提交真实回执。

### 云函数动作与调用方

所有非 `view` 动作都要求：来自 `WEDDING_APPID` 指定的小程序、拥有 `OPENID`。下表中的「管理员」「已批准新人」均指服务端校验后的身份。

| `action` | 调用方 | 说明 |
| --- | --- | --- |
| `view` | 任意持已发布 `shareId` 的调用 | 返回已发布请帖的展示数据与临时照片链接；不含内部名称、绑定信息与回执 |
| `desk` | 已进入小程序的用户 | 管理员返回全部模板/请帖与待确认；普通用户仅返回本人参与且有效绑定的条目 |
| `apply` | 持有效绑定码的用户 | 校验并消费绑定码；生成 6 位核对号；同一场只能占一个身份；限流 6 次/分 |
| `rsvp` / `myReply` / `withdraw` | 持已发布 `shareId` 的用户 | 提交 / 查询 / 撤回**本人**在这一场的回执；`rsvp` 限流 5 次/分；受回执开关与截止时间限制 |
| `manage` | 管理员，或本场已批准新人 | 管理员可看全部回执与删除用的 `key`；已批准新人只看本场回执且不含 `key` |
| `leave` | 本场有效绑定或待确认用户 | 解除本人绑定 / 撤回本人申请 |
| `deleteReply` | 管理员 | 按场删除回执，校验 `updated` 与归属 |
| `photo` | 管理员 | 接收 base64 照片，校验 JPG/PNG 魔数与 `< 900 KB` 后写入私有存储 |
| `seed` | 管理员 | 导入演示模板（五张演示插画 + 虚构资料） |
| `edit` | 管理员 | 读取模板或请帖内容与当前照片临时链接 |
| `save` | 管理员 | 新建 / 保存模板或请帖；版本号乐观锁；请帖需先暂停分享；换人限制与 `shareId` 重置 |
| `publish` | 管理员 | 开放 / 暂停请帖分享；带版本号校验 |
| `issue` / `qr` | 管理员 | 生成 / 重发绑定码；为当前已发出的码生成小程序码 |
| `approve` / `clear` | 管理员 | 批准（核对号 + 不可自批）/ 拒绝、撤销、解绑 |

## 测试与真机检查

在仓库根目录用 **Node.js 24** 执行：

```bash
node --test tests/*.test.js
```

当前共 22 个测试用例，全部使用 Node 内置测试运行器；不需要 `npm install`，不访问网络或云环境。测试覆盖：

- `tests/wedding.test.js`：服务层的内存数据夹具与模拟 `wx` / `Page`。覆盖首次绑定与错码、请求限流并发、模板与请帖快照、`shareId` 与暂停分享、两位新人独立申请 / 核对 / 审批 / 撤回 / 解绑 / 过期、跨场隔离、管理员自批与越权、游客伪造管理员、照片上传校验、回执唯一性与截止时间（北京时间）、管理员删除回执、来源 AppID 校验（`WEDDING_APPID` 未配置 / 不匹配 / 匹配），以及首页、工作室、编辑页、管理页、回执组件的串联流程；
- `tests/invite.test.js`：请帖页面的日期与人物站位、地图与全天日历、倒计时跨天、音乐与寄语时间轴、静音与切后台恢复、包内音频读取失败重试、滚动场景与导航栏颜色、照片预览与淡入、回执预览 / 关闭 / 单页只读、分享路径与标题，以及寄语时间点完整性（含音频文件存在性检查）、演示模板的封面提示。

**单元测试不等于真机验收。** 测试用模拟对象替代了微信运行时、CloudBase PG、云存储与开放接口；以下项目必须在自己的环境里实测：

- [ ] 部署后先确认 `WEDDING_APPID` 正确：非 `view` 操作正常；临时清空后应被拒绝；错误 AppID 应提示「请从本小程序进入」。
- [ ] 用体验版分别以管理员、新娘、新郎、普通来宾四个身份走通全流程；检查错码、过期码、重新发码、拒绝 / 撤回 / 解绑、两场回执隔离与暂停 / 恢复分享。
- [ ] 在数据库与存储控制台确认客户端无法越权读取；确认小程序 `app.js` 的环境 ID 与云函数部署在**同一个环境**；确认云函数日志不含绑定码、账号、回执或照片链接。
- [ ] 真机检查相册选图与压缩（>900 KB 的照片能压到限制内或给出明确提示）、照片临时链接、生成的小程序码、地图导航 / 复制地址、全天日历、音乐与静音、翻纸音效；Android / iOS 各测至少一台。
- [ ] 从好友卡片、朋友圈、聊天链接分别打开；检查朋友圈单页（场景 `1154`）只读、无回执 / 导航；检查暂停分享后旧链接失效、恢复后重新可用。
- [ ] 导入示例请帖并生成一份示例请帖，确认页面、音乐、倒计时、示例插画与「示例插画 · 非真实照片」标注显示正常；随后删除 / 替换为真实资料。
- [ ] 提审前在真机检查隐私保护指引弹窗、用户授权与拒绝后的降级提示；用虚构资料准备审核用的测试请帖、绑定方式与管理员配合说明。

CI 见 [.github/workflows/ci.yml](.github/workflows/ci.yml)，仅运行上述 Node 24 单元测试，不部署云函数、不访问 CloudBase。

## 数据隐私与上线合规

> 以下为工程实现层面的说明与建议，**不构成法律意见**。上线前请结合自身主体、实际用途和适用法律（如《个人信息保护法》《数据安全法》及微信平台规则）逐项评估，必要时咨询专业人士。

### 会处理哪些数据

| 数据 | 位置 | 用途与访问边界 |
| --- | --- | --- |
| 微信 OpenID | 仅云函数运行时从 `cloud.getWXContext()` 取得 | 不直接返回给前端；用于识别调用者、生成限流键与账号标识。管理员列表保存的是 `sha256('wedding:' + openid)` 得到的 64 位标识 |
| 请帖内容 | `wedding_records`（`template` / `invite`） | 新人姓名、婚期、农历、宴会地点、地址、坐标、题字、正文、落款、分享标题、主题、回执开关等；由管理员填写 |
| 回执 | `wedding_records`（`reply`） | 称呼（≤16 字）、是否出席、人数（1–8，含本人）、更新时间；自愿填写；管理员与已批准新人可见 |
| 照片 | 私有云存储 `wedding/` + `photo` 记录 | 管理员上传的合影；经云函数返回临时 URL；请先取得照片中人物的同意 |
| 绑定码、核对号 | `code`（仅存哈希）+ `invite` 的绑定槽 | 绑定码仅存 `sha256` 键；6 位核对号存于请帖文档，只返回给待确认申请人及管理员；批准/拒绝/撤销后清除或失效 |
| 限流记录 | `wedding_records`（`limit`） | 60 秒窗口计数，用于防刷；不用于画像 |
| 本机偏好 | 微信本地存储 `wedding_sound` | 只保存是否静音的布尔值，不上传 |
| 运行日志 | 云函数日志 | 仅记录阶段名称与受控错误码（如 `record.get`、`unknown`），不记录绑定码、账号、回执内容或照片 URL |

### 权限与可见性

- **公开范围**：已发布请帖的 `view` 不需要绑定，**任何拿到分享卡片 / 链接 / 二维码的人都能阅读**（包括新人姓名、日期、酒店地址与照片）。暂停分享只能阻止之后的读取，无法收回已截图、已缓存或尚未到期的临时照片链接。请只向愿意公开的对象分享，不要在请帖里写入不希望外传的信息。
- **后台边界**：客户端对数据库与云存储无直接权限；管理员由 `WEDDING_ADMINS` 指定，可查看所有婚礼；已批准新人只能看到自己绑定的那一场；待确认申请只返回核对号，不泄露婚宴资料与回执；管理员不能自批；每场独立授权。
- **家庭 / 多管理员**：管理员能看到所有人的回执与全部请帖，请只把可信账号加入 `WEDDING_ADMINS`；为管理员本人审批绑定申请时，必须由另一位管理员操作。
- **回执边界**：称呼与人数由来宾自行填写，未做实名核验，限流也不能证明来宾身份；回执内容展示给本场新人与管理员，管理员可删除不实回执。
- **照片**：客户端会先压缩再上传，服务端只校验文件头与大小（< 900 KB），**不做服务端重编码、EXIF 剥离或内容审核**。如照片带 GPS / 设备信息，请在上传前自行处理；请只上传已获同意的照片。移除照片仅解除当前引用，模板或其他请帖可能仍引用同一个云文件；已上传但未保存草稿的照片也可能留在存储中，需要定期核对清理。
- **账号标识**：`sha256('wedding:' + openid)` 是未加盐的伪匿名标识；它不是公开信息，但也不等同于匿名化。请勿在公开渠道发布 `WEDDING_ADMINS` 的值。

### 保留、删除与用户权利

代码**没有**自动过期清理任务。请把「什么时候删、删什么」写进你的隐私说明并实际执行：

- 回执：婚礼次日零点停止接收；建议按对来宾告知的期限，在婚宴结束后由管理员在管理页删除，或直接删除对应 `reply` 记录；来宾可自行修改 / 撤回。解绑或删除回执不会自动删除 `limit` 记录。
- 照片与请帖：暂停分享可立即阻止新读取；活动结束后按告知期限删除不再需要的请帖、模板与云存储文件。删除模板 / 请帖不会自动删除 `photo` 记录或存储文件；**删除云文件前先确认没有其他模板 / 请帖引用同一照片**，再清理记录与文件。
- 绑定码 / 申请：绑定码 24 小时过期、待确认 24 小时失效；过期或不再需要的 `code` 记录、未保存草稿上传的照片、旧 `limit` 记录目前需要管理员或运维手工清理，可写定时云函数处理。
- 删除请求：在隐私说明里提供可用的联系渠道，核对身份后由管理员处理；不要以「已开放分享」或「已绑定」为由保留超出告知期限的数据。
- 更换 / 暂停期间也要注意：备份、云厂商日志与已转发卡片可能保留副本；请与你的云服务与微信平台配置保持一致。

### 提审与合规清单（建议）

- **微信隐私保护指引**：按实际启用能力如实声明并配置用途，例如相册选图与图片预览（选择 / 查看上传的合影）、日历（加入日历）、剪贴板（复制地址 / 绑定码 / 账号标识）、地图（打开宴会地点）等；以微信公众平台最新的《用户隐私保护指引》与接口要求为准。未使用的接口不要声明；新增功能后同步更新。
- **服务类目**：按实际业务与主体资质选择服务类目（婚礼请帖 / 工具 / 生活服务等要求不同），以微信公众平台类目规则和审核意见为准；不要在审核资料中提供生产管理员身份，也不要在前端加入审核绕过逻辑。
- **审核测试数据**：用虚构资料准备可用的测试请帖路径、绑定方式与管理说明，并安排管理员配合核验测试申请；审核结束后按告知期限处理测试数据。
- **内容与素材**：确保题字、文案、照片、音乐、字体均有合法来源或授权；本仓库的演示插画与虚构资料可以直接用于功能体验，但正式上线请换掉演示资料与示例坐标，并遵守字体（OFL）、音乐与音效各自的许可（见下节）。
- **数据安全**：保管好管理员微信与云环境账号；不要将 `WEDDING_ADMINS`、环境 ID、真实 AppID、API Key、密钥或真实用户资料提交到仓库；如怀疑泄露，立即更换管理员配置并清理对应数据。
- **未成年人 / 敏感信息**：请帖与回执面向亲友，不要收集身份证号、银行卡、健康等不必要的敏感个人信息；如业务超出本仓库用途，请重新评估。

## 已知限制

- 仅支持微信小程序；管理后台也是小程序页面，没有独立 Web 后台。部署依赖 CloudBase PG 文档型数据库（未验证旧版非 PG 文档库），云函数运行环境按 Node.js 24 编写。
- 发布访问是**持链接即可阅读**，没有为每位来宾生成独立邀请链接或身份校验；无法防止截图、转发和缓存。`shareId` 是 32 位随机十六进制，难以枚举，但一旦被转发就应视为公开。
- 管理员只能通过环境变量配置，没有管理员管理界面、操作审计页或二次确认角色；所有管理员权限相同。`WEDDING_ADMINS` 的变更需在控制台操作并等待生效。
- 没有自动的数据保留 / 过期清理任务；`reply`、`photo`、`limit`、过期 `code` 与孤儿文件（未保存草稿上传的照片、已移除引用的照片）可能持续占用存储，详见上文「保留、删除与用户权利」。
- 服务端照片只检查魔术字节与大小，不重编码、不去除 EXIF、不做内容审核或病毒扫描；客户端压缩后的照片仍可能保留原元数据。
- 没有回执导出、批量导入、消息通知、候补 / 席位安排、留言墙、多语言、支付或统计报表；管理页回执与目录查询为整表读取后排序，数据量很大时可能需要分页、索引或重新设计。
- 没有自动化备份 / 恢复、数据迁移工具或灰度发布；数据库与云函数的运维由 CloudBase 承担，请在控制台自行确认备份与监控。
- `wedding.mp3` 与寄语时间轴（约 58.5 秒）绑定；更换音乐需要同步修改 [miniprogram/pages/invite/score.js](miniprogram/pages/invite/score.js) 的时间点。字体为子集内嵌，新增字符可能回退到系统字体。
- 测试全部为 Node 单元 / 模拟测试；没有真实云环境集成测试、端到端测试、性能压测或真机自动化。CloudBase PG 行为、存储权限、微信开放接口、音频解码、地图、日历、相册压缩与单页模式都需按[真机检查清单](#测试与真机检查)逐项验证。
- 本项目按「小规模婚礼请帖（数十到数百位来宾、少量场次）」设计；高并发、大规模多租户、商业化 SaaS 场景需要额外架构与合规工作。
- 本仓库未附项目整体 LICENSE；第三方字体、音乐、音效、插画的许可情况并不完全相同，见下节。

## 许可与致谢

### 项目整体

本仓库**没有附带 `LICENSE` 文件，也未声明任何开源许可证**；代码与原创文档的版权归原作者所有，除适用法律或第三方许可另有规定外，不自动授予复制、修改、再分发或商用的许可。如果你希望以某个开源许可证发布，请先确认字体、音乐、音效、插画与第三方依赖的许可，再自行添加 LICENSE 并保留本节的来源说明。也请勿把本项目描述为已获授权开源。

### 字体（SIL Open Font License 1.1）

[OFL.txt](OFL.txt) 是项目内嵌字体所使用的 **SIL Open Font License 1.1** 全文及版权声明，涵盖：

- **Noto Serif SC**（Google Inc.）— 用于正文宋体；
- **Ma Shan Zheng（马善政楷书）** — 用于题字 / 手写感标题；
- **Pinyon Script** — 用于英文手写花体；
- **Cormorant Garamond** — 用于数字与英文衬线。

页面通过 [miniprogram/pages/invite/fonts.wxss](miniprogram/pages/invite/fonts.wxss) 内嵌了所需字形的 WOFF2 子集，新增字符会回退到系统字体。请原样保留 `OFL.txt`，并遵守 OFL 条款（包括不得单独出售字体、修改版本对保留字体名的限制等）；如替换或扩展字体，请自行补齐对应许可。

### 音乐与音效

- **`miniprogram/assets/wedding.mp3`**：约 58.5 秒的钢琴与大提琴改编版，节选并演绎门德尔松《仲夏夜之梦》作品 61 第 9 首《婚礼进行曲》主题。来源与许可说明沿用原项目 README：底本为 [罗切斯特大学西布利音乐图书馆收藏的公版乐谱](https://urresearch.rochester.edu/institutionalPublicationPublicView.action?institutionalItemVersionId=23098)，由 C. E. Willing 改编、Novello 于 1900 年在伦敦出版；钢琴为本地合成，大提琴使用 [Versilian Studios VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) 的 CC0 乐器采样。**本项目未附该录音 / 改编的单独许可文件**；如再分发、公开播放或商用，请自行核实乐谱、改编与采样所适用的许可，或替换为自有 / 已授权音源。
- **`miniprogram/assets/paper.mp3`**：点按封面时的翻纸短音效（约 1.24 秒）。原项目 README 未记录其来源与许可，本仓库无法进一步核实；再分发前请自行确认，或替换为自制 / 已获授权的音效。
- 两张 MP3 的文件级 ID3 标签已移除；对曲名、作曲者与采样的署名保留在本文档与本段说明中。

### 插画与装饰

- **`miniprogram/assets/swallow.png`（双燕红梅）**：按原项目说明由项目内 imagegen 生成，无人物、无文字。生成提示词保留如下（仅供溯源，不构成对生成服务条款的豁免）：

  <details>
  <summary>原生成提示词</summary>

  A single premium Chinese wedding stationery illustration asset on FULLY TRANSPARENT background. Very wide horizontal panorama 3:1 aspect if possible. Elegantly sparse, refined, classical Chinese gongbi watercolor and gilded ink, museum-quality Chinese brushwork, deluxe contemporary Chinese wedding invitation quality. Composition: one very beautiful slender plum blossom branch comes in from the very LEFT edge halfway down, flowing almost horizontally from left to right in a graceful S curve ending around 58% of the width. It carries small clusters of very finely detailed deep carmine, vermilion, ruby red and pale blush winter plum blossoms, golden stamens, dark umber fine twigs with delicate metallic-gold filigree highlights, a few tiny golden buds and a few stray windblown red petals. On the RIGHT half, exactly TWO graceful small Chinese barn swallows flying toward each other at differing heights, airy negative space around them, with elegant forked tails and wings extended at different angles. Ink wash charcoal feathers with ivory belly, subtle gold fine line detailing and little crimson throats. The birds are clearly separate from each other and the branch; both birds fully visible without touching the edges. Beautiful harmony of a very few elements. Sophisticated artisan illustration, not cartoonish, not vector. NO written characters or letters, no seals, no calligraphy, no logos, no shadows, NO background, no paper or background tint, no clouds, no frame, no mountains or landscape. The isolated fine art ink motifs only on transparent background.

  </details>

- **`miniprogram/assets/title.png`（「喜帖」金色题字）**：项目配套的题字装饰位图。原说明未记录其具体生成方式与许可，本仓库无法进一步核实；如再分发请自行确认，或用 OFL 字体重新制作。
- **`miniprogram/assets/*.svg`**：喜字、回纹、丝带、红绳、竹枝与工具栏图标等项目线稿装饰，随项目提供，未单独附许可。
- **`cloudfunctions/wedding/seed/*.jpg`（五张演示插画）**：由 [scripts/generate-demo-art.py](scripts/generate-demo-art.py) 从零绘制（Pillow 几何、渐变与噪声合成），不读取或派生任何真实照片，不含真实人物；每张画面均印有「示例插画 · 非真实照片」。可按需重新生成或替换。生成时使用系统自带中文字体渲染标注文字，仓库不分发该字体文件。

### 第三方依赖

云函数依赖 `wx-server-sdk@5.0.1-beta.2` 及其传递依赖，遵循各自 npm 包的许可；版本、完整性校验与依赖树见 [cloudfunctions/wedding/package-lock.json](cloudfunctions/wedding/package-lock.json)。仓库不包含 `node_modules`。演示插画生成脚本使用 Pillow（仅开发时，需自行安装）；测试仅使用 Node.js 内置模块。

### 致谢

- 门德尔松《婚礼进行曲》与 C. E. Willing 的历史改编；罗切斯特大学西布利音乐图书馆的公版乐谱；Versilian Studios 的 VSCO 2 Community Edition；
- Google Fonts 及 Noto Serif SC、Ma Shan Zheng、Pinyon Script、Cormorant Garamond 的作者与维护者；
- 腾讯云开发 CloudBase 与微信小程序平台；
- 所有在婚礼现场帮忙测试、转发与反馈的朋友，以及愿意把这份小心意分享出来的新人。

---

如果这个项目对你有帮助，欢迎 Star、提 Issue 或参考实现思路替换成自己的请帖与素材；**转发与上线前请再次确认所有隐私与素材授权事项**。
