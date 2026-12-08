// 课程设计（大作业）列表 —— 对接教师端 /api/v1/teacher/course-designs/** 的学生侧接口
// api.courseDesign.list —— GET /api/v1/course-designs（本人已选课程 + 已发布）
// 与作业列表隔离：课程设计 paper 是 JSON 对象、提交只走教师人工评分，不进 AI 批改链路。
const api = require('../../utils/api')
const statusBadge = require('../../utils/statusBadge')

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '未提交' },
  { key: 'ungraded', label: '待批改' },
  { key: 'graded', label: '已批改' }
]

const EMPTY = {
  all: '暂无课程设计任务',
  pending: '暂无待提交的课程设计',
  ungraded: '暂无待批改的课程设计',
  graded: '暂无已批改的课程设计'
}

function groupOf(status) {
  if (status == null || status === 'not_submitted' || status === 'draft' || status === 'returned') return 'pending'
  if (status === 'submitted' || status === 'queued' || status === 'grading' || status === 'manual' || status === 'appealing') return 'ungraded'
  if (status === 'finished' || status === 'graded') return 'graded'
  return 'pending'
}

function remainTip(deadline) {
  if (!deadline) return { extra: '', extraWarn: false }
  const t = new Date(String(deadline).replace(/-/g, '/'))
  if (isNaN(t.getTime())) return { extra: '', extraWarn: false }
  const ms = t.getTime() - Date.now()
  if (ms <= 0) return { extra: '已截止', extraWarn: true }
  const h = Math.floor(ms / 3600000)
  const d = Math.floor(h / 24)
  return {
    extra: d > 0 ? '剩余 ' + d + ' 天 ' + (h % 24) + ' 小时' : '剩余 ' + h + ' 小时',
    extraWarn: ms < 48 * 3600000
  }
}

function mapDesign(it) {
  const st = statusBadge.of(it.myStatus, it.score)
  const tip = remainTip(it.deadline)
  return {
    id: 'cd-' + it.designId,
    designId: it.designId,
    courseId: it.courseId,
    title: it.title || '未命名课程设计',
    courseName: it.courseName || '',
    meta: '截止 ' + (it.deadline || '—') + ' · 满分 ' + (it.totalScore || 100),
    statusText: it.myStatus === 'returned' ? '已退回' : st.statusText,
    badge: it.myStatus === 'returned' ? 'badge-error' : st.badge,
    group: groupOf(it.myStatus),
    score: it.score,
    extra: tip.extra,
    extraWarn: tip.extraWarn,
    url: '/pages/course-design-detail/course-design-detail?designId=' + it.designId
  }
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'all',
    list: [],
    all: [],
    loading: true,
    emptyText: EMPTY.all,
    courseOptions: [{ id: null, name: '全部课程' }],
    courseIndex: 0
  },

  onLoad() {
    this.loadCourses()
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(function () { wx.stopPullDownRefresh() })
  },

  async loadCourses() {
    try {
      const res = await api.course.listMine()
      const list = (res && (res.list || res)) || []
      this.setData({
        courseOptions: [{ id: null, name: '全部课程' }].concat(
          list.map(function (c) {
            return { id: c.courseId || c.course_id, name: c.courseName || c.course_name || '未命名课程' }
          })
        )
      })
    } catch (e) { /* 课程筛选失败不阻塞列表 */ }
  },

  async load() {
    this.setData({ loading: true })
    try {
      const res = await api.courseDesign.list({ page: 1, pageSize: 200 })
      const rows = ((res && res.list) || []).map(mapDesign)
      this.setData({ all: rows, loading: false })
      this.applyFilter()
    } catch (e) {
      this.setData({ loading: false, all: [], list: [] })
    }
  },

  onCourseChange(e) {
    const idx = Number(e.detail.value)
    this.setData({ courseIndex: idx })
    this.load()
  },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key })
    this.applyFilter()
  },

  applyFilter() {
    const courseId = this.data.courseOptions[this.data.courseIndex].id
    let rows = this.data.all || []
    if (courseId != null) {
      rows = rows.filter(function (it) { return it.courseId === courseId })
    }
    const tab = this.data.activeTab
    if (tab !== 'all') rows = rows.filter(function (it) { return it.group === tab })
    this.setData({ list: rows, emptyText: EMPTY[tab] })
  },

  goDetail(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.url })
  }
})
