# mp/student · 学生小程序（微信原生）

学生端小程序**全量前端**：33 个页面 + 5-tab 底部导航，覆盖骨架 UI 原型
（`ui-prototype/mp/app-*.html`）的全部学生页面，数据均取自真实接口（见 `utils/api.js`）。

## 页面清单与接口状态

### M-B 真实接口（本模块交付，后端已实现）

| 目录 | 标题 | 原型 | 接口 |
|---|---|---|---|
| `pages/courses` | 我的课程（tab） | `app-courses.html` | 表 3-1 课程列表（学生「我学的课」） |
| `pages/course-add` | 添加课程 | `app-course-add.html` | 表 3-3 加课（课程码/扫码） |
| `pages/course-detail` | 章节作业 | `app-course-detail.html` | 表 3-2 详情（课程信息+周目录，真实）；作业列表待 M-C |
| `pages/resource-view` | 资源查看 | `resource-view.html` | 表 3-2 周目录 + 表 3-4 资源列表 |

### 登录（表 2-1 契约，后端归 M-A）

| 目录 | 标题 | 说明 |
|---|---|---|
| `pages/login` | 登录 | 账号密码（clientType=mp_student），走真实 `POST /v1/auth/login` |
| `pages/register` | 注册账号 | 前端校验版，接口待 M-A |
| `pages/forgot-password` | 找回密码 | 三步流程 UI，接口待 M-A |

### 其他模块页面（已接入真实接口）

| 目录 | 归属模块 | 页面 |
|---|---|---|
| profile / settings / change-phone / change-pwd / notice | M-A | 我的（tab）/ 设置 / 换绑手机 / 修改密码 / 通知公告 |
| homework / submission / lab | M-C | 我的作业 / 作业提交 / 实验报告 |
| ai / analytics | M-D | AI 答疑 / 我的学情 |
| home / schedule / live / attendance / messages / support | M-E | 首页（tab）/ 课表（tab）/ 课堂参与 / 签到 / 消息（tab）/ 客服帮助 |

> 2026-12-13 说明：以上页面数据均来自 `utils/api.js` 的真实接口。
> 签到页出勤统计（`stats/rate/records`）后端暂无汇总接口，现为空态展示；
> 页面需从入口带 `sessionId` 进入（未带时显示「未指定课堂」），不再兜底演示数据。

## tabBar

首页 / 我的课程 / 我的课表 / 消息通知 / 我的（`app.json` 声明）。
跳转约定：tabBar 页用 `wx.switchTab`，其余 `wx.navigateTo`。

## 运行

1. 后端：`java -jar ruoyi-admin/target/ruoyi-admin.jar`（见后端仓库 newSever）；需注入
   `DB_USERNAME/DB_PASSWORD/MINIO_ACCESS_KEY/MINIO_SECRET_KEY` 等环境变量
2. 开发者工具后端指向：`utils/config.js` 的 `DEVTOOLS_BACKEND`（`'local'` 本机 8080 / `'server'` 公司网关）；
   当前仓库值为 `'local'`（联调用），提测前改回 `'server'`
3. 微信开发者工具导入本目录（正式 AppID `wx695ffa2d44b8361b`），勾选「不校验合法域名」
4. 用真实学号/密码登录（账号由管理端开通）→ 进入首页

## 合并 TODO

- ~~M-A 后端合入后删除 dev-login~~（已完成：登录页走真实 `POST /v1/auth/login`，dev-login 临时页与 dev 令牌接口已移除）
- ~~各静态页替换数据源~~（已完成：全部页面接真实接口）
- tabBar 图标：当前为纯文字 tab，视觉定稿后补 81x81 图标
- 签到页接入后端考勤汇总接口后，替换 `stats/rate/records` 的空态
