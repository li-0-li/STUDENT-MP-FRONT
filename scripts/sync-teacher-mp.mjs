#!/usr/bin/env node
/**
 * 教师端产物同步脚本（2026-12-14 双端合并）
 * ============================================================
 * 背景：学生端（原生小程序）与教师端（uni-app 编译产物）同 appid，
 * 合并为「主包 = 登录页 + 学生端；分包 teacher/ = 教师端 33 页」。
 *
 * 教师端只有产物仓库（无 uni-app 源码），因此每次 HBuilderX 重新编译后
 * 必须跑本脚本把产物同步进 teacher/，否则手改会被覆盖。
 *
 * 用法：
 *   node scripts/sync-teacher-mp.mjs                     # 用默认源
 *   node scripts/sync-teacher-mp.mjs D:\code\TEACHER-MP-FRONT
 *   set TEACHER_MP_SRC=D:\code\TEACHER-MP-FRONT && node scripts/sync-teacher-mp.mjs
 *
 * 本脚本是「幂等 + 破坏性」的：每次都先清空 teacher/ 再从源产物重建，
 * 因此 teacher/ 下的任何手工修改都会丢失 —— 需要保留的定制请写进本脚本。
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const DEFAULT_SRC = process.env.TEACHER_MP_SRC || 'D:\\workspace\\TEACHER-MP-FRONT'
const SRC = path.resolve(process.argv[2] || DEFAULT_SRC)
const DST = path.resolve('teacher')

/** 产物里属于「应用级」的文件：合并后由主包接管，必须剔除 */
const DROP_FILES = new Set([
  'app.json',                     // 主包 app.json 统一管理 pages/tabBar/subPackages
  'app.js',                       // 主包 app.js 负责角色分流
  'project.config.json',          // appid 由主包 project.config.json 决定
  'project.private.config.json',
  'version.json'                  // 构建元信息，对运行时无用
])
// 注意：app.wxss（教师端 128KB 全局样式，colorui/uni-ui 基础样式）不能丢，
// 但小程序只会自动加载「根目录 app.wxss」，teacher/ 下的 app.wxss 不生效。
// 因此复制时改名为 teacher/global.wxss，再由 injectGlobalStyle 让每个页面 @import。

const DROP_DIRS = new Set(['.git', 'node_modules', 'unpackage'])

/** 教师端 4 个「原本是 tabBar」的页面：合并后不是 tabBar 页，需要自绘底栏 */
const TAB_PAGES = {
  'pages/index': 'home',
  'pages/work/t-schedule': 'schedule',
  'pages/mine/messages/index': 'message',
  'pages/mine/index': 'mine'
}

const stats = {
  copied: 0,
  rewritten: 0,
  pagePath: 0,
  staticPath: 0,
  switchTab: 0,
  loginRedirect: 0,
  tabbarInjected: 0,
  globalStyle: 0
}
const problems = []

// ---------------------------------------------------------------- 1. 复制
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (DROP_DIRS.has(ent.name)) continue
      copyTree(path.join(src, ent.name), path.join(dst, ent.name))
      continue
    }
    if (DROP_FILES.has(ent.name)) continue
    // 教师端全局样式改名保留（见 DROP_FILES 上方说明）
    const target = ent.name === 'app.wxss' ? path.join(dst, 'global.wxss') : path.join(dst, ent.name)
    fs.copyFileSync(path.join(src, ent.name), target)
    stats.copied++
  }
}

// ---------------------------------------------------------------- 2. 路径改写
/**
 * 规则顺序很关键，用占位符保证「统一登录页」不被误加分包前缀：
 *   ① /pages/login（精确命中，后面紧跟引号）→ 占位符
 *   ② /static/ → /teacher/static/
 *   ③ 其余 /pages/ → /teacher/pages/
 *   ④ 占位符 → 主包 /pages/login/login
 */
