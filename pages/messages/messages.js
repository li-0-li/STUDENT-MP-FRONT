// 消息通知 —— 原型：ui-prototype/mp/app-messages.html（UI 设计文档 7.14）
// 聚合「系统通知 + 师生会话」两类：顶部 通知/会话 切换 tab
// 接入：messageApi.notifications（表 2-13 通知列表）/ conversations（表 2-10 会话列表）
//   / messages（表 2-12 消息记录，倒序返回，拉取即清本人未读）
//   / send（表 2-11 发送消息）/ markRead（表 2-17 通知已读）/ unreadCount（tabBar 角标）
//   / create（新增一对一会话，右下角 +）/ remove（删除通知 / 会话，长按触发）
const api = require('../../utils/api')
// 2026-12-13 D19：absUrl / fmtBytes / avatarUrl 原为本文件私有实现，已抽取到 utils/format 与其它页共用
const { absUrl, fmtBytes, avatarUrl } = require('../../utils/format')
const { noticeGroupKey } = require('../../utils/notice')
const fileNames = require('../../utils/file-names')   // 2026-12-13：附件真名映射 + nicePath（原为本页私有 ensureNicePath）
const { formatMessageTime, formatBubbleTime, formatDayLabel, dayKey, nowHM } = require('../../utils/date-format')

// 会话头像配色（按列表顺序循环）
const COLORS = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0369a1']

// 性别文案（与 pages/user-info/user-info.js 同口径：sys_user.sex 0男/1女/2未知）
function sexText(sex) {
  if (sex === '0' || sex === 0) return '男'
  if (sex === '1' || sex === 1) return '女'
  return '未设置'
}

// 2026-12-11 时间展示统一走 utils/date-format：
// 会话列表末条用 formatMessageTime（4级相对时间）；消息气泡用 formatBubbleTime
// （今天/昨天/未来显示时:分，超过一天隐藏），日期信息统一由 formatDayLabel/dayKey
// 生成的日期分隔线呈现，界面简洁一致。

// 期3修订：图库/拍摄没有原始文件名，构造 IMG_/VIDEO_ + 时间戳 + 保留扩展名
function buildMediaName(msgType, filePath) {
  const ext = (String(filePath).match(/\.(\w+)$/) || [])[0] || (msgType === 'video' ? '.mp4' : '.jpg')
  return (msgType === 'video' ? 'VIDEO_' : 'IMG_') + Date.now() + ext
}

// 期3修订：wx.uploadFile 把 filePath 的 basename 当 multipart 文件名，而临时文件是随机串
// （用户上传后文件名显示为乱码随机串的根因）——先复制到 USER_DATA_PATH/<展示名> 再上传。
// 2026-12-13：实现已抽到 utils/file-names.nicePath，与实验/作业附件打开文档共用。

// 消息记录（表 2-12 兼容层 snake_case）→ 聊天气泡视图模型（期3：type/url/name/recalled）

function mapMsg(m, myUserId) {
  return {
    id: m.message_id,
    from: m.sender_id === myUserId ? 'me' : 'them',
    senderId: m.sender_id,
    avatarUrl: avatarUrl(m.sender_avatar),
    senderName: m.sender_name || '',
    senderInitial: (m.sender_name || '友').slice(0, 1),
    type: m.msg_type || 'text',
    text: m.content || '',
    time: formatBubbleTime(m.send_time),
    rawTime: m.send_time || null,
    dayLabel: '',
    url: absUrl(m.file_url),
    name: m.file_name || '',
    size: fmtBytes(m.file_size),
    recalled: !!(m.is_recalled)
  }
}

// 日期分隔线：按自然日从上到下遍历，跨日的第一条消息打上 dayLabel。
// 无效时间（rawTime 解析失败）不插线，也不影响相邻消息的跨日判定。
function refreshDayLabels(msgs) {
  let prev = ''
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]
    const key = dayKey(m.rawTime)
    if (key && key !== prev) {
      m.dayLabel = formatDayLabel(m.rawTime)
      prev = key
    } else {
      m.dayLabel = ''
    }
  }
  return msgs
}

// 会话条目（表 2-10）→ 列表展示字段；conv_type=notice 的系统会话由「通知」tab 覆盖
function mapConv(c, idx) {
  const type = c.conv_type
  // 2026-11-12 修复：私聊显示对方姓名（后端 other_name = 对方 display_name/昵称/账号），
  // 群聊显示群名；都不存在才回落「会话」。
  // 2026-11-18 解散口径：解散群保留在列表，群聊优先用 title_display（[已解散] 前缀）
  const name = type === 'direct'
    ? (c.other_name || c.title || '会话')
    : (c.title_display || c.title || '会话')
  // direct=私聊 / group=学生自建群（期2）/ course_group=教师建的课程群
  const sub = type === 'direct' ? '私聊'
    : type === 'group' ? '群聊'
    : type === 'course_group' ? ((c.class_name ? c.class_name + ' · ' : '') + '课程群聊')
    : '会话'
  // 会话列表头像（2026-11-13 私聊对方头像；2026-11-16 群聊/课程群用会话头像，无则回退首字）
  const av = avatarUrl(type === 'direct' ? c.other_avatar : c.avatar)
  return {
    id: c.conversation_id,
    type,
    avatarUrl: av,
    name,
    sub,
    color: COLORS[idx % COLORS.length],
    time: formatMessageTime(c.last_message_time),
    unread: c.unread_count || 0,
    pinned: !!(c.is_pinned),
    muted: !!(c.is_muted),
    initial: name.slice(0, 1),
    last: c.last_message || '',
    // course_id 透传（2026-11-24 bug修复）：群聊邀请（members 页 goInvite）需要该群所属课程，此前丢字段导致恒报「该群暂不支持邀请」
    course_id: c.course_id || null
  }
}


