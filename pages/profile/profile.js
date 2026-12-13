// 我的 —— 原型：ui-prototype/mp/app-profile.html（tabBar 页）
// 功能入口按文档 7.15：我的学情、我的课程、实名认证、设置、客服
// 接入：api.user.me（表 2-14 当前用户信息）；学习统计取自
//   api.course.listMine（表 3-1 已选课程数）+ api.homework.list（表 3-5 已交作业/平均分）
const api = require('../../utils/api')
// 2026-12-13 D19：头像规则改用 utils/format；本页允许任意相对路径（relativeAny），与原行为一致
const { avatarUrl: avatarUrlBase } = require('../../utils/format')
function avatarUrl(u) { return avatarUrlBase(u, { relativeAny: true }) }

Page({
  data: {
    loading: true,
    user: {
      name: '',
      avatarUrl: ''
    },
    stats: [
      { num: '-', label: '已选课程' },
      { num: '-', label: '平均分' },
      { num: '-', label: '已交作业' }
    ],
    // 学习入口（2026-11-11 改版：移除「我的课程」入口，课程走底部 tabBar；2026-11-25 移除「添加课程」入口，加课入口保留在「课程」页顶部）
    studyEntries: [
      { key: 'courses', icon: '📚', label: '课程' },
      { key: 'ai', icon: '✨', label: 'AI 答疑' },
      { key: 'analytics', icon: '📊', label: '我的学情' }
    ],
    // 通用入口（2026-11-11 改版：移除「实名认证」入口）
    generalEntries: [
      { key: 'settings', icon: '⚙️', label: '设置' }
    ]
  },

  onShow() {
    this.loadMe()
    this.loadStats()
  },

  // 当前用户信息（表 2-14：name/userNo/className/avatar 等；
  //   后端仅返回 majorId/schoolId，无专业/学校名称，故不展示）
  async loadMe() {
    this.setData({ loading: true })
    try {
      const u = await api.user.me()
      const name = u.nickName || u.name || u.username || ''
      this.setData({
        loading: false,
        user: {
          name,
          avatarUrl: avatarUrl(u.avatar)
        }
      })
    } catch (e) {
      // request 层已 toast
      this.setData({ loading: false })
    }
  },

  // 学习统计：已选课程（表 3-1 total）；已交作业 / 平均分（表 3-5 我的提交状态与得分）
  async loadStats() {
    try {
      const courses = await api.course.listMine({ page: 1, pageSize: 1 })
      const hw = await api.homework.list({ page: 1, pageSize: 100 })
      const hwList = (hw && hw.list) || []
      // 2026-12-13 D32：与首页待办口径一致（home.js「st 非空且非 draft/returned 才算已提交」），
      // 原 filter(it => it.myStatus) 把草稿与被退回也算作「已交」，数字偏大；
      // 分数可能是字符串，统一 Number 归一化后再参与平均分
      const NOT_SUBMITTED = { draft: 1, returned: 1 }
      const submitted = hwList.filter(function (it) {
        const s = it.myStatus != null ? String(it.myStatus).toLowerCase() : ''
        return s && !NOT_SUBMITTED[s]
      })
      const scores = submitted.map(function (it) { return it.myScore })
        .filter(function (s) { return s != null && s !== '' && !isNaN(Number(s)) })
        .map(function (s) { return Number(s) })
      const avg = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b }, 0) / scores.length) : 0
      this.setData({
        stats: [
          { num: (courses && courses.total) || 0, label: '已选课程' },
          { num: avg, label: '平均分' },
          { num: submitted.length, label: '已交作业' }
        ]
      })
    } catch (e) {
      // request 层已 toast，统计保持占位
    }
  },

  // 头像卡片 → 个人信息页（2026-11-11 新增）
  goUserInfo() {
    wx.navigateTo({ url: '/pages/user-info/user-info' })
  },

  // 功能入口跳转
  goEntry(e) {
    const key = e.currentTarget.dataset.key
    const urls = {
      courses: '/pages/courses/courses',
      ai: '/pages/ai/ai',
      analytics: '/pages/analytics/analytics',
      settings: '/pages/settings/settings'
    }
    if (urls[key]) wx.navigateTo({ url: urls[key] })
  }
})
