// 通知分组口径统一（2026-12-13，报告 D20）
//
// 背景：messages.js 与 course-notice.js 各有一份 noticeGroupKey，原注释写明
// 「两处必须保持一致，改一处记得同步另一处」。现集中到本文件，两页共用。
//
// 规则：biz_type 为课程类且带 biz_id → 课程组（key=biz_id）；其余归「系统」组（key=0）。

const COURSE_BIZ = ['course', 'course_announce', 'announce']

/**
 * 通知分组键。
 * @param {object} n 通知对象（含 biz_type / biz_id）
 * @returns {number} 课程 id，或 0 表示「系统」组
 */
function noticeGroupKey(n) {
  if (!n) return 0
  return (COURSE_BIZ.indexOf(n.biz_type) >= 0 && n.biz_id) ? Number(n.biz_id) : 0
}

module.exports = { COURSE_BIZ, noticeGroupKey }