Page({
  // 空操作：wxml 弹层卡片 catchtap 阻止冒泡到遮罩，避免点击卡片内容误关闭弹层
  noop() {},
  data: {
    tab: 'notice',     // notice=系统通知 / chat=师生会话
    loading: true,
    notices: [],
    chats: [],
    // 顶部 pill 红点（2026-11-24）：通知=通知列表未读总和；会话=会话未读总和（tabbar=两者合计）
    noticeUnread: 0,
    chatUnread: 0,
    // 聊天详情（页内浮层，表 2-11/2-12）
    chatOpen: false,
    chat: {},
    chatInput: '',
    chatScrollInto: '',
    // D12 会话实时同步（2026-12-13）：轮询降级时显示「新消息」手动刷新条
    chatNewTip: false
  },

  onShow() { this.loadAll() },

  // D12：页面隐藏/卸载时停轮询，避免后台空转与卸载后 setData
  onHide() { this.stopPolling() },
  onUnload() { this.stopPolling() },

  async loadAll() {
    this.setData({ loading: true })
    // 先取本人 ID（会话 directKey 判别对方要用）
    await this.loadMe()
    await Promise.all([this.loadNotices(), this.loadChats()])
    this.setData({ loading: false })
    this.refreshBadge()
  },

  // 当前用户 ID（表 2-14），用于区分聊天记录里自己/对方的消息
  async loadMe() {
    try {
      const u = await api.user.me()
      this.myUserId = u && u.userId
    } catch (e) {
      // request 层已 toast（D18：留日志，便于区分「接口失败」与「无数据」）
      console.warn('[messages] 本人信息加载失败，自己/对方气泡判别可能退化:', e && e.message)
    }
  },

  // 课程列表（表 3-1）：教师映射与课程名映射原先各自调一次 listMine，
  // 2026-12-13（报告 D27）合并为同一个 in-flight Promise，页面生命周期内只发一次
  ensureCourseList() {
    if (!this._courseListPromise) {
      this._courseListPromise = api.course.listMine({ page: 1, pageSize: 100 })
        .then(function (res) { return (res && res.list) || [] })
        .catch((e) => {
          console.warn('[messages] 课程列表加载失败，降级为空:', e && e.message)
          return []
        })
    }
    return this._courseListPromise
  },

  // 教师通讯录（teacherId → 姓名）：表 3-1 列表给姓名、表 3-2 详情给 ID。
  // 懒加载 + 会话级缓存：会话补名与「+」联系人选择共用
  async ensureTeacherMap() {
    if (this.teacherMap) return this.teacherMap
    try {
      const courses = await this.ensureCourseList()
      const details = await Promise.all(
        courses.map(function (c) { return api.course.detail(c.courseId).catch(function () { return null }) })
      )
      const map = {}
      courses.forEach(function (c, i) {
        const d = details[i]
        const id = d && d.course && d.course.teacherId
        if (id) map[id] = c.teacherName || (d.course.teacherName || '教师 ' + id)
      })
      this.teacherMap = map
    } catch (e) {
      console.warn('[messages] 教师映射构建失败，降级为空:', e && e.message)
      this.teacherMap = {}
    }
    return this.teacherMap
  },

  // 私聊会话对方 userId：directKey 形如 "1001_1002"（双方 ID），取不是自己的那端；
  // 本人 ID 未知时用 created_by（创建者）判别
  peerIdOf(c) {
    const ids = String(c.direct_key || '').split('_').filter(function (x) { return x })
    if (!ids.length) return null
    if (this.myUserId != null) return Number(ids[0] == this.myUserId ? ids[1] : ids[0])
    if (c.created_by != null) return Number(ids[0] == c.created_by ? ids[1] : ids[0])
    return null
  },

  // 课程名映射（courseId → 课程名）：通知分组用，懒加载 + 缓存
  async ensureCourseMap() {
    if (this.courseMap) return this.courseMap
    try {
      const list = await this.ensureCourseList()
      const map = {}
      list.forEach(function (c) { map[c.courseId] = c.courseName || ('课程 ' + c.courseId) })
      this.courseMap = map
    } catch (e) {
      console.warn('[messages] 课程名映射构建失败，降级为空:', e && e.message)
      this.courseMap = {}
    }
    return this.courseMap
  },

  // 通知列表（表 2-13）→ 按课程分组为「文件夹」（biz_type/biz_id 关联课程；非课程通知归「系统」组）
  // 文件夹只带组标识/标题/未读标记，条目详情由 course-notice 子页展示（两处分组判定保持一致）
  async loadNotices() {
    try {
      const list = await api.message.notifications()
      const cmap = await this.ensureCourseMap()
      // groupId=0 为「系统通知」组；课程组按最近通知时间排序在前
      // unread 为未读「数量」（★ 2026-11-19 红点角标显数）：0 不显示，>0 红点内显示数字
      const groups = { 0: { title: '系统通知', unread: 0, time: '', count: 0 } }
      const order = []
      ;(list || []).forEach(function (n) {
        const gid = noticeGroupKey(n)
        if (!groups[gid]) {
          groups[gid] = { title: cmap[gid] || '课程 ' + gid, unread: 0, time: n.create_time, count: 0 }
          order.push(gid)
        }
        groups[gid].count++
        if (!n.is_read) groups[gid].unread++
      })
      order.sort((a, b) => String(groups[b].time || '').localeCompare(String(groups[a].time || '')))
      const orderKeys = order.filter((g) => g !== 0)
      if (groups[0].count) orderKeys.push(0)
      // 每个文件夹带真实分组 key（gid），跳转子页时作为过滤条件
      const sections = orderKeys.map(function (g) {
        return { id: g, gid: g, title: groups[g].title, unread: groups[g].unread }
      })
      // 顶部「通知」pill 红点（2026-11-24）：全部分组未读之和
      const noticeUnread = sections.reduce((t, s) => t + s.unread, 0)
      this.setData({ notices: sections, noticeUnread })
    } catch (e) {
      // request 层已 toast
    }
  },

  // 点击课程文件夹 → 跳转该课程通告子页（系统通知组同理）
  openFolder(e) {
    const idx = e.currentTarget.dataset.idx
    const s = this.data.notices[idx]
    if (!s) return
    // groupId 用分组时的真实 key（存回 s.gid）
    wx.navigateTo({
      url: '/pages/messages/course-notice?groupId=' + s.gid + '&title=' + encodeURIComponent(s.title)
    })
  },

  async loadChats() {
    try {
      const list = await api.message.conversations()
      // M-E 会话列表对私聊不返回标题（title=null）：从 directKey 解析对方 ID，
      // 用「我学的课」的教师通讯录补名，避免整列会话都显示兜底名「会话」
      const noTitle = (list || []).filter(function (c) { return c.conv_type === 'direct' && !c.title })
      if (noTitle.length) {
        const tmap = await this.ensureTeacherMap()
        const that = this
        noTitle.forEach(function (c) {
          const peer = that.peerIdOf(c)
          if (peer != null && tmap[peer]) c.title = tmap[peer]
        })
      }
      const chats = (list || [])
        .filter(function (c) { return c.conv_type !== 'notice' })
        .map(mapConv)
      // 顶部「会话」pill 红点（2026-11-24）：会话列表未读数总和
      const chatUnread = chats.reduce((t, c) => t + (c.unread || 0), 0)
      this.setData({ chats, chatUnread })
    } catch (e) {
      // request 层已 toast
    }
  },

  // 未读汇总（通知 + 会话）→ tabBar 角标
  // 头像加载失败兜底（2026-11-16）：URL 非空但 404/坏时 wx:else 不触发，binderror 切默认头像
  onConvAvError(e) {
    this.setData({ ['chats[' + e.currentTarget.dataset.idx + '].avFail']: true })
  },
  onMsgAvError(e) {
    this.setData({ ['chat.msgs[' + e.currentTarget.dataset.idx + '].avFail']: true })
  },
  onSpAvError() {
    this.setData({ 'senderProfile.avFail': true })
  },

  refreshBadge() {
    api.message.unreadCount().then((s) => {
      // 2026-11-16 修复：后端返回纯数字（Result<Long>），此前按 s.total 解析恒为 0，角标从不显示
      const n = typeof s === 'number' ? s : ((s && s.total) || 0)
      // 2026-12-13 D34：改走 app.applyBadge 统一写入（与全局轮询共用 _badgeLast 去重，避免双写源互相覆盖）
      const app = getApp()
      if (app && typeof app.applyBadge === 'function') {
        app.applyBadge(n)
        return
      }
      if (n > 0) {
        wx.setTabBarBadge({ index: 2, text: n > 99 ? '99+' : String(n), fail: function () {} })
      } else {
        wx.removeTabBarBadge({ index: 2, fail: function () {} })
      }
    }).catch((e) => {
      console.warn('[messages] 未读数刷新失败:', e && e.message)
    })
  },

  // 切换 通知 / 会话 tab
  selectTab(e) {
    this.setData({ tab: e.currentTarget.dataset.key })
  },

  // 会话：进入聊天详情（拉取即清本人未读）
  openChat(e) { this.openChatById(e.currentTarget.dataset.id) },

  async openChatById(id, nameOverride) {
    const idx = this.data.chats.findIndex(function (c) { return c.id === id })
    if (idx < 0) return
    const conv = this.data.chats[idx]
    // 会话列表 direct 会话标题常为空（显示「会话」），调用方可用 nameOverride 带入对方姓名
    const name = (conv.name && conv.name !== '会话' && conv.name) || nameOverride || conv.name
    this.setData({
      chatOpen: true,
      chat: { id, name, sub: conv.sub, type: conv.type, msgs: [] },
      chatInput: ''
    })
    // 2026-11-12：缓存我的头像（本地追加气泡显示用；接口拉取的历史消息自带 sender_avatar）
    const that0 = this
    api.user.me().then(function (me) {
      that0.myAvatar = avatarUrl(me.avatar)
      that0.myName = me.nickName || me.name || ''
    }).catch(function (e) {
      console.warn('[messages] 我的资料加载失败，发送气泡将不显示头像:', e && e.message)
    })
    // 聊天为全屏浮层：打开时隐藏 tabBar（本页是 tabBar 页），关闭时恢复
    wx.hideTabBar({ animation: false, fail: function () {} })
    // 打开会话即视为已读：条目清零 + 顶部「会话」pill 红点同步扣减（tabbar 由 app.js 轮询自动跟平）
    const prev = (this.data.chats[idx] && this.data.chats[idx].unread) || 0
    this.setData({
      ['chats[' + idx + '].unread']: 0,
      chatUnread: Math.max(0, this.data.chatUnread - prev)
    })
    // 标记会话已读（服务端清零未读数 + 记录已读位点）
    // 2026-12-13 D28：乐观清零失败要回滚，否则本地列表已读而服务端仍未读，两边长期不一致
    const thatRead = this
    api.message.read(id).catch(function (e) {
      console.warn('[messages] 标记已读失败，回滚本地未读:', e && e.message)
      if (!prev) return
      thatRead.setData({
        ['chats[' + idx + '].unread']: prev,
        chatUnread: thatRead.data.chatUnread + prev
      })
    })
    // 期3 状态复位：无更多历史标记清零（搜索已改为独立页面 chat-records）
    this.noMoreHistory = false
    try {
      const list = await api.message.messages(id)
      // 兼容层已返回最新一页正序（beforeId=MAX 模式），直接展示
      const that = this
      const msgs = refreshDayLabels((list || []).map(function (m) { return mapMsg(m, that.myUserId) }))
      this.setData({ 'chat.msgs': msgs, chatNewTip: false })
      this.scrollBottom()
      // D12：打开会话后启动增量轮询（切会话会先停旧轮询）
      this.startPolling(id)
    } catch (e) {
      // request 层已 toast，浮层保留（可重进会话重试）
      console.warn('[messages] 会话消息加载失败:', e && e.message)
    }
  },

  closeChat() {
    // D12：关闭会话停轮询
    this.stopPolling()
    this.setData({ chatOpen: false })
    // 恢复 tabBar（打开聊天浮层时隐藏过）
    wx.showTabBar({ animation: false, fail: function () {} })
  },

  // 建群/私聊完成后回本页打开新会话（contacts 页 backAndOpen 调用；
  // 先 loadAll 保证新会话进列表，再开浮层）
  async openChatAfterLoad(id, name) {
    if (!id) return
    await this.loadAll()
    this.openChatById(id, name)
  },

  // 聊天浮层标题点击（2026-12-08：顶部姓名可点）
  // 群聊/课程群 → 群成员页（原 openMembers 行为不变）；
  // 私聊 → 打开对方资料卡，效果与点消息气泡头像一致（showSenderProfile）。
  openChatHead() {
    const chat = this.data.chat || {}
    if (chat.type && chat.type !== 'direct') {
      this.openMembers()
      return
    }
    if (!chat.id) return
    const that = this
    api.message.members(chat.id).then(function (res) {
      const list = ((res && res.list) || [])
      // 私聊成员仅两人：排除自己即对方；兜底取第一条
      const m = list.find(function (x) { return x.userId !== that.myUserId }) || list[0]
      if (m) that.applySenderProfile(m)
    }).catch(function (e) { console.warn('[messages] 附带请求失败（不影响主流程）:', e && e.message) })
  },

  // 聊天浮层标题点击：群聊/课程群 → 群成员页；私聊/未知类型不响应
  // 2026-11-16：课程群（course_group）此前被 === 'group' 条件漏掉，无成员入口
  openMembers() {
    if (!this.data.chat.type || this.data.chat.type === 'direct') return
    const conv = (this.data.chats || []).find(function (c) { return c.id === this.data.chat.id }, this)
    const name = encodeURIComponent(this.data.chat.name || '')
    const avatar = encodeURIComponent((conv && conv.avatarUrl) || '')
    // courseId（2026-11-24）：邀请入群功能需要该群所属课程（列表条目带 course_id）
    const courseId = (conv && conv.course_id) || ''
    wx.navigateTo({ url: '/pages/messages/members?conversationId=' + this.data.chat.id + '&name=' + name + '&avatar=' + avatar + '&courseId=' + courseId })
  },

  // 聊天输入 / 发送（表 2-11，服务端返回 messageId + sendTime）
  onChatInput(e) { this.setData({ chatInput: e.detail.value }) },

  async sendChat() {
    const v = this.data.chatInput.trim()
    if (!v || this.sending) return
    this.sending = true
    try {
      const res = await api.message.send(this.data.chat.id, { msgType: 'text', content: v })
      const sendTime = (res && res.sendTime) || null
      const msgs = this.data.chat.msgs.concat([{
        id: res && res.messageId, from: 'me', type: 'text', text: v,
        avatarUrl: this.myAvatar || '', senderInitial: (this.myName || '我').slice(0, 1),
        time: formatBubbleTime(sendTime) || nowHM(), rawTime: sendTime, recalled: false
      }])
      this.setData({ 'chat.msgs': refreshDayLabels(msgs), chatInput: '' })
      this.scrollBottom()
    } catch (e) {
      // request 层已 toast，保留输入便于重试
    }
    this.sending = false
  },

  // 期3修订：输入栏「+」→ 发图片 / 发视频 / 发文件
  chatPlus() {
    const that = this
    wx.showActionSheet({
      itemList: ['发送图片', '发送视频', '发送文件'],
      success(res) {
        if (res.tapIndex === 0) that.pickImage()
        else if (res.tapIndex === 1) that.pickVideo()
        else if (res.tapIndex === 2) that.pickFile()
      }
    })
  },

  // 选本地视频 → 上传 → 发 video 消息（期3修订）
  pickVideo() {
    const that = this
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      success(res) {
        if (res.tempFiles && res.tempFiles.length) {
          const f = res.tempFiles[0]
          that.uploadAndSend('video', f.tempFilePath, f.size)
        }
      }
    })
  },

  // 选本地图片 → 上传 → 发 image 消息
  pickImage() {
    const that = this
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success(res) {
        if (res.tempFiles && res.tempFiles.length) that.uploadAndSend('image', res.tempFiles[0].tempFilePath, res.tempFiles[0].size)
      }
    })
  },

  // 选本地文件（小程序从聊天记录选文件）→ 上传 → 发 file 消息
  pickFile() {
    const that = this
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success(res) {
        if (res.tempFiles && res.tempFiles.length) {
          const f = res.tempFiles[0]
          that.uploadAndSend('file', f.path, f.size, f.name)
        }
      }
    })
  },

  // 上传（POST /files/upload）→ 发对应类型消息 → 追加气泡
  // 期3修订：文件名优先用本地原始名 nameOverride；无原始名（图库/拍摄）构造 IMG_/VIDEO_ 时间戳名
  async uploadAndSend(msgType, filePath, size, nameOverride) {
    if (this.sending) return
    this.sending = true
    wx.showLoading({ title: '发送中…', mask: true })
    try {
      const niceName = nameOverride || buildMediaName(msgType, filePath)
      // wx.uploadFile 用 basename 当 multipart 文件名，临时文件是随机串：
      // 先复制到用户目录的展示名路径，服务端才能存到真实文件名
      const upPath = await fileNames.nicePath(filePath, niceName)
      // 2026-12-13：同时上报 originalName，双保险（复制失败时服务端仍能拿到真名）
      const up = await api.message.uploadFile(upPath, niceName)
      // 2026-11-12 契约切 MinIO：上传响应带 objectKey 时组装稳定代理 URL 落库
      //（预签名 URL 仅 7 天有效，落库一周后全部失效）
      const stableUrl = up && up.objectKey ? '/api/v1/files/obj/' + up.objectKey : (up && up.url)
      const payload = { msgType: msgType, fileUrl: stableUrl, fileName: nameOverride || (up && up.fileName) || niceName, fileSize: (up && up.size) || size }
      const res = await api.message.send(this.data.chat.id, payload)
      const sendTime = (res && res.sendTime) || null
      const msgs = this.data.chat.msgs.concat([{
        id: res && res.messageId, from: 'me', type: msgType,
        avatarUrl: this.myAvatar || '', senderInitial: (this.myName || '我').slice(0, 1),
        text: '', url: absUrl(payload.fileUrl), name: payload.fileName, size: fmtBytes(payload.fileSize),
        time: formatBubbleTime(sendTime) || nowHM(), rawTime: sendTime, recalled: false
      }])
      this.setData({ 'chat.msgs': refreshDayLabels(msgs) })
      this.scrollBottom()
    } catch (e) {
      // request 层已 toast
    }
    wx.hideLoading()
    this.sending = false
  },

  // 期3/期4：长按气泡 → 撤回（仅本人）/ 转发（任何人）/ 举报（他人消息）
  longPressMsg(e) {
    const idx = e.currentTarget.dataset.idx
    const m = this.data.chat.msgs[idx]
    if (!m || m.recalled) return
    const that = this
    const items = m.from === 'me' ? ['撤回', '转发'] : ['转发', '举报']
    wx.showActionSheet({
      itemList: items,
      success(res) {
        const tap = items[res.tapIndex]
        if (tap === '撤回') that.doRecall(idx)
        else if (tap === '转发') that.forwardMsg(m)
        else if (tap === '举报') that.doReport(m)
      }
    })
  },

  async doRecall(idx) {
    const m = this.data.chat.msgs[idx]
    if (!m || !m.id) return
    try {
      await api.message.recall(m.id)
      this.setData({ ['chat.msgs[' + idx + '].recalled']: true })
    } catch (e) {
      // request 层已 toast（D18：留日志便于排查撤回失败原因）
      console.warn('[messages] 撤回消息失败:', e && e.message)
    }
  },

  // 期4：举报他人消息（理由弹窗，2-100 字）→ 通知投递给任课教师/平台管理员
  doReport(m) {
    if (!m || !m.id) return
    const that = this
    wx.showModal({
      title: '举报该消息',
      editable: true,
      placeholderText: '请输入举报理由（2-100 字）',
      success(res) {
        if (!res.confirm) return
        api.message.report(m.id, (res.content || '').trim())
          .then(function () {
            wx.showToast({ title: '已提交，任课教师将在通知中收到', icon: 'none', duration: 2500 })
          })
          .catch(function () { /* request 层已 toast（重复举报 409 等口径） */ })
      }
    })
  },

  // 转发：选择目标会话 → 原样发送（text→content；image/file→fileUrl 透传）
  forwardMsg(m) {
    const chats = this.data.chats.filter(function (c) { return c.id !== undefined })
    if (!chats.length) {
      wx.showToast({ title: '暂无其他可转发的会话', icon: 'none' })
      return
    }
    const that = this
    wx.showActionSheet({
      itemList: chats.slice(0, 6).map(function (c) { return c.name.length > 10 ? c.name.slice(0, 10) + '…' : c.name }),
      success(res) {
        const target = chats[res.tapIndex]
        if (!target) return
        const payload = m.type === 'text'
          ? { msgType: 'text', content: m.text }
          : { msgType: m.type, fileUrl: m.url, fileName: m.name, fileSize: 0 }
        api.message.send(target.id, payload)
          .then(function () { wx.showToast({ title: '已转发给「' + target.name + '」', icon: 'none' }) })
          .catch(function (e) { console.warn('[messages] 附带请求失败（不影响主流程）:', e && e.message) })
      }
    })
  },

  // 期3：上拉加载历史（beforeId = 当前列表最旧一条）
  async loadHistory() {
    const msgs = this.data.chat.msgs
    if (!this.data.chatOpen || this.noMoreHistory || !msgs.length || this.loadingHistory) return
    this.loadingHistory = true
    // 2026-12-13：与轮询追加共享操作序号，避免历史合并覆盖轮询刚到的新消息（报告 D15）
    const seq = (this.msgOpSeq || 0) + 1
    this.msgOpSeq = seq
    const cid = this.data.chat.id
    try {
      const older = await api.message.messagesBefore(cid, msgs[0].id, 20)
      if (!older || older.length < 20) this.noMoreHistory = true
      if (older && older.length && this.msgOpSeq === seq && this.data.chatOpen && this.data.chat.id === cid) {
        const that = this
        // 用回调时的最新列表合并（轮询可能已追加），而非请求前的旧快照
        const current = this.data.chat.msgs || []
        const seen = {}
        current.forEach(function (m) { if (m && m.id != null) seen[m.id] = true })
        const more = older.map(function (m) { return mapMsg(m, that.myUserId) })
          .filter(function (m) { return m.id == null || !seen[m.id] })
        const merged = refreshDayLabels(more.concat(current))
        const anchor = 'm-' + msgs[0].id
        this.setData({ 'chat.msgs': merged }, function () {
          that.setData({ chatScrollInto: anchor })
        })
      }
    } catch (e) {
      // request 层已 toast（D18：留日志便于定位）
      console.warn('[messages] 请求失败:', e && e.message)
    }
    this.loadingHistory = false
  },

  // 期3修订：聊天记录搜索改为独立页面（群聊支持按人员/类型，私聊按类型）
  openRecords() {
    const c = this.data.chat
    if (!c || !c.id) return
    wx.navigateTo({
      url: '/pages/messages/chat-records?conversationId=' + c.id + '&type=' + (c.type || '') + '&name=' + encodeURIComponent(c.name || '')
    })
  },

  // 期3：群聊标题「···」菜单：群成员 / 群文件（2026-11-16：课程群同享入口）
  groupMenu() {
    if (!this.data.chat.type || this.data.chat.type === 'direct') return
    const that = this
    wx.showActionSheet({
      itemList: ['群成员', '群文件'],
      success(res) {
        if (res.tapIndex === 0) that.openMembers()
        else wx.navigateTo({ url: '/pages/messages/group-files?conversationId=' + that.data.chat.id })
      }
    })
  },

  // 点气泡头像 → 发送者资料卡（2026-11-12，复用成员接口；直接/群聊同款）
  // 2026-12-02：卡升级为完整资料卡（头像/姓名/学号/学院/专业/手机号 + 发信息按钮），
  //   学院/专业来自 members 出参新增的 majorName/collegeName（MsgMessageMapper SQL JOIN major/sys_dept）
  showSenderProfile(e) {
    const that = this
    const id = Number(e.currentTarget.dataset.id)
    if (!this.data.chat.id || !id) return
    api.message.members(this.data.chat.id).then(function (res) {
      const m = ((res && res.list) || []).find(function (x) { return x.userId === id })
      if (m) that.applySenderProfile(m)
    }).catch(function (e) { console.warn('[messages] 附带请求失败（不影响主流程）:', e && e.message) })
  },

  // 资料卡数据填充（2026-12-08 抽出）：气泡头像 / 顶部姓名两条入口共用同一份字段与样式。
  // sex：sys_user.sex（0男/1女/2未知），members 接口 2026-12-08 起透出。
  applySenderProfile(m) {
    const name = m.displayName || ('用户 ' + m.userId)
    const au = avatarUrl(m.avatar)
    this.setData({ senderProfile: {
      userId: m.userId, name: name, initial: name.slice(0, 1),
      avatarUrl: au, avatarShow: !!au,
      studentNo: m.studentNo || '', noLabel: m.roleKey === 'teacher' ? '工号' : '学号',
      className: m.className || '',
      collegeName: m.collegeName || '', majorName: m.majorName || '',
      phone: m.phone || '', sexText: sexText(m.sex),
      isOwner: m.memberRole === 'owner',
      isSelf: m.userId === this.myUserId // 自己的卡片不显示「发信息」
    } })
  },

  hideSenderProfile() {
    this.setData({ senderProfile: null })
  },

  // 资料卡「发信息」（2026-12-02）：directKey 幂等创建/复用私聊 → 关卡 → 打开聊天。
  // 后端 create direct 同两人只建一条会话（MessageServiceImpl directKey 复用），重复点不会重复建。
  async startDirectChat() {
    const sp = this.data.senderProfile
    if (!sp || !sp.userId) return
    if (sp.userId === this.myUserId) return // 对自己不提供发信息入口
    try {
      const conv = await api.message.create({ convType: 'direct', targetUserId: sp.userId })
      this.hideSenderProfile()
      this.openChatById(conv && conv.conversationId, sp.name)
    } catch (e) {
      // request 层已 toast（D18：留日志便于排查）
      console.warn('[messages] 创建一对一会话失败:', e && e.message)
    }
  },

  // 视频内联播放器加载失败（2026-11-16）：URL 坏/文件缺失时给明确提示
  onVideoError(e) {
    wx.showToast({ title: '视频加载失败，文件可能已被移除', icon: 'none' })
  },

  // 图片消息点按 → 全屏预览（当前会话内所有图片可左右滑）
  previewImage(e) {
    const url = e.currentTarget.dataset.url
    if (!url) return
    const urls = this.data.chat.msgs.filter(function (m) { return m.type === 'image' && m.url && !m.recalled })
      .map(function (m) { return m.url })
    wx.previewImage({ current: url, urls: urls.length ? urls : [url] })
  },

  // 文件消息点按 → 下载后用文档预览打开
  openFile(e) {
    const url = e.currentTarget.dataset.url
    const name = e.currentTarget.dataset.name || '文件'
    if (!url) return
    // 2026-11-12 修复：按扩展名分发 —— 图片 previewImage（此前 png 走 openDocument 打不开）、
    // 视频下载后 previewMedia、其余文档 openDocument
    const ext = (url.split('?')[0].split('.').pop() || '').toLowerCase()
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'gif' || ext === 'webp') {
      wx.previewImage({ current: url, urls: [url] })
      return
    }
    wx.showLoading({ title: '下载中…', mask: true })
    if (ext === 'mp4' || ext === 'mov' || ext === 'm4v') {
      wx.downloadFile({
        url: url,
        success(res) {
          wx.hideLoading()
          if (wx.previewMedia) {
            wx.previewMedia({ sources: [{ url: res.tempFilePath, type: 'video' }] })
          } else {
            wx.showToast({ title: '当前微信版本不支持视频预览', icon: 'none' })
          }
        },
        fail() {
          wx.hideLoading()
          wx.showToast({ title: '下载失败', icon: 'none' })
        }
      })
      return
    }
    wx.downloadFile({
      url: url,
      success(res) {
        wx.hideLoading()
        // 2026-11-12 修复：显式传 fileType（downloadFile 落盘可能丢扩展名）；
        // txt/md/csv 等不在 openDocument 七种支持类型内 → 下载保存并明示，不再走必失败的预览
        const supported = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']
        const extFromName = ((name || '').split('.').pop() || '').toLowerCase()
        const previewExt = supported.indexOf(ext) >= 0 ? ext : extFromName
        if (supported.indexOf(previewExt) < 0) {
          const fs = wx.getFileSystemManager()
          fs.saveFile({
            tempFilePath: res.tempFilePath,
            success(sv) { wx.showToast({ title: '该类型不支持在线预览，文件已保存：' + sv.savedFilePath, icon: 'none', duration: 3000 }) },
            fail() { wx.showToast({ title: '该类型不支持在线预览，下载失败', icon: 'none' }) }
          })
          return
        }
        wx.openDocument({
          filePath: res.tempFilePath,
          fileType: previewExt,
          showMenu: true,
          fail() { wx.showToast({ title: '该文件类型暂不支持预览', icon: 'none' }) }
        })
      },
      fail() {
        wx.hideLoading()
        wx.showToast({ title: '下载失败', icon: 'none' })
      }
    })
  },

  // 文件气泡「下载」小标（2026-11-12）：仅下载保存，不触发预览
  downloadAttachment(e) {
    const url = e.currentTarget.dataset.url
    if (!url) return
    wx.showLoading({ title: '下载中…', mask: true })
    wx.downloadFile({
      url: url,
      success(res) {
        wx.hideLoading()
        const fs = wx.getFileSystemManager()
        fs.saveFile({
          tempFilePath: res.tempFilePath,
          success(sv) { wx.showToast({ title: '已保存：' + sv.savedFilePath, icon: 'none', duration: 3000 }) },
          fail() { wx.showToast({ title: '保存失败', icon: 'none' }) }
        })
      },
      fail() {
        wx.hideLoading()
        wx.showToast({ title: '下载失败', icon: 'none' })
      }
    })
  },

  // 右下角「＋」：建群 / 私聊同学 / 联系任课教师（期2 前两项走 contacts 选人页）
  fabTap() {
    const that = this
    wx.showActionSheet({
      itemList: ['发起群聊', '私聊同学', '联系任课教师'],
      success(res) {
        if (res.tapIndex === 0) wx.navigateTo({ url: '/pages/messages/contacts?mode=group' })
        else if (res.tapIndex === 1) wx.navigateTo({ url: '/pages/messages/contacts?mode=direct' })
        else that.askTeacher()
      }
    })
  },

  // 联系任课教师（快捷入口，保留）：从「我学的课」取任课教师 → 选择 → 调新增会话接口（幂等）→ 刷新并进入聊天
  // 教师通讯录由 ensureTeacherMap 提供（表 3-1 给姓名 + 表 3-2 详情补 ID）
  async askTeacher() {
    if (this.picking) return
    this.picking = true
    try {
      const tmap = await this.ensureTeacherMap()
      const teachers = Object.keys(tmap).map(function (id) {
        return { id: Number(id), name: tmap[id] }
      })
      if (!teachers.length) {
        wx.showToast({ title: '暂无可发起对话的任课教师', icon: 'none' })
        return
      }
      const that = this
      wx.showActionSheet({
        itemList: teachers.slice(0, 6).map(function (t) {
          return t.name.length > 12 ? t.name.slice(0, 12) + '…' : t.name
        }),
        success(res2) {
          const t = teachers[res2.tapIndex]
          if (t) that.createConversation(t)
        }
      })
    } catch (e) {
      // request 层已 toast
    } finally {
      // 2026-12-13 D29：原释放语句在 try 之后，teachers 为空的 return 会跳过它，
      // 导致 picking 永久为 true、此后「联系教师」全被挡死。改用 finally 保证任何路径都释放。
      this.picking = false
    }
  },

  // 调新增会话接口（后端幂等：已有一对一会话则复用）→ 刷新列表并进入聊天。
  // 会话列表（M-E）对 direct 会话不返回标题，进入聊天时用创建结果里的 peerName 兜底显示
  async createConversation(teacher) {
    try {
      const conv = await api.message.create({ targetUserId: teacher.id, convType: 'direct' })
      await this.loadChats()
      this.refreshBadge()
      if (conv && conv.conversationId) {
        this.openChatById(conv.conversationId, conv.title || conv.peerName || teacher.name)
      }
    } catch (e) {
      // request 层已 toast
    }
  },

  // 长按会话：操作菜单（置顶 / 免打扰 / 删除，成员维度均只影响本人）
  deleteChat(e) {
    const id = e.currentTarget.dataset.id
    const c = this.data.chats.find(function (x) { return x.id === id })
    const that = this
    wx.showActionSheet({
      itemList: [
        c && c.pinned ? '取消置顶' : '置顶该会话',
        c && c.muted ? '开启消息提醒' : '免打扰',
        '删除会话'
      ],
      success(res) {
        if (res.tapIndex === 0) that.togglePrefs(id, { isPinned: c && c.pinned ? 0 : 1 })
        else if (res.tapIndex === 1) that.togglePrefs(id, { isMuted: c && c.muted ? 0 : 1 })
        else if (res.tapIndex === 2) {
          wx.showModal({
            title: '删除会话',
            content: '确定删除与「' + ((c && c.name) || '该用户') + '」的会话吗？删除后仅从你的列表移除。',
            success(r2) {
              if (r2.confirm) that.doDelete('conversation', id)
            }
          })
        }
      }
    })
  },

  // 切换置顶/免打扰 → 服务端落 conversation_member → 重拉会话列表（置顶会改变排序）
  async togglePrefs(id, prefs) {
    try {
      await api.message.prefs(id, prefs)
      await this.loadChats()
      wx.showToast({ title: '设置已更新', icon: 'success' })
    } catch (e) {
      // request 层已 toast
    }
  },

  async doDelete(targetType, id) {
    try {
      await api.message.remove({ targetType: targetType, targetIds: [id] })
      if (targetType === 'conversation') {
        this.setData({ chats: this.data.chats.filter(function (c) { return c.id !== id }) })
      }
      this.refreshBadge()
    } catch (e) {
      // request 层已 toast
    }
  },

  // ===== D12 会话内新消息增量轮询（2026-12-13）=====

  /** 启动轮询：先停旧的，避免切会话时旧响应串入 */
  startPolling(conversationId) {
    this.stopPolling()
    this.pollingId = conversationId
    this.pollFail = 0
    this.pollTimer = setInterval(() => this.pollNewMessages(), 5000)
  },

  stopPolling() {
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null }
    this.pollingId = null
  },

  /** 拉取比当前最大 messageId 更新的消息，按 id 去重合并 */
  async pollNewMessages() {
    const cid = this.pollingId
    if (!cid || !this.data.chatOpen) return
    const msgs = this.data.chat.msgs || []
    const maxId = msgs.reduce((m, x) => (x && x.id > m ? x.id : m), 0)
    // 2026-12-13：空会话不能 return（原来永远拉不到第一条新消息），游标退化为 0 从头取；
    // 静默模式避免 request 层每次失败都 toast（降级提示条已覆盖，报告 D15）
    try {
      const fresh = await api.message.messagesAfter(cid, maxId, 50, true)
      // 竞态：轮询期间切了会话/关闭了浮层 → 丢弃旧响应
      if (this.pollingId !== cid || !this.data.chatOpen) return
      if (!fresh || !fresh.length) { this.pollFail = 0; return }
      this.pollFail = 0
      this.applyNewMessages(cid, fresh)
    } catch (e) {
      // 连续失败 3 次 → 降级为手动刷新提示，间隔退避，不弹 toast 轰炸
      this.pollFail = (this.pollFail || 0) + 1
      if (this.pollFail >= 3) {
        this.setData({ chatNewTip: true })
        this.stopPolling()
      }
    }
  },

  /** 纯函数式合并：按 id 去重（自己发的消息已由 sendChat 插入，轮询拉到同 id 自动跳过） */
  applyNewMessages(cid, fresh) {
    if (this.pollingId !== cid || !this.data.chatOpen) return
    const seq = (this.msgOpSeq || 0) + 1
    this.msgOpSeq = seq
    const that = this
    const cur = this.data.chat.msgs || []
    const seen = {}
    cur.forEach((m) => { if (m && m.id != null) seen[m.id] = true })
    const added = fresh.map((m) => mapMsg(m, that.myUserId)).filter((m) => {
      if (m.id != null && seen[m.id]) return false
      if (m.id != null) seen[m.id] = true
      return true
    })
    if (!added.length) return
    if (this.msgOpSeq !== seq || !this.data.chatOpen || this.data.chat.id !== cid) return
    const merged = refreshDayLabels(cur.concat(added))
    this.setData({ 'chat.msgs': merged })
    // 仅用户接近底部时自动滚，避免打断上拉看历史（用锚点存在性近似判断）
    if (!this.data.chatNewTip) this.scrollBottom()
    // 新消息到达后清零角标（与 app.js 轮询的全局未读数保持一致）
    api.message.read(cid).catch(function (e) { console.warn('[messages] 附带请求失败（不影响主流程）:', e && e.message) })
  },

  /** 降级后的「新消息」点击：重拉最新一页并恢复轮询 */
  refreshNewMessages() {
    const cid = this.pollingId || this.data.chat.id
    if (!cid) return
    api.message.messages(cid).then((list) => {
      const that = this
      this.setData({ 'chat.msgs': refreshDayLabels((list || []).map((m) => mapMsg(m, that.myUserId))), chatNewTip: false })
      this.scrollBottom()
      this.startPolling(cid)
    }).catch(function (e) { console.warn('[messages] 附带请求失败（不影响主流程）:', e && e.message) })
  },

  // 聊天浮层滚到底部（scroll-into-view 锚点，等消息渲染完成后再定位）
  scrollBottom() {
    const that = this
    this.setData({ chatScrollInto: '' }, function () {
      setTimeout(function () { that.setData({ chatScrollInto: 'm-bottom' }) }, 60)
    })
  }
})
