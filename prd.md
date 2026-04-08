下面是一份可以直接交给 AI Codex 开工的完整项目说明。
我会把需求、架构、边界、技术选型、数据结构、关键流程、验收标准、测试要求都写清楚。

先说一句实话：

**“不可以有 bug” 这个目标不能被真实保证。**
任何真实项目都不能承诺绝对零 bug。能做到的是：

* 尽量缩小需求歧义
* 把边界条件写清楚
* 用严格的架构和测试降低出错概率
* 明确哪些行为必须失败得可控、可提示、可恢复

所以这份说明会以 **“高可靠、可测试、可维护、可恢复”** 为目标来约束 Codex，而不是空喊“绝对无 bug”。

---

# 项目名称

**Multi-Account Isolated Web Session Manager for macOS**

---

# 一、项目目标

开发一个运行在 **macOS（优先适配 MacBook Pro）** 的桌面应用，用于管理多个同一网站的不同账号会话。

应用需要支持：

1. 添加一个账号会话容器
2. 为该容器输入目标网址
3. 打开一个隔离的网页登录窗口，由用户自行登录
4. 登录完成后关闭窗口，保留会话状态
5. 需要使用时，点击按钮再次打开该账号对应的页面，自动保持此前登录状态
6. 多个账号之间必须 **完全隔离**
7. 平时不需要常驻打开多个可见浏览器窗口
8. 后续预留后台保活能力，但第一版应先把“隔离容器 + 按需打开 + 状态持久化”做稳

---

# 二、核心问题与要解决的痛点

用户当前的痛点：

* 同一个网站需要同时维护 6~8 个不同账号
* 现在通过多个浏览器 profile 常驻打开页面维持 cookies / 登录状态
* 导致浏览器常驻占用大量内存
* 希望改成：

  * 平时不打开页面
  * 仅在需要时打开指定账号页面
  * 用完关闭
  * 下次再打开时仍保持对应登录状态
  * 各账号状态完全隔离

---

# 三、产品范围

## 3.1 第一阶段必须实现的功能

这是必须交付的 MVP。

### 1）账号会话添加

用户点击“添加”按钮后，可以：

* 输入账号显示名称
* 输入目标网址
* 创建一个新的隔离会话容器
* 打开该容器对应的网页窗口
* 用户在该窗口内自行登录
* 登录完成后关闭窗口
* 程序保存该会话容器

### 2）账号列表管理

主界面显示所有已添加账号：

* 显示名称
* 目标网址
* 创建时间
* 最近打开时间
* 状态
* 打开按钮
* 编辑按钮
* 删除按钮

### 3）打开指定账号页面

点击某账号的“打开”按钮后：

* 使用该账号对应的隔离会话容器
* 打开目标网址
* 自动沿用此前保存的登录态
* 用户可以正常操作网页

### 4）关闭页面

用户用完后关闭页面窗口：

* 该账号窗口关闭
* 会话数据继续持久化保留
* 不影响其他账号

### 5）账号隔离

同一网站的不同账号之间必须完全隔离：

* cookies 隔离
* localStorage 隔离
* sessionStorage 隔离（窗口关闭后自然失效，但运行中必须隔离）
* 缓存隔离
* 其他站点存储隔离

### 6）删除账号

删除某个账号时：

* 删除该账号的元数据记录
* 删除对应的持久化会话存储
* 删除后不可再恢复该会话

---

## 3.2 第二阶段预留但不强依赖首版上线的功能

这些先设计接口，但可以不在 MVP 完成。

### 1）从当前浏览器导入 cookies / session

允许用户从现有浏览器导入 cookies 或 session 数据。

注意：
这项功能不能简单假设“只要 cookies 就够”。不同网站可能还依赖 localStorage、IndexedDB、token 等。

### 2）后台会话保活

应用在不打开可见网页的情况下，后台尝试维持会话有效性：

* 优先使用 HTTP refresh API
* 复杂站点可选用 headless browser 刷新
* 支持失败重试和状态标记

### 3）失效检测

在打开某账号前，先检测当前登录态是否可能已失效，并给出提示。

---

# 四、非目标

首版明确不做以下内容：