function rewritePaths(text) {
  let out = text
  let n

  out = out.replace(/(["'])\/pages\/login\1/g, (m, q) => {
    stats.loginRedirect++
    return q + '__MAIN_LOGIN__' + q
  })

  out = out.replace(/(["'(])\/static\//g, (m, q) => {
    stats.staticPath++
    return q + '/teacher/static/'
  })

  out = out.replace(/(["'`])\/pages\//g, (m, q) => {
    stats.pagePath++
    return q + '/teacher/pages/'
  })

  out = out.replace(/__MAIN_LOGIN__/g, '/pages/login/login')

  // tab 页降级为普通页后，switchTab 一定失败（页面不在 tabBar.list 里），统一改 reLaunch
  out = out.replace(/\.switchTab\(/g, () => {
    stats.switchTab++
    return '.reLaunch('
  })

  // permission.js：已登录却停在登录页时跳 "/"，合并后 "/" 就是登录页本身 → 死循环
  out = out.replace(/reLaunch\(\{url:"\/"\}\)/g, () => {
    return 'reLaunch({url:"/teacher/pages/index"})'
  })

  return out
}

function rewriteFile(file) {
  const ext = path.extname(file)
  if (!['.js', '.wxml', '.wxss', '.json'].includes(ext)) return
  if (path.basename(file) === 'config.js' && path.dirname(file) === DST) return // 由 generateConfig 生成

  const before = fs.readFileSync(file, 'utf8')
  const after = rewritePaths(before)
  if (after !== before) {
    fs.writeFileSync(file, after)
    stats.rewritten++
  }
}

function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(p)
    else rewriteFile(p)
  }
}

// ---------------------------------------------------------------- 3. config.js
/**
 * 产物自带的 config.js 把 baseUrl 硬编码成 localhost:8080 / 1061，
 * 合并后必须与主包同源（utils/config.js 的 BASE_HOST，含 devtools 本地/网关切换逻辑）。
 * 这里直接生成，不再保留原文件内容（原文件只有 baseUrl/bridgeHost/appInfo 三项）。
 */
function generateConfig() {
  const content = `"use strict";
// 本文件由 scripts/sync-teacher-mp.mjs 生成，请勿手改（下次同步会被覆盖）。
// 合并双端后与主包共用同一后端地址：BASE_URL 去掉 /api 前缀即为教师端根（/login、/mp/teacher/**）。
const appConfig = require("../utils/config.js");
const host = appConfig.BASE_URL.replace(/\\/api$/, "");

exports.config = {
  baseUrl: host,
  bridgeHost: appConfig.BRIDGE_HOST,
  appInfo: {
    name: "智能教学辅助平台",
    version: "1.0.0",
    logo: "/teacher/static/logo.png",
    site_url: "",
    agreements: [
      { title: "隐私政策", url: "https://ruoyi.vip/protocol.html" },
      { title: "用户服务协议", url: "https://ruoyi.vip/protocol.html" }
    ]
  }
};
`
  fs.writeFileSync(path.join(DST, 'config.js'), content)
}

// ---------------------------------------------------------------- 4. 4 个 tab 页注入自绘底栏
function injectTabbar(relPage, active) {
  const wxml = path.join(DST, relPage + '.wxml')
  const json = path.join(DST, relPage + '.json')

  if (!fs.existsSync(wxml)) {
    problems.push(`缺少页面文件：${relPage}.wxml`)
    return
  }

  // wxml：插到根节点闭合前（根节点之后追加会被小程序忽略）
  const markup = fs.readFileSync(wxml, 'utf8')
  if (!markup.includes('<t-tabbar')) {
    const idx = markup.lastIndexOf('</view>')
    if (idx < 0) {
      problems.push(`${relPage}.wxml 未找到根节点 </view>，无法注入底栏`)
    } else {
      fs.writeFileSync(wxml, markup.slice(0, idx) + `<t-tabbar active="${active}" />` + markup.slice(idx))
      stats.tabbarInjected++
    }
  }

  // json：注册组件（组件在「主包」，分包可以引用主包组件）
  if (fs.existsSync(json)) {
    let cfg
    try {
      cfg = JSON.parse(fs.readFileSync(json, 'utf8'))
    } catch {
      problems.push(`${relPage}.json 不是合法 JSON，未注册底栏组件`)
      return
    }
    cfg.usingComponents = cfg.usingComponents || {}
    cfg.usingComponents['t-tabbar'] = '/components/t-tabbar/index'
    fs.writeFileSync(json, JSON.stringify(cfg, null, 2) + '\n')
  }
}

// ---------------------------------------------------------------- 4.5 全局样式注入
/**
 * 小程序只自动加载根 app.wxss，分包里的 app.wxss 不生效。
 * 教师端 128KB 全局样式（colorui/uni-ui 基础类、cuIcon 字体）必须让每个页面自己 @import，
 * 否则页面视觉会完全错乱。
 */
function injectGlobalStyle() {
  const globalPath = path.join(DST, 'global.wxss')
  if (!fs.existsSync(globalPath)) {
    problems.push('缺少 teacher/global.wxss（教师端全局样式未同步）')
    return
  }
  const wxssFiles = []
  ;(function scan(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name)
      if (ent.isDirectory()) { scan(p); continue }
      if (ent.name.endsWith('.wxss')) wxssFiles.push(p)
    }
  })(path.join(DST, 'pages'))

  for (const f of wxssFiles) {
    const text = fs.readFileSync(f, 'utf8')
    if (text.includes('global.wxss')) continue
    // wxss 的 @import 只支持相对路径，按文件深度算
    const rel = path.relative(path.dirname(f), globalPath).replace(/\\/g, '/')
    fs.writeFileSync(f, `@import "${rel}";\n` + text)
    stats.globalStyle++
  }
}

