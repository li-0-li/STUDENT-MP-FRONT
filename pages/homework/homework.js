// 我的作业 —— 原型：ui-prototype/mp/app-homework.html
// UI 设计 7.8（2026-10-28 改版）：页签「待提交 / 未批改 / 已批改 / 申诉」，
//   且页面同时收录课程实验（作业+实验统一分组）。
// 接入：
//   api.homework.list —— GET /api/v1/assignments（表 3-5 作业列表）
//     myStatus：null=未提交；draft/submitted/queued/grading/manual/graded/finished/appealing/returned
//   api.experiment.list —— GET /api/v1/experiments（实验任务列表，下划线出参）
//     sub_status：null=未提交；submitted/revision/graded
// 分组口径：
//   待提交 = 作业未交/草稿/退回 + 实验未交/退回；
//   未批改 = 已提交但未出分（作业 submitted/queued/grading/manual + 实验 submitted）；
//   已批改 = 作业 finished/graded + 实验 graded；
//   申诉   = 作业 appealing。
// 说明：后端 status 筛选仅支持单值，而页签需覆盖多个 myStatus 值，
//   故作业一次拉全量（pageSize=100 上限）后前端分组；实验列表本就全量（上限 100）。
const api = require('../../utils/api')
const statusBadge = require('../../utils/statusBadge')
const { toMs } = require('../../utils/date-format')   // 2026-12-13 D30：统一时间解析口径

// 状态页签（2026-10-28：待提交 / 未批改 / 已批改 / 申诉）
const STATUS_TABS = [
  { key: 'pending', label: '未提交' },
  { key: 'ungraded', label: '待批改' },
  { key: 'graded', label: '已批改' },
  { key: 'appeal', label: '申诉' }
]

const EMPTY_TEXT = {
  pending: '暂无未提交的作业和实验',
  ungraded: '暂无已提交待批改的作业和实验',
  graded: '暂无已批改的作业和实验',
  appeal: '暂无申诉中的作业'
}

/** 截止时间 → 「MM-DD HH:mm」 */
function fmtShort(iso) {
  return iso ? String(iso).replace('T', ' ').slice(5, 16) : ''
}

/** 距截止剩余时间提示（iOS 兼容：- 和 T 替换为 / 与空格） */
function remainTip(deadline) {
  if (!deadline) return { extra: '', extraWarn: false }
  const t = new Date(toMs(deadline))
  if (isNaN(t.getTime())) return { extra: '', extraWarn: false }
  const ms = t.getTime() - Date.now()
  if (ms <= 0) return { extra: '已截止', extraWarn: false }
  const h = Math.floor(ms / 3600000)
  const d = Math.floor(h / 24)
  const txt = d > 0 ? '剩余 ' + d + ' 天 ' + (h % 24) + ' 小时' : '剩余 ' + h + ' 小时'
  return { extra: txt, extraWarn: ms < 48 * 3600000 }
}

