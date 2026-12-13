/**
 * 接口契约层（学生端）—— 后端为 itap-server（M-B+M-D 合并，8080 单服务）。
 * 路径与《05-接口设计文档.docx》第 2/3 章逐条对应：
 *   登录（表 2-1）+ 课程资源（表 3-1~3-4，M-B）+ 作业/课表/课堂/消息/客服/个人中心/学情/AI（M-D）。
 * 教师/管理端接口（表 4-x/5-1）不在学生端使用。
 */
const request = require('./request')

/* ===== 第 2 章 公共接口 ===== */
const authApi = {
  /** 表 2-1 用户登录：POST /api/v1/auth/login（clientType: 'mp_student'） */
  login: (data) => request.post('/v1/auth/login', Object.assign({ clientType: 'mp_student' }, data)),
  /** 表 2-14 当前用户信息：GET /api/v1/users/me */
  getMe: () => request.get('/v1/users/me')
  // 2026-11-26 删除 sendCaptcha 封装（注册/忘记密码/验证码登录入口均已移除，后端接口保留未动）
  }

/* ===== M-B 课程资源（表 3-1~3-4） ===== */
const courseApi = {
  /** 表 3-1 课程列表（学生返回「我学的课」）：GET /api/v1/courses */
  listMine: (params) => request.get('/v1/courses', params),
  /** 表 3-2 课程详情（课程信息 + 教学周目录 + enrolled）：GET /api/v1/courses/{courseId} */
  detail: (courseId) => request.get('/v1/courses/' + courseId),
  /** 表 3-3 学生加课：POST /api/v1/courses/{courseId}/enroll（课程码场景 courseId 传 0） */
  enroll: (courseId, data) => request.post('/v1/courses/' + courseId + '/enroll', data),
  /** 学生退出课程：DELETE /api/v1/courses/{courseId}/enroll */
  withdraw: (courseId) => request.del('/v1/courses/' + courseId + '/enroll'),
  /** 课程上课安排：GET /api/v1/courses/{courseId}/schedules */
  schedules: (courseId) => request.get('/v1/courses/' + courseId + '/schedules'),
  /** 周课次聚合（2026-11-10 章节目录页）：GET /api/v1/courses/{courseId}/week-lessons */
  weekLessons: (courseId) => request.get('/v1/courses/' + courseId + '/week-lessons'),
  /** 加课前课程搜索：GET /api/v1/courses/search（courseCode 精确 / keyword 模糊，学生专用） */
  search: (params) => request.get('/v1/courses/search', params),
  /** 公开课列表（学生）：GET /api/v1/courses/public（is_public=1 且已发布，带 enrolled 标记） */
  publicCourses: (params) => request.get('/v1/courses/public', params),
  /** 表 3-4 资源列表：GET /api/v1/courses/{courseId}/resources（weekNum/resourceType 筛选） */
  listResources: (courseId, params) => request.get('/v1/courses/' + courseId + '/resources', params)
}

/* ===== M-D 作业与提交（表 3-5/3-6/3-7/3-21） ===== */
const homeworkApi = {
  /** 表 3-5 作业列表：GET /api/v1/assignments（courseId/status/keyword/page/pageSize） */
  list: (params) => request.get('/v1/assignments', params),
  /** 作业试卷题目（作答视图，不含答案/解析）：GET /api/v1/assignments/{assignmentId}/questions */
  questions: (assignmentId) => request.get('/v1/assignments/' + assignmentId + '/questions'),
  /** 表 3-6 提交作业：POST /api/v1/assignments/{assignmentId}/submissions */
  submit: (assignmentId, data) => request.post('/v1/assignments/' + assignmentId + '/submissions', data),
  /** 表 3-7 作业申诉：POST /api/v1/submissions/{submissionId}/appeal */
  appeal: (submissionId, data) => request.post('/v1/submissions/' + submissionId + '/appeal', data),
  /** 表 3-21 退回重交：POST /api/v1/submissions/{submissionId}/resubmit */
  resubmit: (submissionId, data) => request.post('/v1/submissions/' + submissionId + '/resubmit', data),
  /** 提交详情（作答回看）：GET /api/v1/submissions/{submissionId}（逐题作答/答案/对错/评语） */
  detail: (submissionId) => request.get('/v1/submissions/' + submissionId),
  /** 错题本（表 3-8 关联）：GET /api/v1/wrong-records */
  wrongRecords: (params) => request.get('/v1/wrong-records', params),
  /**
   * 错题本同步：POST /api/v1/wrong-records/sync
   * 把当前学生「已批改提交中答错、但漏记」的客观题补进错题本。
   * 只补缺失、不改已存在的行，可重复调用（幂等）。
   */
  syncWrongRecords: () => request.post('/v1/wrong-records/sync'),
  /** 删除一道错题（逻辑删除，后端置 deleted=1） */
  deleteWrongRecord: (errorId) => request.del('/v1/wrong-records/' + errorId),
  /** 重做一道错题：提交作答，后端判分并写回错题记录，返回判分结果 */
  redoWrongRecord: (errorId, answer) =>
    request.post('/v1/wrong-records/' + errorId + '/redo', { answer: answer })
}

