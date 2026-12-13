// 统一格式化工具（2026-12-13，报告 D19）
//
// 背景：absUrl / fmtBytes / avatarUrl 原先在 messages、group-files、chat-records、contacts、
// members、profile、user-info、week-mount 各写一份，且细节口径不一致（0 字节是否显示、
// 头像是否只接受 /api 与 /files 前缀）。集中一处，两种历史口径用参数开关保留，
// 保证替换后各页面输出与改动前逐字节相同。

const FILE_BASE_URL = require('./config').FILE_BASE_URL

/** 文件相对路径 → 绝对 URL；已带 http 的原样返回（与原 messages/group-files/chat-records 实现一致） */
function absUrl(u) {
  return u ? (String(u).indexOf('http') === 0 ? u : FILE_BASE_URL + u) : ''
}

/**
 * 字节 → B/KB/MB。
 * 默认 0/空显示空串；opts.zeroAsText=true 时 0 显示 '0B'（group-files 原有口径）。
 */
function fmtBytes(n, opts) {
  n = Number(n) || 0
  if (n <= 0) return (opts && opts.zeroAsText) ? n + 'B' : ''
  if (n < 1024) return n + 'B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + 'KB'
  return (n / 1024 / 1024).toFixed(1) + 'MB'
}

/**
 * 头像 URL 归一。
 * 默认（会话/成员/联系人页口径）：http 原样；仅 /api 或 /files 开头拼静态根；其余返回空串走默认头像。
 * opts.relativeAny=true（个人资料页口径）：任意相对路径都拼静态根。
 */
function avatarUrl(u, opts) {
  if (!u) return ''
  const t = String(u).trim()
  if (/^https?:\/\//i.test(t)) return t
  if (opts && opts.relativeAny) return FILE_BASE_URL + t
  if (t.indexOf('/api/') === 0 || t.indexOf('/files/') === 0) return FILE_BASE_URL + t
  return ''
}

module.exports = { absUrl, fmtBytes, avatarUrl }