/** 作业行 → 卡片视图（status 为页签分组：pending / ungraded / graded / appeal） */
function mapAssignment(it) {
  const ms = it.myStatus
  const weekMeta = '第 ' + (it.weekNum || '—') + ' 周 · 总分 ' + (it.totalScore || '—')
  let status, statusText, badge, meta = weekMeta, extra = '', extraWarn = false, score = ''
  let ended = false // 是否不能提交（已结束/已截止未开补交）——供列表沉底排序；声明在函数级，避免块作用域引用错误

  if (ms == null || ms === 'draft' || ms === 'returned') {
    status = 'pending'
    // 2026-12-03 标识统一：文案/色值收敛到 utils/statusBadge（草稿细分不再单独展示，详情页可查）
    const st = statusBadge.of(ms === 'returned' ? 'returned' : null)
    statusText = st.statusText
    badge = st.badge
    meta = '截止 ' + fmtShort(it.deadline)
    // 口径 B（2026-12-02 用户确认）：archived 标「已结束」不可交；closed+开启补交可交并标识；
    // 已逾期未开启补交的标「已截止」（2026-12-02 用户确认：不能提交的标识只保留最简文案）
    const tip = remainTip(it.deadline)
    const overdue = tip.extra === '已截止'
    if (it.status === 'archived') {
      statusText = statusBadge.of('ended').statusText
      badge = statusBadge.of('ended').badge
      extra = '已截止'
      ended = true
    } else if (overdue && it.allowLate === true) {
      meta = '截止 ' + fmtShort(it.deadline) + ' · 可逾期补交'
    } else if (overdue) {
      // closed 未开补交：学生视角与已归档等效，统一标「已结束」（2026-12-02 用户确认）
      statusText = statusBadge.of('ended').statusText
      badge = statusBadge.of('ended').badge
      ended = true
    } else {
      extra = tip.extra
      extraWarn = tip.extraWarn
    }
  } else if (ms === 'appealing') {
    status = 'appeal'
    statusText = statusBadge.of('appealing').statusText
    badge = statusBadge.of('appealing').badge
    extra = '教师将在 2 个工作日内复核'
  } else if (ms === 'graded' || ms === 'finished') {
    status = 'graded'
    statusText = statusBadge.of('graded', it.myScore).statusText
    badge = statusBadge.of('graded', it.myScore).badge
    score = it.myScore != null ? String(it.myScore) : ''
    extra = it.isLate ? '逾期提交' : ''
  } else {
    // submitted / queued / grading / manual：已提交等待批改 →「未批改」页签
    status = 'ungraded'
    statusText = statusBadge.of('submitted').statusText
    badge = statusBadge.of('submitted').badge
    meta = '截止 ' + fmtShort(it.deadline)
  }

  return {
    id: 'hw-' + it.assignmentId,
    kind: '作业',
    title: it.title || '未命名作业',
    courseId: it.courseId || 0,
    courseName: it.courseName || '',
    status, statusText, badge, meta, extra, extraWarn, score,
    // 排序辅助（2026-12-02：不能提交的沉底）——_ended=已结束/已截止；_dl=截止时间戳
    _ended: ended,
    _dl: it.deadline ? (toMs(it.deadline) || Infinity) : Infinity,
    url: '/pages/submission/submission?id=' + it.assignmentId
  }
}

/** 实验行 → 卡片视图（sub_status 大小写不敏感，lab 页同口径；2026-12-02 与作业同口径：archived/closed 无补交 = 已结束沉底） */
function mapExperiment(t) {
  const sub = t.sub_status != null ? String(t.sub_status).toUpperCase() : null
  let status, statusText, badge, meta = '', score = ''
  // 与作业同口径（2026-12-02）：任务归档（archived）→「已结束」不可交，覆盖补交设置；
  // closed 未开补交 → 学生视角等效已结束；published/closed+allow_late 过截止 → 可逾期补交
  const dl = t.deadline ? toMs(t.deadline) : Infinity
  const overdue = dl != null && dl < Date.now()
  const allowLate = t.allow_late === true || t.allow_late === 1
  const closedLateOk = (t.status === 'closed' || t.status === 'published') && allowLate

  if (t.status === 'archived' || (t.status === 'closed' && !allowLate)
      // 2026-12-03 口径B对齐（与详情页/后端 submit 同口径）：published+过截止+未开补交 → 已结束（仅未提交/退回态收）
      || (overdue && !allowLate && (sub == null || sub === 'REVISION' || sub === 'RETURNED'))) {
    status = 'pending'
    statusText = statusBadge.of('ended').statusText
    badge = statusBadge.of('ended').badge
    meta = '截止 ' + fmtShort(t.deadline)
  } else if (sub == null) {
    status = 'pending'
    statusText = statusBadge.of(null).statusText
    badge = statusBadge.of(null).badge
    meta = '截止 ' + fmtShort(t.deadline) + (overdue && closedLateOk ? ' · 可逾期补交' : '')
  } else if (sub === 'GRADED') {
    status = 'graded'
    statusText = statusBadge.of('graded', t.sub_score).statusText
    badge = statusBadge.of('graded', t.sub_score).badge
    score = t.sub_score != null ? String(t.sub_score) : ''
    meta = '提交于 ' + fmtShort(t.submit_time)
  } else if (sub === 'REVISION' || sub === 'RETURNED') {
    status = 'pending'
    statusText = statusBadge.of('returned').statusText
    badge = statusBadge.of('returned').badge
    meta = '提交于 ' + fmtShort(t.submit_time)
  } else {
    // submitted：已提交待教师批阅 →「未批改」页签
    status = 'ungraded'
    statusText = statusBadge.of('submitted').statusText
    badge = statusBadge.of('submitted').badge
    meta = '提交于 ' + fmtShort(t.submit_time)
  }

  const ended = statusText === statusBadge.of('ended').statusText
  return {
    id: 'exp-' + t.task_id,
    kind: '实验',
    title: t.title || '未命名实验',
    courseId: t.course_id || 0,
    courseName: t.course_name || '',
    status, statusText, badge, meta, extra: '', extraWarn: false, score,
    // 排序辅助（实验无独立「已结束」态标记，借 statusText 判定）——_ended=已结束；_dl=截止时间戳
    _ended: ended,
    _dl: dl == null || isNaN(dl) ? Infinity : dl,
    url: '/pages/experiment-detail/experiment-detail?taskId=' + t.task_id
  }
}

