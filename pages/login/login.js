// 登录 —— 原型：ui-prototype/mp/app-login.html（老师 / 学生身份选择 + 密码登录）
// 接入（itap-merged，M-A 已提供的接口）：
//   密码登录   POST /api/v1/auth/login → {accessToken, refreshToken, ...}（旧 itap-server 为 {token,...}，兼容取值）
// 2026-11-26：移除邮箱/手机验证码登录（验证码提交接口后端从未提供，原为无法登录的半成品）
const api = require('../../utils/api')
const auth = require('../../utils/auth')
const { BASE_URL } = require('../../utils/config')

// 身份文案配置（对齐原型 CFG）
const ROLE_CFG = {
  teacher: { ph: '工号' },
  student: { ph: '学号' }
}

// 教师端登录口：若依通用 /login，在根路径（BASE_URL 带 /api 前后缀，需去掉）。
// 2026-12-14 双端合并：教师端产物（uni-app 编译结果）整体放进 teacher/ 分包，
// 登录态沿用其内部固定读取的 App-Token，分包内 33 页鉴权逻辑一行都不用改。
const TEACHER_API_BASE = BASE_URL.replace(/\/api$/, '')
const TEACHER_LOGIN_URL = TEACHER_API_BASE + '/login'
const TEACHER_HOME = '/teacher/pages/index'

/**
 * 教师身份探测（2026-12-14）。
 *
 * <p>背景：/login 是若依通用登录口，<b>不校验角色</b> —— 学生账号同样能拿到 token
 * （实测 202300850001 返回 code=200），进了教师端只会满屏 403。
 * 这里用一条只允许 teacher 角色访问的轻量接口确认身份，把问题挡在登录环节。</p>
 *
 * @returns {Promise<boolean>} 是否确为教师
 */
function verifyTeacherRole(token) {
  return new Promise((resolve) => {
    wx.request({
      url: TEACHER_API_BASE + '/mp/teacher/schedules/current-term',
      method: 'GET',
      timeout: 10000,
      header: { 'Authorization': 'Bearer ' + token, 'X-Client-Kind': 'teacher-mp' },
      success: (res) => {
        const body = res.data || {}
        resolve(res.statusCode === 200 && body.code === 200)
      },
      // 网络抖动不阻断登录：后续接口的 401/403 会兜底
      fail: () => resolve(true)
    })
  })
}

/**
 * 教师端登录（独立于学生 request 层）。
 *
 * <p>不能用 utils/api.js 的 request：那是学生端的封装，会带学生 token 与 clientType=mp_student。
 * 这里手写 wx.request，并显式声明 X-Client-Kind: teacher-mp —— 否则后端
 * TokenService.resolveClientKind 会把 POST /login 判成 admin 端，
 * 教师登录小程序会把教师 PC 端会话踢下线。</p>
 *
 * @returns {Promise<string>} token
 */
function teacherLogin(username, password) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: TEACHER_LOGIN_URL,
      method: 'POST',
      timeout: 15000,
      header: { 'Content-Type': 'application/json', 'X-Client-Kind': 'teacher-mp' },
      data: { username: username, password: password },
      success: (res) => {
        const body = res.data || {}
        const token = body.token || body.accessToken
          || (body.data && (body.data.token || body.data.accessToken)) || ''
        if (res.statusCode === 200 && token) {
          resolve(token)
          return
        }
        reject(new Error(body.msg || ('登录失败（' + res.statusCode + '）')))
      },
      fail: () => reject(new Error('网络异常，请检查网络后重试'))
    })
  })
}

Page({
  data: {
    role: 'student',   // 身份：teacher / student（默认学生；管理员仅支持电脑端，小程序不开放）
    // 密码方式
    username: '',
    password: '',
    submitting: false
  },

  /**
   * 冷启动回到登录页即视为「本次会话结束」（2026-12-14）。
   *
   * <p>与学生端一致：登录态只服务本次运行，点「重新进入小程序」后必须重新登录，
   * 不会自动跳回上次那个端。这里顺手清掉教师端 token 与残留角色 ——
   * 否则出现「先显示登录页、随即被自动带进教师端」的观感。</p>
   */
  onLoad() {
    auth.clearTeacher()
    auth.setRole('')
  },

  // ===== 身份选择 =====
  pickRole(e) {
    this.setData({ role: e.currentTarget.dataset.role })
  },

  // ===== 输入 =====
  onUsername(e) { this.setData({ username: e.detail.value }) },
  onPassword(e) { this.setData({ password: e.detail.value }) },

  // ===== 提交登录（表 2-1 账号密码登录） =====
  async doLogin() {
    if (this.data.submitting) return
    const { role } = this.data
    const { username, password } = this.data

    if (!username.trim()) { wx.showToast({ title: '请输入' + ROLE_CFG[role].ph, icon: 'none' }); return }
    if (!password) { wx.showToast({ title: '请输入密码', icon: 'none' }); return }

    this.setData({ submitting: true })
    try {
      if (role === 'teacher') {
        console.log('[login] 教师分支 →', TEACHER_LOGIN_URL, username.trim())
        // 教师端：/login（无验证码）
        const teacherToken = await teacherLogin(username.trim(), password)
        // /login 不校验角色，这里必须自己确认：否则学生账号也能进教师端
        if (!(await verifyTeacherRole(teacherToken))) {
          auth.clearTeacher()
          wx.showModal({
            title: '不是教师账号',
            content: '该账号没有教师角色，请切换到「学生」身份登录。',
            showCancel: false
          })
          return
        }
        auth.setTeacherToken(teacherToken)
        auth.setRole('teacher')
        wx.reLaunch({
          url: TEACHER_HOME,
          fail: () => {
            // 分包还没迁入时给出明确提示，而不是白屏
            wx.showModal({
              title: '教师端尚未接入',
              content: '教师端分包（teacher/）还没有迁移到本工程，请先完成产物迁移步骤。',
              showCancel: false
            })
          }
        })
        return
      }

      // 学生端：api.auth.login 内部已带 clientType:'mp_student'
      console.log('[login] 学生分支 →', '/api/v1/auth/login', username.trim())
      const data = await api.auth.login({ username: username.trim(), password })
      // itap-merged（M-A 实现）返回 accessToken；旧 itap-server 返回 token —— 两者兼容
      const token = (data && (data.accessToken || data.token)) || ''
      if (!token) { wx.showToast({ title: '登录响应异常', icon: 'none' }); return }

      // 2026-12-14 修复：学生登录接口不校验角色，教师账号会回传 role=teacher。
      // 旧代码 auth.setRole(data.role || role) 会用服务端值覆盖用户所选身份，
      // 造成「选学生 → 跳学生首页，但本地角色被记成 teacher」的脏状态。
      // 现在身份不符就拦下，并把选择器切到正确身份，用户再点一次即可。
      const serverRole = (data && data.role) || ''
      if (serverRole && serverRole !== 'student') {
        console.warn('[login] 身份不匹配：所选=student，服务端返回=%s', serverRole)
        wx.showModal({
          title: '身份不匹配',
          content: '该账号是教师账号，请切换到「老师」身份后登录。',
          showCancel: false
        })
        this.setData({ role: serverRole })
        return
      }

      auth.setToken(token)
      auth.setRole('student')
      wx.reLaunch({ url: '/pages/home/home' })
    } catch (e) {
      // 学生端失败由 request 层统一 toast；教师端在这里兜底提示
      if (role === 'teacher') {
        wx.showToast({ title: (e && e.message) || '登录失败', icon: 'none' })
      }
    } finally {
      this.setData({ submitting: false })
    }
  }
})