1. 不做跨平台，先只做 macOS
2. 不做移动端
3. 不做账号密码托管
4. 不做自动填写密码
5. 不做绕过网站风控的特殊行为
6. 不承诺所有网站都能仅靠 cookies 恢复登录
7. 不在首版直接操作外部浏览器底层 profile 数据库
8. 不做浏览器扩展
9. 不做云同步

---

# 五、技术选型要求

## 5.1 推荐技术栈

**Electron + TypeScript**

## 5.2 原因

* 适合做 macOS 桌面工具
* 对网页容器控制能力强
* 支持按 partition 隔离 session
* 容易做“多账号容器 + 按需打开/关闭”
* 容易接入后续自动化与会话保活能力
* 生态成熟，适合 Codex 快速生成可运行项目

## 5.3 必须遵守

* 全项目使用 TypeScript
* 主进程、渲染进程、共享类型分层清晰
* 不允许用 any 滥用绕过类型系统
* 所有核心模块必须有明确接口定义
* 所有持久化读写都必须有错误处理
* 所有窗口生命周期都必须有清理逻辑
* 不允许把业务逻辑写死在 UI 组件内部

---

# 六、总体架构

项目分为 5 层。

## 6.1 UI 层

负责：

* 主界面
* 账号列表展示
* 添加账号弹窗
* 编辑账号弹窗
* 删除确认弹窗
* 打开/关闭操作入口
* 状态提示

建议：

* React + TypeScript
* 简洁 UI，不追求复杂设计系统

## 6.2 应用服务层

负责：

* 账号管理
* 会话容器管理
* 打开窗口
* 删除会话
* 读取状态
* 更新状态

## 6.3 会话管理层

负责：

* partition 命名与分配
* 与 Electron session 绑定
* 会话容器初始化
* 会话目录隔离
* 清理持久化数据

## 6.4 持久化层

负责：

* 账号元数据保存
* 本地配置保存
* 会话目录索引
* 应用设置保存

不直接保存密码。

## 6.5 后续扩展层（预留）

负责：

* cookies/session 导入
* 后台 refresh
* headless 保活
* 登录态检测

---

# 七、核心设计原则

## 7.1 每个账号必须是独立会话容器

每个账号必须映射到唯一 partition，例如：

* `persist:account_<uuid>`

严禁多个账号复用同一个 partition。

## 7.2 会话容器与 UI 解耦

账号存在不代表窗口存在。

* 账号是持久化对象
* 窗口是临时对象
* 关闭窗口后账号仍然存在
* 下次打开时复用同一账号对应容器

## 7.3 不直接读写外部浏览器 profile 底层数据库

第一版禁止：

* 直接修改 Chrome/Edge/Safari 的 cookies SQLite
* 直接篡改外部浏览器 profile 文件

这类行为不稳定、平台相关、容易损坏数据。

## 7.4 用户登录必须发生在该账号专属容器中

不要先在默认容器登录再复制状态。
必须在新建的隔离容器里直接登录。

## 7.5 任何失败必须可恢复

例如：

* 会话目录损坏
* 元数据损坏
* 窗口打开失败
* 配置文件读取失败

都必须：

* 提示用户
* 不导致整个应用崩溃
* 尽可能隔离影响范围

---

# 八、用户流程

## 8.1 添加账号流程

1. 用户点击“添加账号”
2. 弹出表单，输入：

   * 显示名称
   * 目标网址
3. 提交后：

   * 创建账号记录
   * 生成唯一 accountId
   * 生成唯一 partition 名
   * 保存账号元数据
4. 立即打开该账号专属窗口
5. 用户在窗口中自行完成登录
6. 用户关闭窗口
7. 程序保留该账号容器，未来可继续复用

---

## 8.2 打开账号流程

1. 用户在列表中点击“打开”
2. 程序读取该账号元数据
3. 根据 partition 创建/打开网页窗口
4. 加载目标网址
5. 页面应自动沿用上次登录态
6. 用户正常使用
7. 用户关闭窗口后，该会话继续持久化保留

---

## 8.3 删除账号流程

1. 用户点击“删除”
2. 弹出强确认
3. 确认后：

   * 若该账号窗口正在打开，先关闭窗口
   * 删除账号元数据
   * 清理对应持久化 session 数据