/** 2026-12-08 课程设计（大作业）行 → 卡片视图（与作业/实验统一四页签） */
function mapCourseDesign(it) {
  const ms = it.myStatus != null ? String(it.myStatus).toLowerCase() : ''
  let status, statusText, badge
  if (!ms || ms === 'not_submitted' || ms === 'draft' || ms === 'returned') {
    status = 'pending'
    statusText = ms === 'returned' ? '已退回' : '未提交'
    badge = ms === 'returned' ? 'badge-error' : 'badge-warning'
  } else if (ms === 'finished' || ms === 'graded') {
    status = 'graded'; statusText = '已批改'; badge = 'badge-success'
  } else if (ms === 'appealing') {
    status = 'appeal'; statusText = '申诉中'; badge = 'badge-info'
  } else {
    status = 'ungraded'; statusText = '待批改'; badge = 'badge-info'
  }
  const dl = toMs(it.deadline)
  return {
    id: 'cd-' + it.designId,
    kind: '课程设计',
    title: it.title || '未命名课程设计',
    courseId: it.courseId,
    courseName: it.courseName || '',
    meta: '截止 ' + (it.deadline || '—') + ' · 满分 ' + (it.totalScore || 100),
    status, statusText, badge,
    score: it.score,
    extra: '', extraWarn: false,
    _dl: isNaN(dl) ? Infinity : dl,
    _ended: !isNaN(dl) && dl < Date.now() && it.allowLate !== true,
    url: '/pages/course-design-detail/course-design-detail?designId=' + it.designId
  }
}