/* ===== 课程设计（大作业）—— 教师端 /api/v1/teacher/course-designs/** 的学生侧对接 =====
   课程设计复用 assignment/submission 表（assign_type='course_design'），但 paper 是 JSON 对象、
   提交只走教师人工评分，故与学生端普通作业接口完全隔离。 */
const courseDesignApi = {
  /** 本人已选课程的已发布课程设计列表：GET /api/v1/course-designs */
  list: (params) => request.get('/v1/course-designs', params),
  /** 课程设计详情（背景/任务/要求/交付物/评分细则/模板 + 本人提交摘要） */
  detail: (designId) => request.get('/v1/course-designs/' + designId),
  /** 本人最新提交详情（未提交 data=null） */
  mySubmission: (designId) => request.get('/v1/course-designs/' + designId + '/submission'),
  /** 提交 / 退回后重交：answers=[{type:'text'|'file',...}] */
  submit: (designId, data) => request.post('/v1/course-designs/' + designId + '/submissions', data),
  /** 课程设计附件上传（bizType=RESOURCE，后端返回 objectKey，不落预签名 url）
   *  2026-12-13：originalName 上报真实文件名——小程序 multipart 文件名是临时路径（32 位 hex），
   *  不上报则后端只能拿临时名当原名，页面/下载处一律显示 UUID（后端 FileController:96 已支持该参数） */
  upload: (filePath, originalName) => {
    const extra = { bizType: 'RESOURCE' }
    if (originalName) extra.originalName = originalName
    return request.upload('/v1/files/upload', filePath, 'file', extra)
  }
}

/* ===== 课表（表 3-12，学生专用，走课程模块） ===== */
const scheduleApi = {
  /** GET /api/v1/courses/my-schedule：当前周次信息 + 全量排课 */
  mine: () => request.get('/v1/courses/my-schedule')
}

/* ===== M-D 实验报告（表 3-17/3-18/3-22） ===== */
const experimentApi = {
  /** 实验任务列表：GET /api/v1/experiments?courseId= */
  list: (courseId) => request.get('/v1/experiments', courseId ? { courseId } : {}),
  /** 实验任务详情：GET /api/v1/experiments/{taskId}（目的/内容要求/材料/评分标准/报告模板 + 我的提交状态） */
  taskDetail: (taskId) => request.get('/v1/experiments/' + taskId),
  /** 表 3-17 提交实验报告：POST /api/v1/experiments/{taskId}/submissions */
  submit: (taskId, data) => request.post('/v1/experiments/' + taskId + '/submissions', data),
  /** 独立上传附件（2026-12-03 解耦）：POST /api/v1/experiments/{taskId}/attachments → 最新附件列表 */
  addAttachment: (taskId, fileUrl) => request.post('/v1/experiments/' + taskId + '/attachments', { fileUrl }),
  /** 删除附件（仅提交前/退回态可删，2026-12-03）：DELETE → 删除后的附件列表 */
  delAttachment: (taskId, fileUrl) => request.del('/v1/experiments/' + taskId + '/attachments?url=' + encodeURIComponent(fileUrl)),
  /** 表 3-18 报告详情：GET /api/v1/experiment-submissions/{submissionId} */
  detail: (submissionId) => request.get('/v1/experiment-submissions/' + submissionId),
  /** 表 3-22 报告下载：GET /api/v1/experiment-submissions/{submissionId}/report */
  report: (submissionId) => request.get('/v1/experiment-submissions/' + submissionId + '/report')
}

