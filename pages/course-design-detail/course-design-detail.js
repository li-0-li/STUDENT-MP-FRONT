// 课程设计（大作业）详情 + 提交 —— 对接学生端 /api/v1/course-designs/{id}/**
// 教师端发布契约：/api/v1/teacher/course-designs/**（paper JSON 对象：背景/目标/任务/要求/
// 交付物/评分细则/模板/分组方式）。学生提交：status=submitted，教师人工评分，不进 AI 批改链路。
const api = require('../../utils/api')
const { FILE_BASE_URL } = require('../../utils/config')
const fileNames = require('../../utils/file-names')   // 2026-12-13：附件真名（上传上报 + 打开文档显示）

const MAX_FILES = 10
const MAX_FILE_BYTES = 50 * 1024 * 1024
const OPENABLE = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'jpg', 'jpeg', 'png']

function fmtSize(n) {
  if (!n) return ''
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}

function statusInfo(status, score) {
  switch (status) {
    case 'returned': return { text: '已退回', badge: 'badge-error', editable: true }
    case 'submitted': return { text: '已提交 · 待批改', badge: 'badge-info', editable: false }
    case 'queued':
    case 'grading':
    case 'manual': return { text: '批改中', badge: 'badge-info', editable: false }
    case 'appealing': return { text: '申诉中', badge: 'badge-info', editable: false }
    case 'finished':
    case 'graded': return { text: score != null ? '已批改 ' + score + ' 分' : '已批改', badge: 'badge-success', editable: false }
    default: return { text: '未提交', badge: 'badge-warning', editable: true }
  }
}

Page({
  data: {
    designId: null,
    design: null,
    st: { text: '加载中', badge: '', editable: false },
    submission: null,
    answers: [],
    textContent: '',
    files: [],
    uploading: false,
    submitting: false,
    loading: true,
    failed: false
  },

  onLoad(options) {
    const id = Number(options.designId)
    if (!id) {
      this.setData({ loading: false, failed: true })
      wx.showToast({ title: '缺少课程设计编号', icon: 'none' })
      return
    }
    this.designId = id
    this.setData({ designId: id })
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(function () { wx.stopPullDownRefresh() })
  },

  async load() {
    this.setData({ loading: true, failed: false })
    try {
      const design = await api.courseDesign.detail(this.designId)
      if (!design) throw new Error('课程设计不存在')
      const sub = await api.courseDesign.mySubmission(this.designId).catch(function () { return null })
      // 2026-12-13 D22：为每条作答补稳定 wx:key（后端 answers 无统一主键，
      // 原 wx:key 用 name 在「同名附件 / 无 name」时重复，节点复用会串内容）
      const answers = ((sub && sub.answers) || []).map(function (a, i) {
        return Object.assign({}, a, { _k: 'a' + i })
      })
      this.setData({
        design: design,
        submission: sub,
        st: statusInfo(design.myStatus, sub && sub.score),
        answers: answers,
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false, failed: true })
      wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
    }
  },

  onTextInput(e) {
    this.setData({ textContent: e.detail.value })
  },

  /** 从聊天/微信文件选择附件（≤10 个，单个 ≤50MB） */
  chooseFiles() {
    const that = this
    const remain = MAX_FILES - this.data.files.length
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 ' + MAX_FILES + ' 个附件', icon: 'none' })
      return
    }
    wx.chooseMessageFile({
      count: remain,
      type: 'file',
      success(res) {
        const picked = (res.tempFiles || []).filter(function (f) {
          if (f.size > MAX_FILE_BYTES) {
            wx.showToast({ title: '单个文件不能超过 50MB', icon: 'none' })
            return false
          }
          return true
        })
        if (!picked.length) return
        that.uploadFiles(picked)
      }
    })
  },

  async uploadFiles(files) {
    this.setData({ uploading: true })
    let uploaded = 0
    let failed = 0
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        wx.showLoading({ title: '上传 ' + (i + 1) + '/' + files.length, mask: true })
        try {
          // 2026-12-13：上报真实文件名（后端据此写 resource_file.file_name，下载/教师端显示真名）
          const data = await api.courseDesign.upload(f.path, f.name)
          const objectKey = data && (data.objectKey || data.object_key)
          if (!objectKey) throw new Error('上传返回缺少 objectKey')
          // 2026-12-13：成功的立即回填，中途失败不再丢弃已上传文件（报告 D32）
          const item = { name: f.name || '附件', objectKey: objectKey, size: f.size || 0 }
          this.setData({ files: this.data.files.concat([item]) })
          uploaded++
        } catch (e) {
          failed++
        }
      }
      wx.hideLoading()
      wx.showToast({
        title: failed ? ('成功 ' + uploaded + ' 个，失败 ' + failed + ' 个请重试') : '附件已就绪',
        icon: failed ? 'none' : 'success'
      })
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
    } finally {
      this.setData({ uploading: false })
    }
  },

  removeFile(e) {
    const i = Number(e.currentTarget.dataset.index)
    const files = this.data.files.slice()
    files.splice(i, 1)
    this.setData({ files: files })
  },

  /** 预览附件/模板：objectKey → /api/v1/files/obj/... */
  openFile(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return
    const wantName = e.currentTarget.dataset.name || key
    const ext = String(wantName).split('.').pop().toLowerCase()
    wx.showLoading({ title: '打开中', mask: true })
    wx.downloadFile({
      url: FILE_BASE_URL + '/api/v1/files/obj/' + key,
      success(res) {
        wx.hideLoading()
        if (res.statusCode !== 200) {
          wx.showToast({ title: '下载失败', icon: 'none' })
          return
        }
        if (OPENABLE.indexOf(ext) < 0) {
          wx.showToast({ title: '暂不支持预览该格式', icon: 'none' })
          return
        }
        // 2026-12-13：复制成真实文件名再打开（openDocument 标题取自路径末段，否则显示 tmp_xxx）
        fileNames.nicePath(res.tempFilePath, wantName).then(function (path) {
          wx.openDocument({ filePath: path, fileType: ext, fail: function () {} })
        })
      },
      fail: function () {
        wx.hideLoading()
        wx.showToast({ title: '下载失败', icon: 'none' })
      }
    })
  },

  submit() {
    const that = this
    const text = (this.data.textContent || '').trim()
    const files = this.data.files || []
    if (!text && !files.length) {
      wx.showToast({ title: '请填写设计说明或上传附件', icon: 'none' })
      return
    }
    const answers = []
    if (text) answers.push({ type: 'text', name: '设计说明', content: text })
    files.forEach(function (f) {
      answers.push({ type: 'file', name: f.name, objectKey: f.objectKey, size: f.size })
    })
    wx.showModal({
      title: '提交课程设计',
      content: '确定提交《' + that.data.design.title + '》？提交后需教师退回才能修改。',
      success: async function (res) {
        if (!res.confirm) return
        that.setData({ submitting: true })
        wx.showLoading({ title: '提交中', mask: true })
        try {
          await api.courseDesign.submit(that.designId, { answers: answers })
          wx.hideLoading()
          wx.showToast({ title: '已提交，等待教师批改', icon: 'success' })
          that.setData({ textContent: '', files: [], submitting: false })
          that.load()
        } catch (e) {
          wx.hideLoading()
          that.setData({ submitting: false })
          wx.showToast({ title: (e && e.message) || '提交失败', icon: 'none' })
        }
      }
    })
  }
})
