// 小程序入口（2026-12-14 双端合并：学生端主包 + teacher/ 分包共用本入口）
const { getToken } = require('./utils/auth')
const { BASE_URL } = require('./utils/config')

// 2026-12-13（报告 D23/D34）：原先散在代码里的轮询周期与角标上限提为具名常量
const BADGE_POLL_MS = 3000     // 全局未读角标轮询周期
const BADGE_INDEX = 2          // tabBar 中「消息」页下标
const BADGE_MAX = 99           // 角标数字上限（超出显示 99+）

App({
  globalData: {
    role: 'student',
    userInfo: null,
    systemInfo: null
  },

  onLaunch() {
    try {
      this.globalData.systemInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    } catch (e) {
      // 基础库版本过低时忽略
      console.warn('[app] 获取窗口信息失败，忽略:', e && e.message)
    }
    // 2026-12-14：这里不做自动分流。冷启动固定停在登录页（pages[0]），
    // 由登录页 onLoad 清理上一次的教师端会话 —— 与学生端行为一致：
    // 「重新进入小程序」必须重新登录，不会自动跳回上次那个端。
    // 2026-11-16 全局未读角标轮询：定时拉未读数刷新消息 tab 角标
    // （此前角标只在切到消息页时刷新，停留其他页时收到新消息不亮）
    this.startBadgePolling()
  },

  // 2026-12-13（报告 D34）：切后台暂停轮询、回前台恢复，避免后台长期空转占用后端连接
  onShow() {
    if (this._badgePaused) {
      this._badgePaused = false
      this.startBadgePolling()
    }
  },

  onHide() {
    this.stopBadgePolling()
  },

  stopBadgePolling() {
    if (this._badgeTimer) {
      clearInterval(this._badgeTimer)
      this._badgeTimer = null
    }
    this._badgePaused = true
  },

  /**
   * 统一角标写入（2026-12-13 报告 D34）。
   * 原先是「全局轮询」与「消息页 refreshBadge」两个写入源各自调 wx.setTabBarBadge/removeTabBarBadge，
   * 数值相同时也会重复调用、并发时互相覆盖。现集中到本方法，用 _badgeLast 去重。
   * @param {number} n 未读总数
   */
  applyBadge(n) {
    const v = Number(n) || 0
    if (v === this._badgeLast) return
    this._badgeLast = v
    if (v > 0) {
      wx.setTabBarBadge({ index: BADGE_INDEX, text: v > BADGE_MAX ? BADGE_MAX + '+' : String(v), fail: function () {} })
    } else {
      wx.removeTabBarBadge({ index: BADGE_INDEX, fail: function () {} })
    }
  },

  /** 全局未读角标轮询：未登录自动跳过；数值无变化时跳过重复的角标 API 调用；接口失败静默 */
  startBadgePolling() {
    if (this._badgeTimer) return
    // 复用已有水位：避免每条轮询线程重启后立刻重复写一次角标
    if (typeof this._badgeLast !== 'number') this._badgeLast = -1
    this._badgeTimer = setInterval(() => {
      try {
        if (!getToken()) {
          // 未登录/已登出：清角标（仅状态切换时调一次 API）
          this.applyBadge(0)
          return
        }
        wx.request({
          // BASE_URL 已含 /api 前缀（config.js），此处只需拼 /v1/...（2026-11-26 修复：原拼 /api/v1 双前缀 404，角标轮询从未生效）
          url: BASE_URL + '/v1/notifications/unread-count',
          header: { Authorization: 'Bearer ' + getToken() },
          success: (res) => {
            const body = res.data || {}
            this.applyBadge(body.code === 0 ? Number(body.data) || 0 : 0)
          },
          fail: (err) => {
            // 弱网/后端未启动时静默继续轮询，仅留一条告警便于排查（报告 D18）
            console.warn('[app] 未读角标轮询失败:', err && err.errMsg)
          }
        })
      } catch (e) {
        // 轮询永不抛错，避免一次异常终止定时器（报告 D18：留日志）
        console.warn('[app] 未读角标轮询异常:', e && e.message)
      }
    }, BADGE_POLL_MS)
  }
})