/* ===== M-D 课堂参与（表 3-13~3-16） ===== */
const classroomApi = {
  /** 表 3-13 学生进入课堂：POST /api/v1/sessions/{sessionId}/stu-enter（2026-11-18 修复：原 /enter 是教师开课端点，学生 403） */
  enterStu: (sessionId) => request.post('/v1/sessions/' + sessionId + '/stu-enter'),
  /** 当前课堂发现：GET /api/v1/sessions/current（我选的课里最近开课且进行中的；无则 null） */
  current: () => request.get('/v1/sessions/current'),
  /** 按课进堂（2026-11-18 独立课堂入口）：GET /api/v1/sessions/by-schedule/{scheduleId}
   *  返回该排课自己的课堂会话 {scheduleId, sessionId, sessionStatus, courseName...}；
   *  各课「进入课堂」按钮各自携带排课 id 调用，多课窗口重叠不再相互顶替 */
  sessionBySchedule: (scheduleId) => request.get('/v1/sessions/by-schedule/' + scheduleId),
  /** 签到状态：GET /api/v1/sessions/{sessionId}/signin */
  signinState: (sessionId) => request.get('/v1/sessions/' + sessionId + '/signin'),
  /** 表 3-14 课堂签到：POST /api/v1/sessions/{sessionId}/signin */
  signin: (sessionId, data) => request.post('/v1/sessions/' + sessionId + '/signin', data),
  /** 表 3-15 课堂互动参与：POST /api/v1/sessions/{sessionId}/interactions */
  interact: (sessionId, data) => request.post('/v1/sessions/' + sessionId + '/interactions', data),
  /** 表 3-16 课堂聊天消息：GET/POST /api/v1/sessions/{sessionId}/messages */
  messages: (sessionId, params) => request.get('/v1/sessions/' + sessionId + '/messages', params),
  sendMessage: (sessionId, data) => request.post('/v1/sessions/' + sessionId + '/messages', data),
  /** 学生花名册（只读，2026-10-29）：GET /api/v1/sessions/{sessionId}/stu-roster */
  stuRoster: (sessionId, page, pageSize) => request.get('/v1/sessions/' + sessionId + '/stu-roster', { page: page || 1, pageSize: pageSize || 50 }),
  /** 随堂测试（2026-10-29）：当前测试 / 作答卷 / 提交 / 答题情况 */
  quizCurrent: (sessionId) => request.get('/v1/sessions/' + sessionId + '/quiz/current'),
  quizSheet: (quizId) => request.get('/v1/quiz/' + quizId + '/questions'),
  quizSubmit: (quizId, data) => request.post('/v1/quiz/' + quizId + '/submit', data),
  quizResult: (quizId) => request.get('/v1/quiz/' + quizId + '/my-result'),
  /** 实时画布（2026-11-16）：舞台状态快照 {slide, playback, strokes[], rev, digest}（student-pc 模块 REST，同单体） */
  liveStage: (sessionId) => request.get('/v1/stu/live/sessions/' + sessionId + '/stage'),
  /** 实时画布：课件列表（resourceId → previewUrl 定位底图） */
  liveSlides: (sessionId) => request.get('/v1/stu/live/sessions/' + sessionId + '/slides'),
  /** 实时画布：教师-pc 课件背景页图（2026-11-18）：slide 帧/快照的 resourceId+page 变化时调用，
   *  后端 PDFBox 渲染该页 PNG（MinIO 缓存）返回预签名 URL，加载为画布底图 */
  stageBg: (sessionId, resourceId, page) => request.get('/v1/stu/live/sessions/' + sessionId + '/stage-bg'
    + '?resourceId=' + resourceId + '&page=' + (page || 1)),
  /** 实时画布：统一文件视图（2026-11-18 多类型）：按 file_url 扩展名判型分流——
   *  pdf/ppt/pptx→pages（后端渲染页图）/ jpg等→image / mp4等→video / doc等→native（openDocument） */
  stageFile: (sessionId, resourceId, page) => request.get('/v1/stu/live/sessions/' + sessionId + '/stage-file'
    + '?resourceId=' + resourceId + '&page=' + (page || 1)),
  /** 实时画布（2026-11-18）：教师-mp 课件批注状态 {docId, page, total, pages, annotations[]}（学生中途进入/刷新/重连时恢复当前页批注） */
  liveCourseware: (sessionId) => request.get('/v1/stu/live/sessions/' + sessionId + '/courseware'),
  /** ===== 学生 MP 实时语音（2026-11-20，LiveKit RTMP 桥）=====
   *  audio-token：房间凭证 {url, token, room, identity, canPublish}
   *  audio/downlink：课堂合成音拉流地址 {pullUrl}（live-player 听教师/房间语音）
   *  audio/uplink：开麦推流地址 {pushUrl}（live-pusher 经 Ingress 进房间，教师可禁言）
   *  未配置（LiveKit 密钥/桥接组件未部署）统一 503 → 前端提示「仅同步课件」 */
  mpAudioToken: (sessionId) => request.post('/v1/mp/live/sessions/' + sessionId + '/audio-token'),
  mpAudioDownlink: (sessionId) => request.get('/v1/mp/live/sessions/' + sessionId + '/audio/downlink'),
  mpAudioUplink: (sessionId) => request.post('/v1/mp/live/sessions/' + sessionId + '/audio/uplink')
}