4. 列表中移除该账号

---

## 8.4 编辑账号流程

允许修改：

* 显示名称
* 默认网址

不允许修改：

* accountId
* partitionName

因为修改 partition 会破坏既有会话容器关系。

---

# 九、数据模型

## 9.1 Account

```ts
type AccountStatus =
  | 'ready'
  | 'window_open'
  | 'invalid'
  | 'deleting'
  | 'error';

interface Account {
  id: string;
  name: string;
  url: string;
  partition: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  status: AccountStatus;
}
```

## 9.2 AppConfig

```ts
interface AppConfig {
  version: string;
  accounts: Account[];
}
```

## 9.3 Runtime Window Registry

```ts
interface WindowRegistryItem {
  accountId: string;
  browserWindowId: number;
  openedAt: string;
}
```

---

# 十、本地存储设计

## 10.1 应用配置目录

建议使用用户目录下应用专属路径，例如：

```text
~/Library/Application Support/<app-name>/
```

## 10.2 目录结构

```text
AppSupport/
  config/
    accounts.json
  logs/
    app.log
    error.log
  temp/
```

说明：

* `accounts.json` 仅保存账号元数据
* 实际 session 持久化交给 Electron 的 partition/session 机制
* 不要手工伪造 session 数据文件格式
* 不要依赖未文档化的内部目录结构做业务逻辑

## 10.3 存储要求

* 所有 JSON 写入必须是原子写入
* 先写临时文件，再 rename 覆盖
* 启动时若 JSON 损坏，必须备份损坏文件并尝试恢复为空列表，而不是直接崩溃

---

# 十一、窗口与会话策略

## 11.1 每个账号最多一个活动窗口

同一账号重复点击“打开”时：

* 如果窗口已存在且未关闭，应聚焦已有窗口
* 不应重复创建第二个同账号窗口

## 11.2 不同账号可同时打开多个窗口

允许：

* 账号 A 打开一个窗口
* 账号 B 打开一个窗口
* 两者互不影响

## 11.3 关闭窗口后的行为

窗口关闭后：

* 将该账号状态从 `window_open` 改为 `ready`
* 从内存 registry 中移除
* 不删除 partition 对应的持久化 session

## 11.4 崩溃恢复

如果应用异常退出后重启：

* 已打开的窗口不会恢复
* 账号记录必须还在
* 下次可以重新点击打开并继续尝试沿用登录态

---

# 十二、UI 需求

## 12.1 主界面

必须包含：

* 顶部标题
* “添加账号”按钮
* 账号列表区域
* 空状态提示
* 错误提示区域

## 12.2 列表项内容

每个账号项显示：

* 名称
* 网址
* 当前状态
* 创建时间
* 最近打开时间
* 打开按钮
* 编辑按钮
* 删除按钮

## 12.3 状态展示文案

建议：

* `ready`：可用
* `window_open`：已打开
* `invalid`：可能已失效
* `error`：异常
* `deleting`：删除中

## 12.4 交互约束

* 删除必须二次确认
* 添加与编辑表单必须校验网址格式
* 打开失败必须弹出明确错误提示
* 所有异步操作必须有 loading 状态
* 禁止无提示静默失败

---

# 十三、URL 处理规则

## 13.1 校验要求

* 必须是合法 URL
* 默认仅允许 `http://` 和 `https://`
* 首版可限制为 `https://` 优先，但不强制拒绝 `http://`

## 13.2 标准化

录入时自动 trim 空白字符。

## 13.3 错误处理

非法 URL 不允许创建账号。

---

# 十四、安全与边界要求

## 14.1 不存储密码

应用不负责保存用户账号密码。

## 14.2 不注入第三方脚本

应用不应向网页注入与业务无关的脚本。

## 14.3 不篡改页面逻辑

首版只提供受控网页容器，不主动修改目标网站行为。

## 14.4 最小权限原则

仅实现项目所需的 Electron 权限与能力。

## 14.5 禁用危险默认配置

必须审查并收紧：

* `nodeIntegration`
* `contextIsolation`
* `sandbox`
* `preload` 暴露范围

