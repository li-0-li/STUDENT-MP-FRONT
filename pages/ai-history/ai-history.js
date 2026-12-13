// AI 答疑 · 历史会话（缺口补位功能，2026-10-29）
// 接入：
//   api.ai.qaSessions        —— GET /api/v1/qa/sessions?courseId=（按 session_id 聚合，最近在前）
//   api.ai.qaSessionMessages —— GET /api/v1/qa/sessions/{sessionId}/messages?courseId=（正序问答对）
//   api.ai.qaSessionDelete   —— DELETE /api/v1/qa/sessions/{sessionId}?courseId=（删除整条会话）
// 交互：会话列表 → 点击某条会话跳回 AI 答疑页，载入该会话问答并可继续对话（2026-12-09 改为续聊）。
// 注意：接口出参为下划线风格（first_question / qa_count / last_time / hit_knowledge）。
const api = require('../../utils/api')
const { safeDecode } = require('../../utils/url')

/** ISO 时间 → 「MM-DD HH:mm」 */
function fmtTime(s) {
  return s ? String(s).replace('T', ' ').slice(5, 16) : ''
}

Page({
  data: {
    courseName: '',
    sessions: [],      // [{sessionId, firstQuestion, qaCount, lastTime}]
    loading: true
  },

  onLoad(options) {
    const o = options || {}
    this.courseId = Number(o.courseId || 0) || null
    const courseName = safeDecode(o.courseName)
    this.setData({ courseName })
    if (courseName) {
      wx.setNavigationBarTitle({ title: courseName + ' · 历史会话' })
    }
    this.loadSessions()
  },

  // 会话列表
  async loadSessions() {
    if (!this.courseId) {
      this.setData({ loading: false })
      return
    }
    this.setData({ loading: true })
    try {
      const rows = await api.ai.qaSessions(this.courseId)
      const list = (Array.isArray(rows) ? rows : []).map((it) => ({
        sessionId: String(it.session_id || ''),
        firstQuestion: it.first_question || '（无标题）',
        qaCount: it.qa_count || 0,
        lastTime: fmtTime(it.last_time)
      }))
      this.setData({ sessions: list, loading: false })
    } catch (e) {
      // request 层已 toast
      this.setData({ loading: false })
    }
  },

  // 点击会话：跳回 AI 答疑页，载入该会话问答并继续对话
  openSession(e) {
    const sessionId = e.currentTarget.dataset.id
    if (!sessionId) return
    wx.navigateTo({
      url: '/pages/ai/ai?sessionId=' + encodeURIComponent(sessionId)
        + '&courseId=' + this.courseId
        + '&courseName=' + encodeURIComponent(this.data.courseName || '')
    })
  },

  // 删除一条会话（列表卡片触发；catchtap 防止冒泡到 openSession）
  deleteSession(e) {
    const sessionId = e.currentTarget.dataset.id
    if (!sessionId) return
    wx.showModal({
      title: '删除会话',
      content: '删除后该会话的全部问答记录不可恢复，确定删除吗？',
      confirmColor: '#e11d48',
      success: (res) => {
        if (!res.confirm) return
        api.ai.qaSessionDelete(sessionId, this.courseId)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.loadSessions()
          })
          .catch(() => {
            // request 层已 toast
          })
      }
    })
  }
})
