// 课程通告子页 —— 从「消息通知」页课程文件夹点进（onLoad 传 groupId + title）
// 展示该课程（或「系统通知」组）下的全部公告；分组判定与 messages 页 noticeGroupKey 完全一致。
// 接入：messageApi.notifications（表 2-13）/ markRead（表 2-17）/ remove（长按删除，软删仅本人）
const api = require('../../utils/api')
const { safeDecode } = require('../../utils/url')

// 2026-12-13 D19/D20：列表时间与通知分组不再本页私有实现，统一走 utils 口径
//   （原 pad + fmtListTime 是 messages 页的逐字副本，noticeGroupKey 亦同）
const { formatMessageTime } = require('../../utils/date-format')
const { noticeGroupKey } = require('../../utils/notice')

Page({
  data: {
    loading: true,
    items: []
  },

  onLoad(options) {
    this.groupId = Number(options.groupId || 0)
    const title = safeDecode(options.title) || '通告'
    wx.setNavigationBarTitle({ title: title + ' · 通告', fail: function () {} })
  },

  onShow() { this.load() },

  // 拉全量通知后按分组 key 过滤出本组（两页同源同口径）
  async load() {
    this.setData({ loading: true })
    try {
      const list = await api.message.notifications()
      const gid = this.groupId
      const items = (list || [])
        .filter(function (n) { return noticeGroupKey(n) === gid })
        .map(function (n) {
          return {
            id: n.notice_id,
            title: n.title || '通知',
            text: n.content || '',
            time: formatMessageTime(n.create_time),
            unread: !n.is_read,
            // 群聊邀请（2026-11-24）：biz_type=group_invite，biz_id=inviteId，
            // 点击弹出「同意 / 拒绝」处理（其余通知维持详情弹窗）
            bizType: n.biz_type || '',
            bizId: n.biz_id || null
          }
        })
      this.setData({ items })
    } catch (e) {
      // request 层已 toast
      console.warn('[course-notice] 通告加载失败:', e && e.message)
    }
    this.setData({ loading: false })
  },

  // 点击查看详情；未读则标记已读（表 2-17），返回上一页时红点自动刷新
  // 群聊邀请（2026-11-24）：弹「同意 / 拒绝」，同意后入群并跳进该群聊
  openNotice(e) {
    const idx = e.currentTarget.dataset.idx
    const n = this.data.items[idx]
    if (!n) return
    if (n.unread) {
      // 2026-12-13 D28：乐观置已读，接口失败回滚红点，避免本地已读而服务端未读
      const that = this
      this.setData({ ['items[' + idx + '].unread']: false })
      api.message.markRead({ noticeIds: [n.id] }).catch(function (e) {
        console.warn('[course-notice] 标记已读失败，回滚红点:', e && e.message)
        that.setData({ ['items[' + idx + '].unread']: true })
      })
    }
    if (n.bizType === 'group_invite' && n.bizId) {
      this.handleInvite(n)
      return
    }
    wx.showModal({
      title: n.title,
      content: ((n.text || '') + (n.time ? '\n\n' + n.time : '')) || '（无正文）',
      showCancel: false
    })
  },

  // 群聊邀请处理：同意 → 入群并跳进群聊；拒绝 → 仅置 declined（不通知邀请人，用户口径）
  handleInvite(n) {
    wx.showModal({
      title: '群聊邀请',
      content: (n.text || '') + '\n\n同意后将加入该群聊。',
      confirmText: '同意',
      cancelText: '拒绝',
      success(res) {
        if (res.confirm) {
          api.message.inviteAccept(n.bizId).then(function (r) {
            wx.showToast({ title: (r && r.message) || '已加入群聊', icon: 'success' })
            const convId = r && r.conversationId
            // 回消息页并打开该群聊（conversationId 来自 accept 返回）
            setTimeout(function () {
              wx.navigateBack({
                complete: function () {
                  const pages = getCurrentPages()
                  const page = pages[pages.length - 1]
                  if (page && page.openChatAfterLoad && convId) {
                    page.openChatAfterLoad(convId, '')
                  }
                }
              })
            }, 800)
          }).catch(function (e) { console.warn('[course-notice] 群邀请操作失败:', e && e.message) })
        } else if (res.cancel) {
          api.message.inviteDecline(n.bizId).then(function () {
            wx.showToast({ title: '已拒绝邀请', icon: 'none' })
          }).catch(function (e) { console.warn('[course-notice] 群邀请操作失败:', e && e.message) })
        }
      }
    })
  },

  // 长按删除（软删，仅本人）；删完返回上一页文件夹列表自动刷新
  deleteNotice(e) {
    const idx = e.currentTarget.dataset.idx
    const n = this.data.items[idx]
    if (!n) return
    const that = this
    wx.showModal({
      title: '删除通知',
      content: '确定删除「' + n.title + '」吗？',
      success(res) {
        if (res.confirm) that.doDelete(n.id)
      }
    })
  },

  async doDelete(id) {
    try {
      await api.message.remove({ targetType: 'notice', targetIds: [id] })
      this.setData({ items: this.data.items.filter(function (x) { return x.id !== id }) })
    } catch (e) {
      // request 层已 toast
    }
  }
})
