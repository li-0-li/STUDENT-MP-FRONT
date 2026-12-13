/**
 * 统一请求封装 —— 与 web/src/api/http.ts 行为一致：
 *   注入 Authorization、解包 {code,message,data}、401 跳登录、统一错误提示。
 */
const { BASE_URL } = require('./config')
const auth = require('./auth')

function request(method, url, data, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: BASE_URL + url,
      method,
      timeout: 120000, // AI 答疑本地模型推理较慢，放宽到 120s（默认 60s 会掐断长回答）
      data,
      header: Object.assign(
        { 'Content-Type': 'application/json' },
        auth.getToken() ? { Authorization: 'Bearer ' + auth.getToken() } : {},
        options.header || {}
      ),
      success(res) {
        const body = res.data
        if (!body || typeof body.code !== 'number') return resolve(body)

        if (body.code === 0) return resolve(body.data)

        if (body.code === 401) {
          // 已持令牌 → 令牌失效，清缓存跳登录页；未持令牌（如登录时密码错误）→ 仅提示
          if (auth.getToken()) {
            auth.clear()
            wx.reLaunch({ url: '/pages/login/login' })
          } else if (!options.silent) {
            wx.showToast({ title: body.message || '登录已失效', icon: 'none' })
          }
          return reject(new Error(body.message || '登录已失效'))
        }

        if (!options.silent) wx.showToast({ title: body.message || '请求失败', icon: 'none' })
        reject(new Error(body.message || '请求失败'))
      },
      fail(err) {
        if (!options.silent) wx.showToast({ title: '网络异常，请稍后重试', icon: 'none' })
        reject(err)
      }
    })
  })
}

module.exports = {
  get: (url, params, opt) => request('GET', url, params, opt),
  post: (url, data, opt) => request('POST', url, data, opt),
  put: (url, data, opt) => request('PUT', url, data, opt),
  del: (url, params, opt) => request('DELETE', url, params, opt),
  upload(url, filePath, name = 'file', extra = {}) {
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: BASE_URL + url,
        filePath,
        name,
        formData: extra,
        header: Object.assign(
          { clientType: 'mp_student' },
          auth.getToken() ? { Authorization: 'Bearer ' + auth.getToken() } : {}
        ),
        success(res) {
          let body = null
          try { body = JSON.parse(res.data) } catch (e) { /* 非 JSON 响应按失败处理 */ }
          if (body && (body.code === 0 || body.code === 200)) { resolve(body.data); return }
          // 401 与 request() 同口径：清登录态跳登录页，reject 标记 handled 供调用方跳过重复 toast
          if (body && body.code === 401 && auth.getToken()) {
            auth.clear()
            wx.reLaunch({ url: '/pages/login/login' })
            reject(Object.assign(new Error(body.message || body.msg || '登录已失效'), { handled: true }))
            return
          }
          const msg = (body && (body.message || body.msg)) || '上传失败，请重试'
          wx.showToast({ title: msg, icon: 'none' })
          reject(new Error(msg))
        },
        fail: () => {
          wx.showToast({ title: '网络异常，请稍后重试', icon: 'none' })
          reject(new Error('上传失败，请检查网络'))
        }
      })
    })
  }
}