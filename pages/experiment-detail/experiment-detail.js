// 实验详情 —— 原型：ui-prototype/mp/app-lab.html（详情分区展示）
// 接入（真实接口）：
//   api.experiment.taskDetail  GET /api/v1/experiments/{taskId}（缺口补位：目的/内容要求/材料/评分标准/报告模板）
//   api.experiment.detail      表 3-18 报告详情（回显我的报告内容 + 教师评语/批注/等级，best-effort）
//   api.experiment.submit      表 3-17 提交实验报告（在线填写 formData + 可选附件名）
//   api.experiment.report      表 3-22 报告 PDF 下载（有文件给地址，无文件给提示）
// 注意：详情返回 Map，字段为下划线风格（objective / score_rubric / sub_status …），
//       JSON 字段（materials/score_rubric/report_template/annotations）为原始字符串，这里解析并兜底。
const api = require('../../utils/api')
const auth = require('../../utils/auth')
const { FILE_BASE_URL } = require('../../utils/config')
const statusBadge = require('../../utils/statusBadge')
const { toMs } = require('../../utils/date-format')   // 2026-12-13 D30：统一时间解析口径
const fileNames = require('../../utils/file-names')    // 2026-12-13：附件真实文件名映射（修复显示 UUID）

/**
 * 附件展示名（2026-12-13）：优先对象自带 name → 本地 URL→真名 映射 → URL 末段兜底。
 * 历史附件（data_files 只存 URL 且当时未上报原名）无法找回真名，只能落到末段。
 */
function nameOf(u) {
  if (u && typeof u === 'object' && u.name) return u.name
  const url = typeof u === 'string' ? u : ((u && (u.url || u.fileUrl)) || '')
  if (!url) return '附件'
  const remembered = fileNames.getName(url)
  if (remembered) return remembered
  return url.includes('/') ? url.substring(url.lastIndexOf('/') + 1) : url
}

/**
 * 实验材料展示名（2026-12-13）：教师端上传时未把原名落库，对象名是 32 位 hex，
 * 直接显示 UUID 对用户无意义 → 临时名统一显示为「实验材料 N.ext」。
 */
function materialLabel(name, index) {
  const fallback = '实验材料 ' + (index + 1)
  if (!name) return fallback
  if (fileNames.isTempName(name)) {
    const dot = String(name).lastIndexOf('.')
    return dot > 0 ? fallback + String(name).substring(dot) : fallback
  }
  return name
}

/** 时间 → 「YYYY-MM-DD HH:mm」 */
function fmtFull(iso) {
  return iso ? String(iso).replace('T', ' ').slice(0, 16) : '—'
}

/** 原始 JSON 字符串 → 解析对象（容错：非 JSON / 空返回 null） */
function parseJson(raw) {
  if (raw == null || raw === '') return null
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch (e) {
    return null
  }
}

/** 原始 JSON 字符串 → 数组（容错：串/对象/数组均可，解析失败返回空数组） */
function parseList(raw) {
  const v = parseJson(raw)
  if (v == null) return []
  if (Array.isArray(v)) return v
  if (Array.isArray(v.items)) return v.items
  if (Array.isArray(v.sections)) return v.sections
  return []
}

/**
 * 我的 form_data → {小节标题: 内容} 映射。
 * 历史数据两种形态都存在：
 *   ① {"sections":[{section, content}]}（结构化，9014 形态）
 *   ② {小节标题: 内容}（扁平 map，M-C buildReportContent 的取值口径）
 */
function parseFormData(raw) {
  const v = parseJson(raw)
  if (v == null) return {}
  if (v.sections && Array.isArray(v.sections)) {
    const map = {}
    v.sections.forEach((s) => {
      if (s && s.section != null) map[s.section] = s.content != null ? s.content : ''
    })
    return map
  }
  // 扁平 map（剔除可能是元数据的 key 由调用方按模板取值，这里原样返回）
  return v
}

/** 详情 Map → 视图模型（字段为接口下划线风格） */
/** 附件可预览判断（2026-12-03）：兼容两种 URL 形态——/files/upload/…（学生上传）与 /api/v1/files/obj/…（MinIO 代理/历史数据） */
function fileUrlOf(u) {
  if (typeof u !== 'string') return ''
  return (u.indexOf('/files/') === 0 || u.indexOf('/api/v1/files/') === 0) ? u : ''
}

