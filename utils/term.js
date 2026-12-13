// 学期口径统一（2026-12-13，报告 D20）
//
// 背景：termOf / buildTermOptions 在 courses.js、analytics.js、ai.js 各复制一份，
// 注释自认「改一处记得同步另一处」，且 ai.js 把 TERM_YEARS_BACK 硬编码成 10。
// 现统一到本文件，三处改为 require，口径只有一处可改。
//
// 口径（2026-11-24 产品确认）：按首节课开课时间推导，弃用后端 semester 字段。
//   8-12 月 → 当年-次学年 第一学期
//   1 月    → 上学年-当年 第一学期（次年期）
//   2-7 月  → 上学年-当年 第二学期

/** 往前回溯的学年数（学期数 = 本值 * 2） */
const TERM_YEARS_BACK = 5

/**
 * 首节课开课时间 → 学期标签，未排课返回空串。
 * @param {string} firstClassTime 后端 firstClassTime（yyyy-MM-dd HH:mm:ss）
 * @returns {string} 如「2025-2026学年第一学期」
 */
function termOf(firstClassTime) {
  if (!firstClassTime) return ''
  const d = new Date(String(firstClassTime).replace(' ', 'T'))
  if (isNaN(d.getTime())) return ''
  const m = d.getMonth() + 1
  const y = d.getFullYear()
  if (m >= 8) return y + '-' + (y + 1) + '学年第一学期'
  if (m === 1) return (y - 1) + '-' + y + '学年第一学期'
  return (y - 1) + '-' + y + '学年第二学期'
}

/**
 * 下拉学期选项：从 TERM_YEARS_BACK 个学年量级前到当前学期按时间正序，末项固定「全部」。
 * @param {Date} [now] 可注入当前时间便于测试
 * @returns {string[]}
 */
function buildTermOptions(now) {
  const d = now || new Date()
  const m = d.getMonth() + 1
  let curSy = m >= 8 ? d.getFullYear() : d.getFullYear() - 1   // 当前学年起始年
  let curT = (m >= 8 || m === 1) ? 1 : 2                       // 当前学期号（1=第一学期）
  const opts = []
  // 先推理回最旧学期
  let sy = curSy, t = curT
  for (let i = 0; i < TERM_YEARS_BACK * 2; i++) {
    if (t === 1) { t = 2; sy -= 1 } else { t = 1 }
  }
  // 再从最旧学期正序生成到当前学期
  for (let i = 0; i <= TERM_YEARS_BACK * 2; i++) {
    opts.push(sy + '-' + (sy + 1) + '学年第' + (t === 1 ? '一' : '二') + '学期')
    if (t === 2) { t = 1; sy += 1 } else { t = 2 }
  }
  opts.push('全部')
  return opts
}

module.exports = { TERM_YEARS_BACK, termOf, buildTermOptions }