/* ===== 消息接口形状兼容层（M-E 会话/消息 + M-A 通知）=====
 * merged 后端的 GET /conversations、/conversations/{id}/messages、GET /notifications
 * 返回 {list,total,page,pageSize} 包装 + 驼峰字段，而学生端契约（表 2-10/2-12/2-13）
 * 是 snake_case 裸数组。此处统一归一为契约形状，后端对齐契约后可整段删除。
 * 注意：M-E 消息记录按 send_time 正序返回，页面按「倒序返回、正序展示」消费，这里翻成倒序。 */

/** PageResult 包装 → 裸数组（本来就是数组则透传） */
function unwrapMsgList(res) {
  return Array.isArray(res) ? res : (res && res.list) || []
}

/** 表 2-10 会话条目：驼峰 → snake_case（direct_key/created_by 供前端解析私聊对方） */
function convCompat(c) {
  const status = c.status || 'active'
  return {
    conversation_id: c.conversationId,
    conv_type: c.convType,
    title: c.title,
    // 解散群保留在列表（2026-11-18）：标题加前缀明示，防「发不了消息」困惑
    title_display: status === 'dissolved' ? '[已解散] ' + c.title : c.title,
    status: status,
    class_name: c.className,
    direct_key: c.directKey,
    created_by: c.createdBy,
    last_message: c.lastMessage,
    // M-E 列表 lastMessage 常为 null，退回 updateTime 保证时间列不空
    last_message_time: c.lastMessageTime || c.updateTime,
    unread_count: c.unreadCount || 0,
    course_id: c.courseId,
    is_pinned: c.isPinned || 0,
    is_muted: c.isMuted || 0,
    other_name: c.otherName,
    other_avatar: c.otherAvatar,
    avatar: c.avatar
  }
}

/** 表 2-12 消息记录：驼峰 → snake_case（期3 补 msg_type/文件三件套/撤回标记） */
function msgCompat(m) {
  return {
    message_id: m.messageId,
    sender_id: m.senderId,
    sender_name: m.senderName,
    msg_type: m.msgType,
    content: m.content,
    file_url: m.fileUrl,
    file_name: m.fileName,
    file_size: m.fileSize,
    is_recalled: m.isRecalled,
    send_time: m.sendTime,
    sender_avatar: m.senderAvatar
  }
}