function mapDetail(t) {
  // 状态口径与实验页一致；接口实际返回小写，统一大小写不敏感比较
  // 2026-12-03 标识统一：文案与色值收敛到 utils/statusBadge.of()（三页单一事实源），页内只保留业务位（canSubmit/meta）
  const sub = t.sub_status != null ? String(t.sub_status).toUpperCase() : null
  let st, meta, canSubmit = false
  if (sub === 'GRADED') {
    st = statusBadge.of('graded', t.sub_score)
    meta = '提交于 ' + fmtFull(t.submit_time)
  } else if (sub === 'REVISION' || sub === 'RETURNED') {
    // 教师退回：允许修改后重交（表单重新可编辑并回显上次内容）
    st = statusBadge.of('returned')
    meta = '提交于 ' + fmtFull(t.submit_time)
    canSubmit = true
  } else if (sub == null) {
    st = statusBadge.of(null)
    meta = '截止 ' + fmtFull(t.deadline)
    canSubmit = true  // 未提交：在线填写报告表单
  } else {
    st = statusBadge.of('submitted')
    meta = '提交于 ' + fmtFull(t.submit_time)
  }

  // 与作业同口径（2026-12-02 用户确认）：任务已归档 →「已结束」不可交（覆盖补交设置，退回态也不可重交）；
  // closed 未开补交 → 学生视角等效已结束；published/closed+allow_late 过截止未提交 → 提示可逾期补交
  const allowLate = t.allow_late === true || t.allow_late === 1
  const dl = t.deadline ? toMs(t.deadline) : null   // 2026-12-13 D30：统一时间解析口径
  const overdue = dl != null && !isNaN(dl) && dl < Date.now()
  if (t.status === 'archived' || (t.status === 'closed' && !allowLate)) {
    st = statusBadge.of('ended')
    canSubmit = false
    if (sub == null) meta = '截止 ' + fmtFull(t.deadline)
  } else if (overdue && !allowLate && (sub == null || sub === 'REVISION' || sub === 'RETURNED')) {
    // 2026-12-03 口径B对齐（与首页 loadTasks 过滤、后端 submit L158 同口径）：
    // published+过截止+未开补交 → 已结束（此前漏了这档，详情页误显示「未提交」可填表单，提交必被后端拒）；
    // 已提交/已批阅不受影响（维持原状态展示，仅未提交/退回态收已结束）
    st = statusBadge.of('ended')
    canSubmit = false
    meta = '截止 ' + fmtFull(t.deadline)
  } else if (overdue && allowLate && (sub == null || sub === 'REVISION' || sub === 'RETURNED')) {
    meta += ' · 可逾期补交'
  }
  const statusText = st.statusText
  const badge = st.badge

  // 评分标准：{"items":[{item,maxScore,keyPoints}]}
  const rubricItems = parseList(t.score_rubric).map((it) => ({
    name: (it && (it.item || it.name)) || '',
    score: it && (it.maxScore != null ? it.maxScore : it.score),
    points: (it && (it.keyPoints || it.desc)) || ''
  }))
  // 报告模板：{"sections":[{section,required}]} → 在线填写表单的小节骨架
  // 2026-11-26 教师端改造：模板文件落 MinIO，section 带 {type:'file', fileKey}（如 RESOURCE/2026/.../xx.docx）——
  // file 类小节是附件模板（学生下载查看），不是填写项，从表单骨架中排除
  const rawSections = parseList(t.report_template)
  const tplSections = rawSections.filter((s) => !(s && typeof s === 'object' && s.fileKey)).map((s) => ({
    title: typeof s === 'string' ? s : ((s && (s.section || s.title)) || ''),
    required: !!(s && typeof s === 'object' && s.required)
  }))
  // 实验模板文件：report_template 中 type==='file' 的 section（走 /files/obj/ MinIO 代理下载）
  const templateFile = rawSections.find((s) => s && typeof s === 'object' && s.fileKey) || null
  // 实验材料（2026-12-13）：后端已归一化为 {fileUrl,fileName,fileSize,objectKey}，同时兼容历史裸字符串；
  // displayName 用于展示——教师端上传时没落库原名，库里的对象名是 UUID，直接显示没有意义
  const materials = parseList(t.materials).map((m, idx) => {
    if (typeof m === 'string') {
      const n = nameOf(m)
      return { fileUrl: m, fileName: n, displayName: materialLabel(n, idx) }
    }
    const url = (m && (m.fileUrl || m.url)) || ''
    const fileName = (m && (m.fileName || m.name)) || nameOf(url)
    return {
      fileUrl: url,
      fileName,
      fileSize: m && m.fileSize,
      displayName: materialLabel(fileName, idx)
    }
  }).filter((m) => m.fileUrl)

  return {
    taskId: t.task_id,
    title: t.title || '未命名实验',
    courseName: t.course_name || '',
    weekText: t.week_num ? '第 ' + t.week_num + ' 周' : '',
    totalScore: t.total_score,
    statusText, badge, meta, canSubmit,
    subState: sub || '',  // graded / submitted / returned / ''
    subId: t.sub_id != null ? t.sub_id : null,
    versionNo: t.version_no,
    duplicateRate: t.duplicate_rate != null ? Math.round(t.duplicate_rate) : null,
    objective: t.objective || '',
    principle: t.principle || '',
    guide: t.guide || '',
    materials,
    rubricItems,
    tplSections,
    templateFile,
    startTime: fmtFull(t.start_time),
    deadline: fmtFull(t.deadline),
    lateText: t.allow_late
      ? ('允许逾期提交' + (t.late_deduct_per_day > 0 ? ' · 每逾期 1 天扣 ' + t.late_deduct_per_day + ' 分' : ''))
      : '不允许逾期提交',
    plagiarismText: t.plagiarism_check ? '开启（提交后进入 AI 查重队列）' : '关闭',
    // 我的报告内容（表 3-18 回显，待提交时为空）
    myReportSections: [],
    myDataFiles: [],
    comment: '',
    grade: '',
    annotations: []
  }
}