Page({
  data: {
    tabs: [],           // [{key,label,active}]
    courseOptions: [],  // 课程筛选下拉：[{id, name}]，id=0 表示全部（2026-11-11 新增）
    courseIndex: 0,     // 当前选中课程（picker 索引）
    current: 'pending', // 当前状态页签
    list: [],           // 筛选后的作业/实验列表
    emptyText: '',
    loading: true
  },

  onLoad() {
    this.all = []        // 全量作业+实验（已映射为卡片视图）
    this._firstShow = true
    this.setData({
      tabs: STATUS_TABS.map(t => ({ key: t.key, label: t.label, active: t.key === this.data.current }))
    })
    this.loadAll()
  },

  // 从提交/详情页返回后刷新状态（首次 onShow 跳过，避免与 onLoad 重复请求）
  onShow() {
    if (this._firstShow) { this._firstShow = false; return }
    this.loadAll()
  },

  /** 作业全量 + 实验全量 → 统一映射后按页签分组；并行拉我的课程供筛选下拉 */
  async loadAll() {
    // 2026-12-13（报告 D26）：下拉刷新与切换页签可能并发，先返回的旧结果不得覆盖新结果
    const seq = (this._loadSeq = (this._loadSeq || 0) + 1)
    this.setData({ loading: true })
    const all = []
    try {
      const data = await api.homework.list({ page: 1, pageSize: 100 })
      ;(((data && data.list) || [])).forEach((it) => all.push(mapAssignment(it)))
    } catch (e) {
      // request 层已 toast，实验部分照常
      console.warn('[homework] 作业列表加载失败:', e && e.message)
    }
    try {
      const exps = await api.experiment.list()
      ;(Array.isArray(exps) ? exps : []).forEach((it) => all.push(mapExperiment(it)))
    } catch (e) {
      // request 层已 toast，作业部分照常
      console.warn('[homework] 实验列表加载失败:', e && e.message)
    }
    // 2026-12-08 课程设计：与作业/实验统一分组，点进独立详情/提交页
    try {
      const cds = await api.courseDesign.list({ page: 1, pageSize: 100 })
      ;(((cds && cds.list) || [])).forEach((it) => all.push(mapCourseDesign(it)))
    } catch (e) {
      // request 层已 toast，不影响其它任务
      console.warn('[homework] 课程设计列表加载失败:', e && e.message)
    }
    if (seq !== this._loadSeq) return
    this.all = all
    // 课程筛选下拉（2026-11-11）：全部 + 我选的各门课程
    let courseOptions = [{ id: 0, name: '全部课程' }]
    try {
      const mine = await api.course.listMine({ page: 1, pageSize: 100 })
      const rows = (mine && (mine.list || mine)) || []
      courseOptions = courseOptions.concat(rows.map((c) => ({ id: c.courseId, name: c.courseName || '未命名课程' })))
    } catch (e) {
      // request 层已 toast，下拉回落「全部课程」
      console.warn('[homework] 我的课程加载失败，筛选回落全部:', e && e.message)
    }
    // 作业列表接口不返回课程名，用「我的课程」表回填展示
    const nameById = {}
    courseOptions.forEach((c) => { nameById[c.id] = c.name })
    all.forEach((it) => { if (!it.courseName && it.courseId) it.courseName = nameById[it.courseId] || '' })
    this.setData({ courseOptions, loading: false })
    this.applyFilter(this.data.current, true)
  },

  /** 课程筛选切换（2026-11-11）：重套当前页签过滤 */
  onCourseChange(e) {
    this.setData({ courseIndex: Number(e.detail.value) || 0 })
    this.applyFilter(this.data.current, true)
  },

  /** 状态页签切换（待提交 / 未批改 / 已批改 / 申诉） */
  switchTab(e) {
    this.applyFilter(e.currentTarget.dataset.key)
  },

  applyFilter(key, force) {
    if (!key) key = 'pending'
    if (key === this.data.current && !force && this.data.tabs.length) return
    const opt = (this.data.courseOptions || [])[this.data.courseIndex] || { id: 0 }
    const filtered = this.all.filter(h => h.status === key && (opt.id === 0 || h.courseId === opt.id))
    // 排序（2026-12-02 用户确认）：不能提交的（已结束/已截止）排最下面；
    // 其余按截止时间升序——最近要交的排最前
    filtered.sort((a, b) => {
      if ((a._ended ? 1 : 0) !== (b._ended ? 1 : 0)) return (a._ended ? 1 : 0) - (b._ended ? 1 : 0)
      return (a._dl || Infinity) - (b._dl || Infinity)
    })
    this.setData({
      current: key,
      tabs: STATUS_TABS.map(t => ({ key: t.key, label: t.label, active: t.key === key })),
      list: filtered,
      emptyText: EMPTY_TEXT[key] || '暂无作业'
    })
  },

  /** 点击条目 → 作业提交页 / 实验详情页 / 课程设计详情页（已批改可查看评语） */
  goDetail(e) {
    const url = e.currentTarget.dataset.url
    wx.navigateTo({ url })
  }
})