/** 表 2-13 通知条目：驼峰 → snake_case（biz_type/biz_id 供通知页按课程分组） */
function noticeCompat(n) {
  return {
    notice_id: n.noticeId,
    title: n.title,
    content: n.content,
    create_time: n.createTime,
    is_read: n.isRead,
    biz_type: n.bizType,
    biz_id: n.bizId
  }
}

/* ===== M-D 消息通知（表 2-10~2-13/2-17） ===== */
const messageApi = {
  /** 会话列表：GET /api/v1/conversations（形状兼容：PageResult 驼峰 → snake_case 数组） */
  conversations: () => request.get('/v1/conversations', { page: 1, pageSize: 50 })
    .then((r) => unwrapMsgList(r).map(convCompat)),
  /** 会话消息记录（初始加载=最新一页）：GET …/messages?beforeId=MAX&pageSize=（beforeId 模式返回最近 pageSize 条正序） */
  messages: (conversationId, params) => request.get('/v1/conversations/' + conversationId + '/messages',
    { beforeId: 999999999999, pageSize: (params && params.pageSize) || 30 })
    .then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 发送消息：POST /api/v1/conversations/{conversationId}/messages（text→content；image/file→fileUrl 必填） */
  send: (conversationId, data) => request.post('/v1/conversations/' + conversationId + '/messages', data),
  /** 上拉加载历史：GET …/messages?beforeId=（message_id < beforeId 倒序取 pageSize 条，正序返回） */
  messagesBefore: (conversationId, beforeId, pageSize) => request.get('/v1/conversations/' + conversationId + '/messages', { beforeId, pageSize: pageSize || 20 })
    .then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 增量拉取新消息（2026-12-13 D12）：GET …/messages?afterId=（message_id > afterId 正序，最多 pageSize 条） */
  messagesAfter: (conversationId, afterId, pageSize, silent) => request.get('/v1/conversations/' + conversationId + '/messages',
    { afterId, pageSize: pageSize || 50 }, { silent: !!silent }).then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 会话内聊天记录搜索（期3）：GET /api/v1/conversations/{id}/messages/search?keyword= */
  search: (conversationId, keyword) => request.get('/v1/conversations/' + conversationId + '/messages/search', { keyword })
    .then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 会话文件列表/群文件夹（期3）：GET /api/v1/conversations/{id}/files */
  files: (conversationId) => request.get('/v1/conversations/' + conversationId + '/files')
    .then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 聊天记录筛选查询（期3修订 独立搜索页）：GET …/records?msgType=&senderId=&keyword=（全可空） */
  records: (conversationId, params) => request.get('/v1/conversations/' + conversationId + '/records',
    { msgType: (params && params.msgType) || '', senderId: (params && params.senderId) || '', keyword: (params && params.keyword) || '' })
    .then((r) => unwrapMsgList(r).map(msgCompat)),
  /** 上传聊天图片/附件（期3）：POST /api/v1/files/upload（multipart，字段名 file）→ {fileUrl,fileName,…}
   *  2026-11-16 必传 bizType=CHAT：对象名落 CHAT/ 前缀（教师端附件规则只认 CHAT/，默认 RESOURCE 会导致教师PC看不到学生MP发的图） */
  uploadFile: (filePath, originalName) => {
    // 2026-12-13：除 ensureNicePath 复制改名外，再显式上报 originalName，
    // 避免部分机型复制失败时服务端仍存到随机临时名
    const extra = { bizType: 'CHAT' }
    if (originalName) extra.originalName = originalName
    return request.upload('/v1/files/upload', filePath, 'file', extra)
  },
  /** 撤回消息（已有接口，期3 前端接入）：POST /api/v1/messages/{messageId}/recall（本人 + 24h 内） */
  recall: (messageId) => request.post('/v1/messages/' + messageId + '/recall'),
  /** 举报消息（期4）：POST /api/v1/messages/{messageId}/report，body {reason 2-100 字}；结果以通知投递给任课教师/管理员 */
  report: (messageId, reason) => request.post('/v1/messages/' + messageId + '/report', { reason: reason }),
  /** 站内通知列表：GET /api/v1/notifications（形状兼容：PageResult 驼峰 → snake_case 数组） */
  notifications: () => request.get('/v1/notifications', { page: 1, pageSize: 50 })
    .then((r) => unwrapMsgList(r).map(noticeCompat)),
  /** 未读数：GET /api/v1/notifications/unread-count（兼容层归一为 {total}，后端可能返回裸数字） */
  unreadCount: () => request.get('/v1/notifications/unread-count')
    .then((n) => ({ total: typeof n === 'number' ? n : (n && n.total) || 0 })),
  /** 已读标记：POST /api/v1/notifications/read */
  markRead: (data) => request.post('/v1/notifications/read', data),
  /** 新增会话：POST /api/v1/conversations（direct：targetUserId；group：title+courseId+memberIds） */
  create: (data) => request.post('/v1/conversations', data),
  /** 课程花名册（期2 建群/私聊选人）：GET /api/v1/courses/{courseId}/roster（keyword 姓名/学号搜索） */
  roster: (courseId, params) => request.get('/v1/courses/' + courseId + '/roster', params),
  /** 会话成员列表（群成员页）：GET /api/v1/conversations/{conversationId}/members */
  members: (conversationId) => request.get('/v1/conversations/' + conversationId + '/members'),
  /** 更换群头像（2026-11-16，含课程群聊）：POST /api/v1/conversations/{id}/avatar（multipart）→ {avatar} */
  setGroupAvatar: (conversationId, filePath) => request.upload('/v1/conversations/' + conversationId + '/avatar', filePath, 'file'),
  /** 群主移出成员（2026-11-18）：POST /api/v1/conversations/{id}/members/{userId}/kick（仅群主） */
  kick: (conversationId, userId) => request.post('/v1/conversations/' + conversationId + '/members/' + userId + '/kick'),
  /** 群主解散群聊（2026-11-18）：POST /api/v1/conversations/{id}/dissolve（仅群主，不可逆） */
  dissolve: (conversationId) => request.post('/v1/conversations/' + conversationId + '/dissolve'),
  /** 群聊邀请（2026-11-24）：POST /api/v1/conversations/{id}/invitations（群主/成员均可，仅被邀请人收通知） */
  invite: (conversationId, data) => request.post('/v1/conversations/' + conversationId + '/invitations', data),
  /** 同意邀请入群：POST /api/v1/group-invites/{inviteId}/accept → {conversationId} 供跳群聊 */
  inviteAccept: (inviteId) => request.post('/v1/group-invites/' + inviteId + '/accept'),
  /** 拒绝邀请：POST /api/v1/group-invites/{inviteId}/decline（不通知邀请人） */
  inviteDecline: (inviteId) => request.post('/v1/group-invites/' + inviteId + '/decline'),
  /** 邀请选人搜索（2026-11-24 口径B）：本校学生+教师全校可搜，keyword≥2字符 */
  searchUser: (keyword) => request.get('/v1/conversations/search-user', { keyword: keyword }),
  /** 删除通知/会话：POST /api/v1/messages/delete（targetType: notice/conversation） */
  remove: (data) => request.post('/v1/messages/delete', data),
  /** 标记会话已读：POST /api/v1/conversations/{id}/read（进入聊天/收到新消息后调用） */
  read: (conversationId) => request.post('/v1/conversations/' + conversationId + '/read'),
  /** 会话偏好（置顶/免打扰）：POST /api/v1/conversations/{id}/prefs {isPinned?, isMuted?} */
  prefs: (conversationId, data) => request.post('/v1/conversations/' + conversationId + '/prefs', data)
}

