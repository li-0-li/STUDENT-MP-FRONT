// 教师端自绘底栏（2026-12-14 双端合并）
//
// 为什么必须自绘：微信小程序只有一个原生 tabBar，且 tabBar 页面必须在主包。
// 合并后主包 tabBar 归学生端（首页/课表/消息/我的），教师端 4 个入口页只能作为
// 分包普通页存在，因此底栏由本组件绘制、用 reLaunch 切换。
//
// 组件放主包是刻意的：分包可以引用主包组件，而主包不能引用分包资源。
Component({
  properties: {
    /** 当前高亮项：home | schedule | message | mine */
    active: { type: String, value: 'home' }
  },

  data: {
    items: [
      { key: 'home', text: '首页', url: '/teacher/pages/index' },
      { key: 'schedule', text: '课表', url: '/teacher/pages/work/t-schedule' },
      { key: 'message', text: '消息', url: '/teacher/pages/mine/messages/index' },
      { key: 'mine', text: '我的', url: '/teacher/pages/mine/index' }
    ]
  },

  methods: {
    onTap(e) {
      const { url, key } = e.currentTarget.dataset
      if (!url || key === this.data.active) return
      wx.reLaunch({
        url,
        fail: (err) => {
          console.warn('[t-tabbar] 切换失败:', url, err && err.errMsg)
          wx.showToast({ title: '页面打开失败', icon: 'none' })
        }
      })
    }
  }
})