要求：

* `nodeIntegration: false`
* `contextIsolation: true`
* 最小 preload 暴露
* 不允许渲染层直接访问 Node 核心能力

---

# 十五、后续扩展设计要求

虽然首版不一定全部实现，但架构必须预留。

## 15.1 导入 cookies/session

未来应支持一个“导入会话”流程。

但必须明确：

* 不能假设 cookies 足以恢复所有网站登录态
* 需要为未来扩展 localStorage / IndexedDB / storage state 留接口
* 导入失败必须可提示，不允许 silent fail

建议预留接口：

```ts
interface SessionImportService {
  importFromFile(accountId: string, filePath: string): Promise<void>;
  importFromBrowser(accountId: string, browserType: 'chrome' | 'edge'): Promise<void>;
}
```

## 15.2 后台保活

未来增加：

* HTTP refresh 模块
* headless browser refresh 模块
* 会话状态检测模块

建议预留：

```ts
interface KeepAliveService {
  refresh(accountId: string): Promise<RefreshResult>;
}
```

---

# 十六、项目目录建议

```text
project-root/
  src/
    main/
      index.ts
      app/
        bootstrap.ts
      windows/
        mainWindow.ts
        accountWindow.ts
      services/
        accountService.ts
        sessionService.ts
        windowService.ts
        configService.ts
      repositories/
        accountRepository.ts
      ipc/
        accountHandlers.ts
      utils/
        logger.ts
        file.ts
        validators.ts

    renderer/
      main.tsx
      App.tsx
      components/
        AccountList.tsx
        AccountItem.tsx
        AddAccountDialog.tsx
        EditAccountDialog.tsx
        ConfirmDialog.tsx
        StatusBadge.tsx
      hooks/
        useAccounts.ts
      services/
        api.ts
      styles/

    shared/
      types/
        account.ts
        api.ts

  tests/
    unit/
    integration/
    e2e/

  package.json
  tsconfig.json
  electron-builder.yml
  README.md
```

---

# 十七、核心模块职责

## 17.1 AccountRepository

负责：

* 读取 accounts.json
* 原子写入 accounts.json
* 查询单个账号
* 新增账号
* 更新账号
* 删除账号

要求：

* 不包含窗口逻辑
* 不包含 UI 逻辑

## 17.2 AccountService

负责：

* 创建账号
* 编辑账号
* 删除账号
* 校验业务规则
* 驱动 repository 与 session service

## 17.3 SessionService

负责：

* 生成 partition
* 创建/获取 Electron session
* 清理 session 数据
* 为账号提供统一会话容器访问入口

## 17.4 WindowService

负责：

* 打开账号窗口
* 聚焦已有窗口
* 关闭窗口
* 维护 accountId -> BrowserWindow 映射
* 监听窗口关闭事件
* 更新账号状态

## 17.5 ConfigService / Logger

负责：

* 应用目录初始化
* 配置文件存在性校验
* 日志记录

---

# 十八、业务规则

1. 账号名称不能为空
2. URL 不能为空且必须合法
3. 账号 ID 必须使用 UUID
4. partition 必须唯一且不可修改
5. 同一账号同时只能存在一个活动窗口
6. 删除账号前若窗口打开，必须先关闭窗口
7. 删除账号必须清理元数据和会话数据
8. 应用启动时若发现重复 partition，必须报错并阻止继续运行该异常记录
9. 任何读写配置失败都必须记录日志
10. 任何窗口创建失败都必须回滚状态

---

# 十九、异常处理要求

## 19.1 配置文件损坏

行为：

* 备份损坏文件为 `.broken.<timestamp>.json`
* 创建新空配置
* 提示用户配置已损坏并已重置
* 日志记录完整错误

## 19.2 会话创建失败

行为：

* 不崩溃
* 提示该账号打开失败
* 状态回滚为 `error` 或 `ready`
* 写日志

## 19.3 窗口异常关闭

行为：

* 释放内存中的窗口引用
* 账号状态恢复为 `ready`

## 19.4 删除失败

行为：

* 任何一步失败都必须明确提示
* 保持数据一致性优先
* 不允许出现 UI 上删了但底层没删干净且无提示的情况

