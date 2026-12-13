// 统一时间展示规则（2026-12-11）
// 用于会话列表最后一条消息时间、聊天消息气泡时间、日期分隔线。
// 规则（以设备当前本地时间为准，按自然日比较，命中即停）：
//   1) 当日        -> HH:mm
//   2) 前一日      -> 昨天
//   3) 超过一天且同年 -> MM-DD
//   4) 跨年        -> YYYY-MM-DD
// 边界：无效时间返回 ''（不显示）；未来时间按同规则展示，不产生额外文案。

/** 解析后端时间：形如 2026-10-08T10:54:16 / 2026-10-08 10:54:16 / 时间戳；'-' 转 '/' 兼容 iOS */
function parseTime(iso) {
  if (iso === null || iso === undefined || iso === '') return null
  if (typeof iso === 'number' || (typeof iso === 'string' && /^\d+$/.test(iso))) {
    const n = Number(iso)
    const d = new Date(n)
    return isNaN(d.getTime()) ? null : d
  }
  const d = new Date(String(iso).replace('T', ' ').replace(/-/g, '/'))
  return isNaN(d.getTime()) ? null : d
}

/**
 * 时间 → 毫秒时间戳（2026-12-13，报告 D30）。
 * 统一原先散落在 home/homework/lab/experiment-detail/attendance/live/notice 等页的
 * `new Date(String(s).replace(/-/g,'/').replace('T',' '))` 手写口径，避免各处写法不一。
 * 语义与旧代码逐字一致：无效/空 → NaN（调用方用 || Infinity、isNaN 等既有兜底处理）。
 */
function toMs(iso) {
  if (iso === null || iso === undefined || iso === '') return NaN
  return new Date(String(iso).replace('T', ' ').replace(/-/g, '/')).getTime()
}

function pad(n) { return ('0' + n).slice(-2) }

function sameDate(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** 相对时间展示（now 可注入以便测试，缺省为当前时间） */
function formatMessageTime(iso, now) {
  const d = parseTime(iso)
  if (!d) return ''
  const n = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)
  if (sameDate(d, n)) return pad(d.getHours()) + ':' + pad(d.getMinutes())
  if (sameDate(d, yesterday)) return '昨天'
  if (d.getFullYear() === n.getFullYear()) return pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 日期分隔线文案：与 formatMessageTime 同规则但不含时分（当日=今天 / 前一日=昨天 / 同年 MM-DD / 跨年 YYYY-MM-DD） */
function formatDayLabel(iso, now) {
  const d = parseTime(iso)
  if (!d) return ''
  const n = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)
  if (sameDate(d, n)) return '今天'
  if (sameDate(d, yesterday)) return '昨天'
  if (d.getFullYear() === n.getFullYear()) return pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 自然日键（本地时区）：用于判定相邻消息是否跨日、决定是否插分隔线 */
function dayKey(iso) {
  const d = parseTime(iso)
  if (!d) return ''
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 消息气泡专用：仅显示发送时间的时:分，日期统一由分隔线呈现。无效时间返回 ''（不显示）。 */
function formatHM(iso) {
  const d = parseTime(iso)
  return d ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''
}

/** 消息气泡最终口径（2026-12-11 确认）：
 *  今天 / 昨天 / 未来（设备时钟偏差）→ HH:mm；
 *  超过一天（更早，含跨年）→ ''（不显示，日期由分隔线呈现）；
 *  无效时间 → ''。now 可注入以便测试。 */
function formatBubbleTime(iso, now) {
  const d = parseTime(iso)
  if (!d) return ''
  const n = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)
  const isRecent = sameDate(d, n) || sameDate(d, yesterday) || d.getTime() > n.getTime()
  return isRecent ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''
}

/** 当前时分（发送失败兜底） */
function nowHM() {
  const d = new Date()
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}

module.exports = { parseTime, toMs, formatMessageTime, formatHM, formatBubbleTime, formatDayLabel, dayKey, nowHM }
