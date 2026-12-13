// 作业提交 —— 原型：ui-prototype/mp/app-submission.html
// 接入（真实接口）：
//   api.homework.list    表 3-5 作业列表（后端暂无单条作业详情接口，从列表中定位本条）
//   api.homework.submit  表 3-6 提交作业 POST /api/v1/assignments/{assignmentId}/submissions
//   api.homework.appeal  表 3-7 成绩申诉 POST /api/v1/submissions/{submissionId}/appeal
// 教师退回（returned）的作业可直接再次提交（后端按多版本处理，无需走退回重交接口）。
// 题目作答明细 / AI 初判分 / 教师评语后端暂未提供，对应区块仅在数据存在时展示。
const api = require('../../utils/api')
const statusBadge = require('../../utils/statusBadge')
const fileNames = require('../../utils/file-names')   // 2026-12-13：附件真名映射（修复显示 UUID）

/** myStatus → 展示状态（2026-12-03 标识统一：文案/色值收敛到 utils/statusBadge，页内只保留 editable 等业务位） */
function mapStatus(it) {
  const ms = it.myStatus
  if (ms == null || ms === 'draft') {
    const st = statusBadge.of(null)
    return { ...st, editable: true, isGraded: false, score: '' }
  }
  if (ms === 'returned') {
    return { ...statusBadge.of('returned'), editable: true, isGraded: false, score: '' }
  }
  if (ms === 'appealing') {
    // 申诉是对成绩的异议：沿用已批改的分数展示（详情接口同样返回上轮批改结果）
    const score = it.myScore != null ? String(it.myScore) : ''
    return { ...statusBadge.of('appealing'), editable: false, isGraded: true, score }
  }
  if (ms === 'graded' || ms === 'finished') {
    const score = it.myScore != null ? String(it.myScore) : ''
    return { ...statusBadge.of('graded', it.myScore), editable: false, isGraded: true, score }
  }
  // submitted / queued / grading / manual
  return { ...statusBadge.of('submitted'), editable: false, isGraded: false, score: '' }
}

/** 截止时间 → 「YYYY-MM-DD HH:mm」 */
function fmtFull(iso) {
  return iso ? String(iso).replace('T', ' ').slice(0, 16) : '—'
}