---

# 二十、日志要求

至少要有两类日志：

1. 应用运行日志
2. 错误日志

日志内容至少包含：

* 时间
* 模块名
* 操作名
* 账号 ID（如适用）
* 错误堆栈（如适用）

禁止记录：

* 用户密码
* 敏感网页内容
* 全量 cookies 内容

---

# 二十一、测试要求

这是重点。
你要求“严谨”，那就必须把测试要求写死。

## 21.1 单元测试必须覆盖

### AccountRepository

* 正常读取空配置
* 正常新增账号
* 正常更新账号
* 正常删除账号
* JSON 损坏恢复逻辑
* 原子写入逻辑

### Validators

* URL 合法性校验
* 名称空值校验

### AccountService

* 创建账号流程
* 重复 ID 防护
* 删除流程
* 编辑流程

### WindowService

* 同账号重复打开只聚焦
* 窗口关闭后状态恢复
* 打开失败回滚状态

---

## 21.2 集成测试必须覆盖

1. 创建账号后 accounts.json 正确写入
2. 打开账号时成功创建窗口
3. 关闭窗口后 registry 清理正确
4. 删除账号时元数据和会话数据一并清理
5. 应用重启后账号列表仍在

---

## 21.3 E2E 测试必须覆盖

1. 添加账号流程完整跑通
2. 打开账号窗口
3. 关闭账号窗口
4. 再次打开同账号
5. 添加第二个同网站不同账号
6. 两个账号并存且互不影响
7. 删除账号后不可再打开

---

## 21.4 最低质量门槛

Codex 生成的项目必须满足：

* TypeScript 无编译错误
* ESLint 无错误
* 关键模块有测试
* 核心业务流程 E2E 可跑通
* 不允许存在明显未处理 Promise rejection
* 不允许存在无类型约束的核心接口

---

# 二十二、验收标准

只有同时满足以下条件，才算第一版完成。

## 功能验收

1. 可以添加账号
2. 添加时可输入名称和网址
3. 创建后自动打开该账号专属网页登录窗口
4. 用户登录后关闭窗口
5. 主界面能看到该账号
6. 点击“打开”可再次打开该账号页面
7. 页面仍在该账号独立会话中运行
8. 添加第二个同网址账号后，两者互不串号
9. 删除账号能彻底移除
10. 应用重启后，账号记录仍存在

## 稳定性验收

1. 同账号重复点击打开不会创建多个窗口
2. 删除打开中的账号不会造成应用崩溃
3. 配置文件损坏时应用不会直接崩溃
4. 关闭单个账号窗口不会影响其他账号
5. 打开失败会有明确错误反馈

## 隔离性验收

1. A 账号登录状态不会污染 B 账号
2. A 与 B 可指向同一网站
3. A 退出登录不会自动让 B 退出
4. 各账号使用独立 partition

---

# 二十三、Codex 实施要求

把下面这段直接给 Codex。

---

## 给 Codex 的明确执行指令

请基于以下要求生成一个完整可运行的 macOS 桌面项目：

### 技术栈

* Electron
* TypeScript
* React
* 使用现代项目结构
* 使用 npm 或 pnpm
* 提供启动、打包、测试脚本

### 目标

实现一个多账号隔离网页会话管理器。
每个账号对应一个独立的持久化 Electron session partition。
用户可以添加账号，输入名称和网址，打开登录窗口自行登录，关闭后保持会话。
未来再次打开同账号时，应继续使用此前的独立会话。
不同账号即便访问同一网站，也必须完全隔离。

### 必须实现的功能

1. 主界面账号列表
2. 添加账号弹窗
3. 编辑账号
4. 删除账号
5. 打开账号网页窗口
6. 同账号只允许一个活动窗口
7. 关闭窗口后账号状态恢复
8. 持久化保存账号元数据
9. 应用重启后恢复账号列表
10. 完整错误处理与日志

### 技术限制

1. 所有代码必须为 TypeScript
2. 不允许核心逻辑使用 any
3. 不允许将业务逻辑直接写在 React 组件中
4. 必须采用主进程 / 渲染进程 / shared types 分层
5. 不允许直接读写 Chrome/Safari 外部 profile 数据库
6. 不允许存储用户密码
7. nodeIntegration 必须关闭
8. contextIsolation 必须开启
9. preload 只暴露最小必要 API
10. 所有文件写入必须采用原子写入策略