// ---------------------------------------------------------------- 5. 校验
function verify() {
  const badPaths = []
  const badSwitch = []
  ;(function scan(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name)
      if (ent.isDirectory()) { scan(p); continue }
      if (!['.js', '.wxml'].includes(path.extname(p))) continue
      const t = fs.readFileSync(p, 'utf8')
      const rel = path.relative(DST, p)
      // 允许两种合法形态：主包统一登录页、分包内页面
      const leftover = t.match(/["'`]\/pages\/(?!login\/login)[A-Za-z0-9_-]/g)
      if (leftover) badPaths.push(`${rel} (${leftover.length} 处)`)
      if (/\.switchTab\(/.test(t)) badSwitch.push(rel)
    }
  })(DST)

  if (badPaths.length) problems.push('残留未加 /teacher 前缀的绝对路径：' + badPaths.join('; '))
  if (badSwitch.length) problems.push('残留 switchTab 调用：' + badSwitch.join('; '))
}

// ---------------------------------------------------------------- main
function main() {
  if (!fs.existsSync(path.join(SRC, 'pages', 'index.js'))) {
    console.error(`[sync] 源目录不像教师端产物：${SRC}`)
    console.error('       需包含 pages/index.js、common/vendor.js。可用参数或 TEACHER_MP_SRC 指定。')
    process.exit(1)
  }
  if (!fs.existsSync(path.join(SRC, 'common', 'vendor.js'))) {
    console.error(`[sync] 源目录缺少 common/vendor.js：${SRC}`)
    process.exit(1)
  }

  console.log('[sync] 源:', SRC)
  console.log('[sync] 目标:', DST)

  fs.rmSync(DST, { recursive: true, force: true })
  copyTree(SRC, DST)
  console.log(`[sync] 复制 ${stats.copied} 个文件`)

  walk(DST)
  generateConfig()
  for (const [page, active] of Object.entries(TAB_PAGES)) injectTabbar(page, active)
  injectGlobalStyle()
  verify()

  console.log(`[sync] 改写 ${stats.rewritten} 个文件`)
  console.log(`       页面路径 ${stats.pagePath} 处 | 静态资源 ${stats.staticPath} 处 | switchTab→reLaunch ${stats.switchTab} 处 | 回登录页 ${stats.loginRedirect} 处`)
  console.log(`[sync] 底栏注入 ${stats.tabbarInjected} 个页面 | 全局样式 @import 注入 ${stats.globalStyle} 个 wxss`)

  if (problems.length) {
    console.error('\n[sync] 校验未通过：')
    problems.forEach((p) => console.error('  ✗ ' + p))
    process.exit(1)
  }
  console.log('[sync] 校验通过 ✓')
}

main()