/** openDocument 支持的扩展名（与资源查看页同一口径） */
const OPENABLE = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf']

Page({
  data: {
    taskId: 0,
    lab: null,
    loading: true,
    // 本地报告状态（2026-12-03）：true=用户目录已有持久化报告 → 按钮切「打开实验报告」+「重新导出」
    reportLocal: false,
    // 在线填写表单草稿：{sectionTitle: content}
    draft: {}
  },

  onLoad(options) {
    const o = options || {}
    this.taskId = Number(o.taskId || 0)
    if (!this.taskId) {
      wx.showToast({ title: '缺少实验参数', icon: 'none' })
      return
    }
    this.load()
  },

  /** 每次进入/返回页面时重检本地报告（用户可能清理小程序存储，storage 记录不可全信） */
  onShow() {
    this.checkLocalReport()
  },

  /** 本报告持久化文件的用户目录路径（固定文件名：同 subId 再次导出覆盖） */
  reportLocalPath() {
    const subId = this.data.lab && this.data.lab.subId
    return subId ? wx.env.USER_DATA_PATH + '/exp_report_' + subId + '.docx' : ''
  },

  /**
   * 本地报告存在性检测（onShow 与打开前预检共用）。
   * access 失败 = 文件已被删/移动/清理 → 清 storage 记录并恢复「导出」态（静默，属正常状态流转）。
   */
  checkLocalReport() {
    const path = this.reportLocalPath()
    const key = 'exp_report_' + (this.data.lab && this.data.lab.subId)
    if (!path || !wx.getStorageSync(key)) {
      this.setData({ reportLocal: false })
      return
    }
    wx.getFileSystemManager().access({
      path: path,
      success: () => this.setData({ reportLocal: true }),
      fail: () => {
        wx.removeStorageSync(key)
        this.setData({ reportLocal: false })
      }
    })
  },

  /**
   * 导出成功后把临时文件持久化到用户目录（覆盖式：同 subId 总是最新）。
   * saveFile 失败（空间不足等）降级：不记 storage、按钮保持导出态，本次仍可临时预览。
   */
  saveReportLocal(tempFilePath, done) {
    const subId = this.data.lab && this.data.lab.subId
    const path = this.reportLocalPath()
    if (!subId || !path) return
    wx.getFileSystemManager().saveFile({
      tempFilePath: tempFilePath,
      filePath: path,
      success: () => {
        wx.setStorageSync('exp_report_' + subId, path)
        this.setData({ reportLocal: true })
        if (done) done(true, path)
      },
      fail: () => {
        if (done) done(false)
      }
    })
  },

  /** 「打开实验报告」：access 预检 → 直接打开本地文件；打开失败恢复导出态 */
  openLocalReport() {
    const path = this.reportLocalPath()
    if (!path) return
    const fs = wx.getFileSystemManager()
    fs.access({
      path: path,
      fail: () => {
        // onShow 与点击之间文件失效的窗口期兜底
        wx.removeStorageSync('exp_report_' + (this.data.lab && this.data.lab.subId))
        this.setData({ reportLocal: false })
        wx.showToast({ title: '本地文件已失效，请重新导出', icon: 'none' })
      },
      success: () => {
        wx.openDocument({
          filePath: path,
          fileType: 'docx',
          fail: () => {
            wx.removeStorageSync('exp_report_' + (this.data.lab && this.data.lab.subId))
            this.setData({ reportLocal: false })
            wx.showToast({ title: '报告打开失败，已恢复可重新导出', icon: 'none' })
          }
        })
      }
    })
  },

  /** 实验任务详情（缺口补位接口）；已提交的顺带回显报告内容与教师批阅 */
  async load() {
    this.setData({ loading: true })
    try {
      const t = await api.experiment.taskDetail(this.taskId)
      const lab = mapDetail(t || {})
      this.setData({ lab, draft: {}, loading: false })
      this.checkLocalReport() // 首次 onShow 早于本异步加载（lab 尚无 subId），此处补检
      wx.setNavigationBarTitle({ title: lab.title })
      if (lab.subId) {
        this.loadMySubmission(lab)
      }
    } catch (e) {
      // request 层已 toast（未选课 403 / 不存在 404）
      this.setData({ lab: null, loading: false })
    }
  },

  /** 表 3-18：回显我的报告内容 + 教师评语/批注/等级（best-effort，失败不影响详情展示） */
  loadMySubmission(lab) {
    api.experiment.detail(lab.subId).then((d) => {
      if (!d) return
      // 回显：按模板小节顺序取 form_data 内容
      const formData = parseFormData(d.form_data)
      const myReportSections = (lab.tplSections || []).map((s) => ({
        title: s.title,
        required: s.required,
        content: formData[s.title] != null ? String(formData[s.title]) : ''
      }))
      // 附件（/files/ 开头的是真实上传文件，可点开预览；历史数据为纯文件名）
      const myDataFiles = parseList(d.data_files).map((f) => {
        const url = typeof f === 'string' ? f : (f && f.url) || ''
        // 2026-12-13：不再直接截 URL 末段（那是对象名 UUID），改为 name → 本地映射 → 末段
        return { name: nameOf(f), url: fileUrlOf(url) }
      })
      const annotations = parseList(d.annotations).map((a) =>
        typeof a === 'string' ? a : ((a && (a.comment || a.note || a.text)) || JSON.stringify(a))
      ).filter(Boolean)
      this.setData({ 'lab.myReportSections': myReportSections })
      this.setData({ 'lab.myDataFiles': myDataFiles })
      this.setData({ 'lab.annotations': annotations })
      this.setData({ 'lab.comment': d.comment || '' })
      this.setData({ 'lab.grade': d.grade || '' })
      // 教师退回：表单重新可编辑，草稿预填上次内容（改哪里一目了然）
      if (lab.subState === 'RETURNED') {
        const draft = {}
        myReportSections.forEach((s) => { draft[s.title] = s.content })
        this.setData({ draft })
      }
    }).catch(() => {})
  },

  /**
   * 预览存储文件（2026-12-13 抽出）：服务内路径拼 FILE_BASE_URL + 带登录态下载 → 用真实文件名打开。
   * 实验材料与实验模板共用，避免两处各写一遍下载/兜底逻辑。
   */
  previewFile(fileUrl, fileName) {
    const path = String(fileUrl || '')
    if (!path) return
    const ext = (path.split('?')[0].split('.').pop() || '').toLowerCase()
    wx.showLoading({ title: '加载中…', mask: true })
    wx.downloadFile({
      // FILE_BASE_URL 不含 /api（config.js），服务内路径自带 /api/v1 前缀；代理需登录态
      url: /^https?:\/\//.test(path) ? path : FILE_BASE_URL + path,
      header: { 'Authorization': 'Bearer ' + auth.getToken(), clientType: 'mp_student' },
      success: (res) => {
        wx.hideLoading()
        if (res.statusCode !== 200) {
          wx.showToast({ title: '下载失败（' + res.statusCode + '）', icon: 'none' })
          return
        }
        // openDocument 标题取自路径末段，直传临时路径会显示 UUID，这里传真实/展示名
        fileNames.openDocument(res.tempFilePath, {
          name: fileName || nameOf(path),
          fileType: ext,
          showMenu: true,
          fail: () => wx.showToast({ title: '该格式暂不支持在线预览', icon: 'none' })
        })
      },
      fail: () => {
        wx.hideLoading()
        wx.showToast({ title: '下载失败，请检查网络', icon: 'none' })
      }
    })
  },

  /** 查看实验材料（教师端上传；后端已把裸对象名归一化为 fileUrl，可直接下载预览） */
  openMaterial(e) {
    const idx = Number(e.currentTarget.dataset.index)
    const list = (this.data.lab && this.data.lab.materials) || []
    const m = list[idx]
    if (!m || !m.fileUrl) return
    this.previewFile(m.fileUrl, m.fileName || m.displayName)
  },

  /** 查看实验模板文件（教师端上传，落 MinIO；经 /files/obj/ 代理下载后 openDocument 预览） */
  openTemplateFile() {
    const f = this.data.lab && this.data.lab.templateFile
    if (!f || (!f.fileUrl && !f.fileKey)) return
    this.previewFile(f.fileUrl || ('/api/v1/files/obj/' + f.fileKey), f.fileName || nameOf(f.fileKey))
  },

  /** 在线填写：textarea 输入 → 草稿 */
  onSectionInput(e) {
    const title = e.currentTarget.dataset.title
    this.setData({ ['draft.' + title]: e.detail.value })
  },

  /** 必填校验：缺必填小节时 toast 并返回 true（表单提交与附件提交共用，后端有同款兜底） */
  hasMissingRequired(sections) {
    const missing = sections.filter((s) => s.required && !(s.content || '').trim())
    if (missing.length) {
      wx.showToast({ title: '「' + missing[0].title + '」为必填项', icon: 'none' })
      return true
    }
    return false
  },

  /** 收集表单草稿 → 小节数组 */
  collectSections() {
    return (this.data.lab.tplSections || []).map((s) => ({
      section: s.title,
      required: s.required,
      content: this.data.draft[s.title] != null ? this.data.draft[s.title] : ''
    }))
  },

  /** 在线提交报告（表 3-17）：按模板小节收集草稿，必填校验后走 formData */
  submitReport() {
    const sections = this.collectSections()
    if (this.hasMissingRequired(sections)) return
    wx.showModal({
      title: '提交实验报告',
      content: '确定提交？提交后进入 AI 预审与查重队列，教师批阅前不允许修改。',
      success: async (r) => {
        if (!r.confirm) return
        wx.showLoading({ title: '提交中', mask: true })
        try {
          // formData 与库内 9014 同形态：{"sections":[{section,required,content}]}
          const result = await api.experiment.submit(this.taskId, {
            formData: { sections }
          })
          wx.hideLoading()
          wx.showToast({ title: (result && result.message) || '报告已提交', icon: 'none' })
          this.load()  // 刷新提交状态并回显
        } catch (e2) {
          // request 层已 toast（未选课 403 / 逾期 409 / 重复提交 409 / 必填缺失 400 等）
          wx.hideLoading()
        }
      }
    })
  },

  /**
   * 上传报告附件（表 3-17 + 通用上传 POST /api/v1/files/upload）：
   * 文件真实上传落盘后，以返回的 /files/… 地址提交附件。
   */
  uploadAttachment() {
    // 2026-12-03 解耦：附件为独立操作，不要求先填表单，也不再触发报告提交
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
      const f = res.tempFiles && res.tempFiles[0]
      if (!f) return
      // 本地预校验（2026-12-03）：与后端 ExperimentFilePolicy 同口径，不合规选完即拦，省一次上传往返
      const DOC_EXTS = ['pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'zip', 'png', 'jpg', 'jpeg', 'webp']
      const VIDEO_EXTS = ['mp4', 'mov', 'avi', 'mkv']
      const TEXT_EXTS = ['md', 'markdown', 'csv', 'html', 'htm', 'log', 'json', 'xml']
      const ext = (f.name || '').split('.').pop().toLowerCase()
      const isVideo = VIDEO_EXTS.indexOf(ext) >= 0
      const maxMB = isVideo ? 500 : 50
      if (!isVideo && DOC_EXTS.indexOf(ext) < 0 && TEXT_EXTS.indexOf(ext) < 0) {
      wx.showToast({ title: '不支持的文件格式：' + (ext || '无后缀'), icon: 'none' })
      return
      }
      if (f.size > maxMB * 1024 * 1024) {
      wx.showToast({ title: '文件超过 ' + maxMB + 'MB 上限', icon: 'none' })
      return
      }
        wx.showModal({
          title: '上传实验附件',
          content: '确定上传附件「' + f.name + '」？附件独立保存、可随时补充，不影响报告提交状态。',
          success: async (r) => {
            if (!r.confirm) return
            wx.showLoading({ title: '上传中', mask: true })
            try {
              const up = await this.uploadFile(f)
              // 独立附件接口（2026-12-03 解耦）：仅追加 data_files，不触发提交、不清空表单草稿
              const files = await api.experiment.addAttachment(this.taskId, up.url)
              const myDataFiles = (files || []).map((u) => ({ name: nameOf(u), url: fileUrlOf(u) }))
              this.setData({ 'lab.myDataFiles': myDataFiles })
              wx.hideLoading()
              wx.showToast({ title: '附件已上传', icon: 'none' })
            } catch (e2) {
              wx.hideLoading()
              if (!e2 || !e2.handled) {
                // 透出后端真实原因（如「实验已批阅，附件已锁定」「文件存储失败」）；网络层失败保持通用提示
                const msg = (e2 && e2.message && e2.message.indexOf('request:fail') < 0) ? e2.message : '附件上传失败，请重试'
                wx.showToast({ title: msg, icon: 'none' })
              }
            }
          }
        })
      }
    })
  },

  /** 上传附件 → 返回文件 URL。统一走 utils/request.js 的 upload（401 已统一拦截跳登录）。 */
  uploadFile(f) {
    // 2026-12-13：上报真实文件名（否则后端存的是微信临时名 = UUID 样式的 hex），
    // 并记到本地映射，解决"重进页面后只剩 UUID"的问题。返回 { url, name }。
    return api.courseDesign.upload(f.path, f.name).then((data) => {
      let url = ''
      if (data && data.url) url = data.url
      else if (data && data.objectKey) url = '/api/v1/files/obj/' + data.objectKey
      if (!url) throw new Error('上传失败')
      const name = (data && data.fileName) || f.name || ''
      fileNames.remember(url, name)
      return { url: url, name: name }
    })
  },

  /** 附件预览：/files/ 真实文件下载后按扩展名打开 */
  /** 删除附件（红叉，2026-12-03）：确认弹窗 → DELETE → 列表刷新；catchtap 阻断行点击预览冒泡 */
  removeAttachment(e) {
    const url = e.currentTarget.dataset.url
    if (!url) return
    const name = nameOf(url)   // 2026-12-13：确认弹窗也显示真实文件名
    wx.showModal({
      title: '删除附件',
      content: '确定删除附件「' + name + '」？',
      confirmColor: '#ef4444',
      success: async (r) => {
        if (!r.confirm) return
        wx.showLoading({ title: '删除中', mask: true })
        try {
          const files = await api.experiment.delAttachment(this.taskId, url)
          const myDataFiles = (files || []).map((u) => ({ name: nameOf(u), url: fileUrlOf(u) }))
          this.setData({ 'lab.myDataFiles': myDataFiles })
          wx.hideLoading()
          wx.showToast({ title: '附件已删除', icon: 'none' })
          // 2026-12-13：再以服务端为准回读一次。此前后端把 data_files 置 null 时，
          // MP 的 NOT_NULL 策略让"界面删掉了、库里没删"，提交后附件又冒出来；
          // 回读能让这类静默失败当场暴露，而不是拖到提交之后才发现。
          this.refreshAttachments()
        } catch (e2) {
          wx.hideLoading()
          if (!e2 || !e2.handled) {
            // 透出后端真实原因（如「实验已提交，附件不可删除」）；网络层失败保持通用提示
            const msg = (e2 && e2.message && e2.message.indexOf('request:fail') < 0) ? e2.message : '删除失败，请重试'
            wx.showToast({ title: msg, icon: 'none' })
          }
        }
      }
    })
  },

  /**
   * 附件列表以服务端为准（2026-12-13）：删除/上传后回读一次详情。
   *
   * <p>只刷新 lab.myDataFiles，不碰 draft —— 用户可能正在填写表单，
   * 不能因为删个附件就把草稿重置掉。</p>
   */
  refreshAttachments() {
    const lab = this.data.lab
    if (!lab || !lab.subId) return
    api.experiment.detail(lab.subId).then((d) => {
      if (!d) return
      const myDataFiles = parseList(d.data_files).map((f) => {
        const url = typeof f === 'string' ? f : (f && f.url) || ''
        return { name: nameOf(f), url: fileUrlOf(url) }
      })
      this.setData({ 'lab.myDataFiles': myDataFiles })
    }).catch(() => {})
  },

  openAttachment(e) {
    const url = e.currentTarget.dataset.url
    if (!url) return
    const ext = url.split('?')[0].split('.').pop().toLowerCase()
    if (!OPENABLE.includes(ext)) {
      wx.showToast({ title: '该格式暂不支持在线预览', icon: 'none' })
      return
    }
    wx.showLoading({ title: '加载中…', mask: true })
    wx.downloadFile({
      url: FILE_BASE_URL + url,
      success: (res) => {
        wx.hideLoading()
        if (res.statusCode !== 200) {
          wx.showToast({ title: '加载失败（' + res.statusCode + '）', icon: 'none' })
          return
        }
        // 2026-12-13：先复制成真实文件名再打开——wx.openDocument 的标题取自路径最后一段，
        // 直接用 tempFilePath 会显示 tmp_xxx.docx（用户感知为"文件名还是不对"）
        fileNames.nicePath(res.tempFilePath, nameOf(url)).then((path) => {
          wx.openDocument({ filePath: path, fileType: ext, fail: () => {} })
        })
      },
      fail: () => {
        wx.hideLoading()
        wx.showToast({ title: '加载失败，请检查网络', icon: 'none' })
      }
    })
  },

  /** 导出实验报告（表 3-22，Word 格式）：后端给地址则下载预览，无文件展示提示 */
  downloadReport() {
    if (!this.data.lab || !this.data.lab.subId) return
    api.experiment.report(this.data.lab.subId).then((r) => {
      if (!r || !r.url) {
        wx.showToast({ title: (r && r.message) || '报告导出失败，请稍后重试', icon: 'none' })
        return
      }
      const ext = r.url.split('?')[0].split('.').pop().toLowerCase()
      wx.showLoading({ title: '导出中…', mask: true })
      wx.downloadFile({
        url: FILE_BASE_URL + r.url,
        success: (res) => {
          wx.hideLoading()
          if (res.statusCode !== 200) {
            wx.showToast({ title: '导出失败（' + res.statusCode + '）', icon: 'none' })
            return
          }
          // 先持久化（2026-12-03）：成功→打开持久化文件（saveFile 是移动语义，
          // tempFilePath 已失效，2026-12-03 修复自动打开失败）；失败降级打开临时文件
          this.saveReportLocal(res.tempFilePath, (saved, savedPath) => {
            if (!saved) {
              wx.showToast({ title: '报告已打开（未保存到本地，下次需重新导出）', icon: 'none', duration: 2500 })
            }
            wx.openDocument({
              filePath: saved ? savedPath : res.tempFilePath,
              fileType: ext,
              fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
            })
          })
        },
        fail: () => {
          wx.hideLoading()
          wx.showToast({ title: '导出失败，请检查网络', icon: 'none' })
        }
      })
    }).catch(() => {})
  }
})