/* ===== M-D 个人中心（表 2-6/2-7/2-8/2-9/2-16） ===== */
const userApi = {
  /** 表 2-14 获取当前用户信息 */
  me: () => request.get('/v1/users/me'),
  /** 表 2-6 修改密码：PUT /api/v1/users/me/password */
  changePassword: (data) => request.put('/v1/users/me/password', data),
  /** 表 2-7 修改个人资料：PUT /api/v1/users/me/profile */
  updateProfile: (data) => request.put('/v1/users/me/profile', data),
  /** 表 2-8 上传头像：POST /api/v1/users/me/avatar（multipart，字段名 avatarfile） */
  uploadAvatar: (filePath) => request.upload('/v1/users/me/avatar', filePath, 'avatarfile'),
  /** 表 2-9 注销账号：POST /api/v1/users/me/cancel */
  cancel: (data) => request.post('/v1/users/me/cancel', data),
  /** 表 2-16 通知偏好设置：PUT /api/v1/users/me/notify-pref */
  notifyPref: (data) => request.put('/v1/users/me/notify-pref', data)
}

/* ===== M-D 学情与 AI（表 3-9/3-10/3-11/3-19/3-26） ===== */
const aiApi = {
  /** 表 3-9 课程 AI 答疑：POST /api/v1/qa/ask */
  ask: (data) => request.post('/v1/qa/ask', data),
  /** 表 3-10 答疑反馈：POST /api/v1/qa/{qaId}/feedback */
  feedback: (qaId, data) => request.post('/v1/qa/' + qaId + '/feedback', data),
  /** 历史会话列表（缺口补位）：GET /api/v1/qa/sessions?courseId=（按 session_id 聚合，最近在前） */
  qaSessions: (courseId) => request.get('/v1/qa/sessions', { courseId }),
  /** 历史会话明细（缺口补位）：GET /api/v1/qa/sessions/{sessionId}/messages?courseId=（正序问答对） */
  qaSessionMessages: (sessionId, courseId) => request.get('/v1/qa/sessions/' + encodeURIComponent(sessionId) + '/messages', { courseId }),
  /** 删除历史会话（AI 页「清空当前会话」与历史会话页删除共用；幂等）：DELETE /api/v1/qa/sessions/{sessionId}?courseId= */
  qaSessionDelete: (sessionId, courseId) => request.del('/v1/qa/sessions/' + encodeURIComponent(sessionId) + '?courseId=' + encodeURIComponent(courseId)),
  /** 表 3-11 学情画像（雷达图数据）：GET /api/v1/profiles/me?courseId= */
  profile: (courseId) => request.get('/v1/profiles/me', { courseId }),
  /**
   * AI 学习建议（缺口补位接口）：GET /api/v1/profiles/me/ai-advice?courseId=
   * 基于学情画像数据由外部模型服务生成个性化建议；模型不可用时返回规则建议（provider=local）。
   */
  aiAdvice: (courseId) => request.get('/v1/profiles/me/ai-advice', { courseId }),
  /**
   * 我的课程学习进度：GET /api/v1/profiles/me/courses
   * 返回每门课的 未开始 / 进行中 / 已完成 三态、作业完成率、掌握度，以及三态汇总。
   */
  myCourseProgress: () => request.get('/v1/profiles/me/courses'),
  /** 表 3-19 薄弱点练习推荐：GET /api/v1/practice/recommend?courseId= */
  recommend: (courseId) => request.get('/v1/practice/recommend', { courseId }),
  /** 拉取练习题目内容（推荐返回的题号，不含答案）：GET /api/v1/practice/questions?ids=1,2,3 */
  questions: (ids) => request.get('/v1/practice/questions', { ids: ids.join(',') }),
  /** 表 3-26 提交练习作答：POST /api/v1/practice/submit */
  submitPractice: (data) => request.post('/v1/practice/submit', data),
  /** 学习预警：GET /api/v1/alerts */
  alerts: () => request.get('/v1/alerts')
}

/** 静态资源读取（2026-12-13 D08）：fileUrl 指向文件服务器（非 API 网关），
 *  用 rawUrl 走统一 request 层以获得 401/错误口径一致（响应为裸文本/裸 JSON，request 原样透传） */
const resourceApi = {
  // silent：错误提示由各页面按业务口径给出，避免与 request 层重复 toast；401 跳登录仍生效
  raw: (fullUrl) => request.get('', {}, { rawUrl: fullUrl, silent: true })
}

module.exports = {
  auth: authApi,
  course: courseApi,
  homework: homeworkApi,
  courseDesign: courseDesignApi,
  schedule: scheduleApi,
  experiment: experimentApi,
  classroom: classroomApi,
  message: messageApi,
  resource: resourceApi,

  user: userApi,
  ai: aiApi
}