### 会话隔离要求

* 每个账号生成唯一 accountId
* 每个账号生成唯一 `persist:...` partition
* partition 一旦创建不可修改
* 打开账号窗口时必须使用该 partition 对应 session
* 删除账号时必须清理会话数据

### 数据模型

实现如下数据模型并可扩展：

```ts
type AccountStatus =
  | 'ready'
  | 'window_open'
  | 'invalid'
  | 'deleting'
  | 'error';

interface Account {
  id: string;
  name: string;
  url: string;
  partition: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  status: AccountStatus;
}
```

### 持久化要求

* 使用应用专属目录保存 accounts.json
* JSON 损坏时应自动备份并重建空配置
* 读写失败必须记录日志并向 UI 返回明确错误

### 窗口行为要求

* 同账号多次点击打开：如果窗口已存在，则聚焦已有窗口
* 不同账号可同时打开不同窗口
* 关闭窗口后必须正确清理内存 registry
* 窗口创建失败时必须回滚账号状态

### UI 要求

* 简洁桌面应用 UI
* 显示账号名称、网址、状态、创建时间、最近打开时间
* 每项有 打开 / 编辑 / 删除 操作
* 添加与编辑均用弹窗
* 删除需二次确认
* 异步操作要有 loading 状态
* 错误要明确展示

### 测试要求

必须包含：

1. 单元测试
2. 集成测试
3. 至少基本 E2E 测试

重点覆盖：

* 账号创建
* 账号编辑
* 账号删除
* 重复打开同账号
* 窗口关闭状态恢复
* 配置损坏恢复
* 应用重启后账号仍在
* 多账号同网站隔离

### 交付要求

请直接生成：

1. 完整项目代码
2. README
3. 启动方式
4. 打包方式
5. 测试运行方式
6. 项目目录说明
7. 关键模块说明
8. 后续扩展点说明（cookies 导入、后台保活）

### 代码质量要求

* 所有公共函数需要明确类型
* 关键模块添加必要注释
* 避免过度设计
* 保证结构清晰、可维护
* 不留明显 TODO 占坑
* 不使用脆弱的 hack
* 失败路径必须处理
* 不允许无声失败

---

# 二十四、对 Codex 的附加要求

为了降低 bug 率，再补充这些硬性要求：

1. 所有异步 IPC 调用都要统一返回结构
2. 所有 UI 操作都要处理 loading、success、error 三态
3. 所有 accountId 相关操作都要先检查账号是否存在
4. 所有窗口关闭事件都必须幂等处理
5. 所有删除操作都必须可重入安全
6. 所有文件路径都必须通过 path 模块安全拼接
7. 所有日志写入失败不能反向导致主流程崩溃
8. 所有状态变更都必须集中在 service 层执行
9. 不能在多个模块各自维护一份账号真相数据
10. 单一真相源必须是 repository + service

---

# 二十五、建议的开发优先顺序

1. 搭项目骨架
2. 做本地账号元数据存储
3. 做主界面列表
4. 做添加账号弹窗
5. 做会话 partition 生成
6. 做账号窗口打开/关闭
7. 做同账号单窗口限制
8. 做编辑和删除
9. 做错误处理和日志
10. 做测试
11. 写 README
12. 再预留二期接口

---

# 二十六、后续二期建议

第一版做稳后，再让 Codex继续开发：

## 二期一：导入会话

* 从文件导入 cookies
* 从浏览器导入可解析会话
* 导入后注入当前账号容器

## 二期二：后台保活

* HTTP refresh
* 自动更新 cookies
* 会话失效检测
* 失败重试与状态标记

## 二期三：高级调试能力

* 查看账号会话基础信息
* 手动清理某账号缓存
* 手动标记账号失效并重新登录

---

如果你要，我下一条可以继续直接帮你把这份内容改成更适合 Codex 的两种版本之一：
**版本 A：PRD + 技术设计文档**，或者 **版本 B：直接可复制的 prompt 模板**。
