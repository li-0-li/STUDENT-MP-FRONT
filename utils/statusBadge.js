/**
 * 任务/作业/实验三页统一的状态标识映射（2026-12-03 用户确认）。
 * 单一事实源：statusText 文案 + badge 色变体在此收敛，三页 JS 只做状态归一化后调 of()。
 *
 * 输入 status 值域（大小写不敏感，兼容作业 myStatus 与实验 sub_status 两套口径）：
 *   null / '' / 'draft'            → 未提交（badge-warning）
 *   'returned'                     → 已退回 · 请重交（badge-error）
 *   'appealing'                    → 申诉处理中（badge-error）
 *   'submitted'/'queued'/'grading'/'manual' → 已提交 · 待批阅（badge-info）
 *   'finished'/'graded'            → 已批改（badge-success，带分时拼接分数）
 *   'ended'                        → 已结束（badge-error，页面判定出已结束后传入）
 */
function of(status, score) {
  const s = status != null ? String(status).toLowerCase() : ''
  switch (s) {
    case 'returned':
      return { statusText: '已退回 · 请重交', badge: 'badge-error' }
    case 'appealing':
      return { statusText: '申诉处理中', badge: 'badge-error' }
    case 'submitted':
    case 'queued':
    case 'grading':
    case 'manual':
      return { statusText: '已提交 · 待批阅', badge: 'badge-info' }
    case 'finished':
    case 'graded':
      return { statusText: score != null ? '已批改 ' + score : '已批改', badge: 'badge-success' }
    case 'ended':
      return { statusText: '已结束', badge: 'badge-error' }
    default:
      // 未提交（含 null/draft/未知值兜底：未知状态按待处理展示，不给错误承诺）
      return { statusText: '未提交', badge: 'badge-warning' }
  }
}

module.exports = { of }