/** 当前时间 → ISO 本地格式（startTime 传给后端做限时基准） */
function nowIso() {
  const d = new Date()
  const p = n => (n < 10 ? '0' + n : '' + n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
}

Page({
  data: {
    hw: null,        // 当前作业详情
    editable: false, // 是否可提交（待提交 / 退回状态）
    answer: '',      // 兜底文本作答（作业无题目时使用）
    attachmentUrl: '',  // 已上传附件的 MinIO URL（随提交作为 attachment 上交）
    attachmentName: '', // 已上传附件的展示文件名
    eq: [],          // 待提交态的题目列表（含作答状态）
    answered: 0,     // 已作答题数
    loading: true
  },

  onLoad(options) {
    const o = options || {}
    this.assignmentId = Number(o.id || 0)
    this.submissionId = null  // 提交后由表 3-6 返回，供申诉使用
    this.startTime = nowIso()
    if (!this.assignmentId) {
      wx.showToast({ title: '缺少作业参数', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 800)
      return
    }
    this.load()
  },

  /** 表 3-5：从作业列表中定位本条作业 */
  async load() {
    this.setData({ loading: true })
    try {
      const data = await api.homework.list({ page: 1, pageSize: 100 })
      const it = (((data && data.list) || []).filter(x => x.assignmentId === this.assignmentId))[0]
      if (!it) {
        this.setData({ loading: false })
        wx.showToast({ title: '作业不存在或已删除', icon: 'none' })
        setTimeout(() => wx.navigateBack(), 800)
        return
      }
      // 2026-12-13：let —— archived / closed未开补交分支需重赋值；原 const 必抛 TypeError（详见报告 D01）
      let st = mapStatus(it)
      // 口径 B（2026-12-02 用户确认）：非 published 状态按三档处理——
      // ① closed + 教师开启可逾期补交 → 保持可编辑，显示补交标识；② closed 未开启 → 已截止不能交；
      // ③ archived → 已结束不能交（教师归档是主动封卷，覆盖发布时的 allowLate）。
      if (st.editable && it.status && it.status !== 'published') {
        const closedLateOk = it.status === 'closed' && it.allowLate === true
        if (it.status === 'archived') {
          st = { ...statusBadge.of('ended'), editable: false, isGraded: false, score: '', viewOnly: true }
        } else if (!closedLateOk) {
          // closed 未开补交：学生视角与已归档等效（过截止不可逆），统一标「已结束」（2026-12-02 用户确认）
          st = { ...statusBadge.of('ended'), editable: false, isGraded: false, score: '', viewOnly: true }
        } else {
          st.statusText = (st.statusText === '已退回 · 请重交' ? st.statusText : '未提交') + '（已过截止，可逾期补交）'
        }
      }
      this.item = it
      // 表 3-5 列表已返回 mySubmissionId：已提交过的作业可直接用于表 3-7 申诉
      this.submissionId = it.mySubmissionId != null ? it.mySubmissionId : null
      this.setData({
        loading: false,
        hw: {
          title: it.title || '未命名作业',
          course: it.courseName || '',
          totalScore: it.totalScore,
          deadline: fmtFull(it.deadline),
          statusText: st.statusText,
          badge: st.badge,
          score: st.score,
          // 申诉入口：仅「已批改且作业允许申诉且当前不在申诉中」时展示
          appealable: st.isGraded && !!it.allowAppeal && it.myStatus !== 'appealing'
        },
        // 原型：待提交 / 退回状态展示编辑区；其余为只读态
        editable: st.editable,
        answer: ''
      })
      wx.setNavigationBarTitle({ title: it.title || '提交详情' })
      if (st.editable) {
        // 待提交 / 退回：拉取试卷题面（题面 + 选项，不含答案）
        this.loadPaper()
      } else if (this.submissionId != null) {
        // 已提交过：拉取提交详情（逐题作答 / 答案 / 对错 / 评语）
        this.loadDetail()
      } else if (st.viewOnly) {
        // 已结束/已截止且未提交（2026-12-02 用户确认）：只读浏览题面，无作答
        this.loadReadOnlyPaper()
      }
    } catch (e) {
      // 2026-12-13：补日志以便定位前端逻辑异常（网络错误 request 层已 toast，此处仅记录不重复提示）
      console.error('[submission] load 失败', e)
      this.setData({ loading: false })
    }
  },

  /** GET /api/v1/submissions/{id}：填充只读态的批改得分 / 逐题明细 / 评语 */
  async loadDetail() {
    try {
      const d = await api.homework.detail(this.submissionId)
      if (!d) return
      const graded = !!d.graded
      const questions = (d.questions || []).map((q, i) => ({
        id: i + 1,   // 2026-12-13 D22：稳定 wx:key（题目顺序固定，原用题面文本作 key 可重复）
        q: (i + 1) + '. [' + (q.typeText || '题目') + '] ' + (q.content || ''),
        options: (q.options || []).map((o) => (o.key != null ? o.key + '. ' : '') + (o.text || o)),
        myAnswer: this.fmtAnswer(q.myAnswer),
        standardAnswer: graded ? this.fmtAnswer(q.standardAnswer) : '',
        correct: graded ? q.correct : null,   // null=批改中不展示对错
        gotScore: q.gotScore != null ? q.gotScore : '',
        maxScore: q.maxScore != null ? q.maxScore : '',
        analysis: graded ? (q.analysis || '') : ''
      }))
      this.setData({
        hw: Object.assign({}, this.data.hw, {
          aiScore: d.aiScore != null ? d.aiScore : '',
          teacherScore: d.teacherScore != null ? d.teacherScore : '',
          questions: questions.length ? questions : '',
          comment: d.comment || ''
        })
      })
    } catch (e) {
      // 详情拉取失败不阻塞页面（列表态仍可用）
    }
  },

  /** GET /api/v1/assignments/{id}/questions：已结束/已截止且未提交 → 只读题面（复用只读态 hw.questions 渲染，无作答/无答案/无成绩） */
  async loadReadOnlyPaper() {
    try {
      const qs = (await api.homework.questions(this.assignmentId)) || []
      const questions = qs.map((q, i) => ({
        id: i + 1,   // 2026-12-13 D22：稳定 wx:key
        q: (i + 1) + '. [' + (q.typeText || '题目') + '] ' + (q.content || ''),
        options: (q.options || []).map((o) => (o.key != null ? o.key + '. ' : '') + (o.text || o)),
        myAnswer: '未作答',
        standardAnswer: '',
        correct: null,   // null=不显示对错徽章
        gotScore: '',
        maxScore: q.maxScore != null ? q.maxScore : '',
        analysis: ''
      }))
      this.setData({
        hw: Object.assign({}, this.data.hw, { questions: questions.length ? questions : '' })
      })
    } catch (e) {
      // 题面拉取失败不阻塞页面（状态条仍可用）
    }
  },

  /** GET /api/v1/assignments/{id}/questions：填充待提交态的题目与选项 */
  async loadPaper() {
    try {
      const qs = (await api.homework.questions(this.assignmentId)) || []
      const eq = qs.map((q) => {
        let options = (q.options || []).map((o) => ({ key: o.key, text: o.text, sel: false }))
        if (!options.length && q.qType === 'judge') {
          // 判断题后端无 options：前端固定「正确 / 错误」两项
          options = [{ key: '正确', text: '正确', sel: false }, { key: '错误', text: '错误', sel: false }]
        }
        return {
          questionId: q.questionId,
          type: q.qType,
          typeText: q.typeText || '题目',
          content: q.content || '',
          options: options,
          maxScore: q.maxScore != null ? q.maxScore : '',
          ans: '',    // 单选/判断 = 选项 key；多选 = key 数组；其余 = 文本
          // 题目级附件（2026-12-02）：每个有输入框的题目都可挂附件，随该题提交
          attachment: '',
          attachmentName: ''
        }
      })
      this.setData({ eq })
      this.refreshProgress()
    } catch (e) {
      // 题面拉取失败不阻塞页面（兜底文本作答仍可用）
    }
  },

  /** 点选选项：单选/判断互斥选中，多选可多选 */
  onOptionTap(e) {
    const i = Number(e.currentTarget.dataset.index)
    const key = String(e.currentTarget.dataset.key)
    const q = this.data.eq[i]
    if (!q) return
    if (q.type === 'multiple') {
      q.options = q.options.map((o) => (o.key === key ? { key: o.key, text: o.text, sel: !o.sel } : o))
      q.ans = q.options.filter((o) => o.sel).map((o) => o.key)
    } else {
      q.options = q.options.map((o) => ({ key: o.key, text: o.text, sel: o.key === key }))
      q.ans = key
    }
    this.setData({ ['eq[' + i + ']']: q })
    this.refreshProgress()
  },

  /** 文本题（填空/简答/论述/编程）输入 */
  onQInput(e) {
    const i = Number(e.currentTarget.dataset.index)
    this.setData({ ['eq[' + i + '].ans']: e.detail.value })
    this.refreshProgress()
  },

  /** 已作答进度：底部操作条展示 */
  refreshProgress() {
    const eq = this.data.eq || []
    const answered = eq.filter((q) => {
      if (Array.isArray(q.ans)) return q.ans.length > 0
      return q.ans != null && String(q.ans).trim() !== ''
    }).length
    this.setData({ answered, total: eq.length })
  },

  /** 作答值 → 展示文本（选项 key/文本/对象统一转字符串） */
  fmtAnswer(v) {
    if (v == null) return '（未作答）'
    if (Array.isArray(v)) return v.map((x) => this.fmtAnswer(x)).join('、')
    if (typeof v === 'object') return JSON.stringify(v)
    return String(v)
  },

  /** 绑定文本作答输入 */
  onAnswerInput(e) {
    this.setData({ answer: e.detail.value })
  },

  /** 上传附件（2026-12-02 实现）：选择文件 → POST /api/v1/files/upload（MinIO）→ 暂存 URL，
   *  随提交一起作为 attachment 传后端（表 3-6 早已支持 attachment 入库，此前前端未接）。
   *  401 与 request.js 同口径：清登录态跳登录；业务失败透出后端真实原因（实验页同款）。 */
  uploadAttachment() {
    // 2026-12-13：守卫改用 editable（load 时由 st.editable setData，:117）。
    // 原读 hw.myStatus，但 hw 在 105-115 构造时无该字段，守卫恒失效（报告 D11）。
    if (!this.data.editable) return
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
        const f = res.tempFiles && res.tempFiles[0]
        if (!f) return
        wx.showModal({
          title: '上传作业附件',
          content: '确定上传附件「' + f.name + '」？（提交作业时一并上交）',
          success: (r) => {
            if (!r.confirm) return
            wx.showLoading({ title: '上传中', mask: true })
            this._uploadFile(f).then((url) => {
              wx.hideLoading()
              this.setData({ attachmentUrl: url, attachmentName: f.name })
              wx.showToast({ title: '附件已就绪', icon: 'success' })
            }).catch((msg) => {
              wx.hideLoading()
              if (msg !== null) wx.showToast({ title: msg, icon: 'none' })
            })
          }
        })
      }
    })
  },

  /** 题目级附件（2026-12-02）：每个有输入框的题目都可挂附件，随该题作答一起提交。
   *  上传链路与作业级附件完全同款（MinIO /files/upload）。 */
  uploadQuestionAttachment(e) {
    const idx = e.currentTarget.dataset.index
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
        const f = res.tempFiles && res.tempFiles[0]
        if (!f) return
        wx.showLoading({ title: '上传中', mask: true })
        this._uploadFile(f).then((url) => {
          wx.hideLoading()
          const patch = {}
          patch['eq[' + idx + '].attachment'] = url
          patch['eq[' + idx + '].attachmentName'] = f.name
          this.setData(patch)
          wx.showToast({ title: '附件已就绪', icon: 'success' })
        }).catch((msg) => {
          wx.hideLoading()
          if (msg !== null) wx.showToast({ title: msg, icon: 'none' })
        })
      }
    })
  },

  /** 移除题目级附件 */
  removeQuestionAttachment(e) {
    const idx = e.currentTarget.dataset.index
    const patch = {}
    patch['eq[' + idx + '].attachment'] = ''
    patch['eq[' + idx + '].attachmentName'] = ''
    this.setData(patch)
  },

  /** 上传附件 → resolve 文件 URL。统一走 utils/request.js 的 upload（401 已统一拦截跳登录）。
   *  reject(msg) 时 msg=null 表示已跳登录页（不再重复 toast），其余为错误文案。 */
  _uploadFile(f) {
    // 2026-12-13：上报真实文件名——小程序 multipart 文件名是临时路径（32 位 hex），
    // 不上报则后端 resource_file.file_name 只能是临时名，重进页面/下载都显示 UUID
    return api.courseDesign.upload(f.path, f.name).then((data) => {
      let url = ''
      if (data && data.url) url = data.url
      // 兼容只回 objectKey 的后端版本：组装稳定代理 URL
      else if (data && data.objectKey) url = '/api/v1/files/obj/' + data.objectKey
      if (!url) throw '附件上传失败，请重试'
      fileNames.remember(url, (data && data.fileName) || f.name)
      return url
    }).catch((e) => {
      // request 层已在 401 时跳登录并标记 handled；转为 null 供调用方跳过重复 toast
      if (e && e.handled) throw null
      throw (e && e.message) || '附件上传失败，请检查网络'
    })
  },

  /** 移除已上传的作业级附件（提交前反悔用） */
  removeAttachment() {
    this.setData({ attachmentUrl: '', attachmentName: '' })
  },

  /** 暂存草稿 —— 后端暂无草稿接口 */
  saveDraft() {
    wx.showToast({ title: '草稿暂存暂未开放', icon: 'none' })
  },

  /** 提交作业（表 3-6）：
   *  有题目时 answers 为 [{questionId, answer}]（客观题 answer = 选项 key，多选为数组，文本题为内容）；
   *  无题目作业退回旧口径（整段文本）。提交成功后整页刷新为只读态。 */
  submit() {
    const hw = this.data.hw
    const eq = this.data.eq || []
    // 2026-12-02 修复：此前漏了这行声明，submit 引用 attachmentUrl 直接 ReferenceError，
    // 被 success 回调的 catch 静默吞掉 → 点「确定」后 loading 消失、无任何提示（用户报「无反馈」）
    const attachmentUrl = this.data.attachmentUrl || ''
    let answers
    if (eq.length) {
      const missing = eq.findIndex((q) => {
        if (Array.isArray(q.ans)) return q.ans.length === 0
        return q.ans == null || String(q.ans).trim() === ''
      })
      if (missing >= 0) {
        wx.showToast({ title: '第 ' + (missing + 1) + ' 题未作答', icon: 'none' })
        return
      }
      // 每题附件随作答一起提交（attachment 为空时字段省略，后端 JSON 兼容）
      answers = eq.map((q) => ({
        questionId: q.questionId,
        answer: q.ans,
        attachment: q.attachment || undefined
      }))
    } else {
      const answer = (this.data.answer || '').trim()
      // 无题目作业：文本与附件二选一即可（与后端「作答内容与附件不能同时为空」同口径）
      if (!answer && !attachmentUrl) {
        wx.showToast({ title: '请输入作答内容或上传附件', icon: 'none' })
        return
      }
      answers = [{ answer: answer }]
    }
    wx.showModal({
      title: '提交作业',
      content: '确定提交《' + hw.title + '》？提交后不可修改。',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '提交中', mask: true })
        try {
          const result = await api.homework.submit(this.assignmentId, {
            // 表 3-6：answers 为 [{questionId, answer}] 数组（此前误传 JSON 字符串）
            answers: answers,
            // 2026-12-02：附件随提交上交（uploadAttachment 已传 MinIO，此处只传 URL）
            attachment: attachmentUrl || undefined,
            startTime: this.startTime
          })
          wx.hideLoading()
          this.submissionId = (result && result.submissionId) || null
          wx.showToast({ title: '已提交！教师批改中', icon: 'none' })
          // 整页刷新：列表口径切到「已提交」，再由 loadDetail 拉逐题明细
          this.setData({ eq: [], answer: '' })
          this.load()
        } catch (e) {
          // request 层已 toast（逾期不可提交 / 未选课等）
          wx.hideLoading()
        }
      }
    })
  },

  /** 发起成绩申诉（表 3-7，UI 设计 7.9：页面底部「申诉」入口）。
   *  submissionId 来自表 3-5 的 mySubmissionId（本会话内新提交的作业由表 3-6 返回值兜底）。 */
  appeal() {
    if (this.submissionId == null) {
      wx.showToast({ title: '未找到提交记录，暂无法申诉', icon: 'none' })
      return
    }
    wx.showModal({
      title: '成绩申诉',
      editable: true,
      placeholderText: '请填写申诉理由（≤500 字）',
      success: async (res) => {
        if (!res.confirm) return
        const reason = (res.content || '').trim()
        if (!reason) { wx.showToast({ title: '请填写申诉理由', icon: 'none' }); return }
        try {
          // 后端 Appeal BO 字段为 appealReason（表 3-7）
          const r = await api.homework.appeal(this.submissionId, { appealReason: reason })
          wx.showToast({ title: (r && r.message) || '申诉已提交', icon: 'none' })
          this.setData({
            'hw.statusText': '申诉处理中',
            'hw.badge': 'badge-error',
            'hw.appealable': false
          })
        } catch (e) {
          // request 层已 toast（仅已批改且未申诉过的提交可发起）
        }
      }
    })
  }
})
