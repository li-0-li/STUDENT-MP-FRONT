// 题目选项解析统一（2026-12-13，报告 D21）
//
// 背景：analytics.js / live-quiz-answer.js / live-quiz-detail.js 各写一份 parseOptions，
// 其中两份是逐字符重复，三份都用空 catch 吞掉 JSON 异常（无法区分「无选项」与「格式坏」）。
// 现统一到本文件：解析失败输出告警并降级为空数组，业务表现不变。

const JUDGE_OPTIONS = [{ key: '正确', text: '正确' }, { key: '错误', text: '错误' }]

/**
 * 选项解析。
 * @param {string|Array} raw 后端 question.options（JSON 字符串或已解析数组；填空/简答为 null）
 * @param {string} [qType] 题型；judge 返回固定的「正确/错误」两项
 * @returns {Array} 统一为数组，绝不返回 null
 */
function parseOptions(raw, qType) {
  if (qType === 'judge') return JUDGE_OPTIONS.map((o) => ({ key: o.key, text: o.text }))
  if (!raw) return []
  let arr = raw
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw)
    } catch (e) {
      console.warn('[parseOptions] options JSON 解析失败，降级为空数组:', raw)
      arr = []
    }
  }
  return Array.isArray(arr) ? arr : []
}

module.exports = { JUDGE_OPTIONS, parseOptions }
