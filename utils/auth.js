// 登录态存储（token / role）。
// 2026-12-13（报告 D18/D24）：
//   ① 原 getRole 从未被任何页面调用，删除以免误导（角色以登录接口返回为准，不落本地作鉴权依据）；
//   ② 空的 catch 全部补一条 warn，存储异常时至少能在控制台定位，业务行为不变（仍静默降级）。
const TOKEN_KEY = 'itap_token'
const ROLE_KEY = 'itap_role'

function getToken() {
  try { return wx.getStorageSync(TOKEN_KEY) || '' } catch (e) { console.warn('[auth] 读取 token 失败:', e && e.message); return '' }
}
function setToken(token) {
  try { wx.setStorageSync(TOKEN_KEY, token) } catch (e) { console.warn('[auth] 写入 token 失败:', e && e.message) }
}
function setRole(role) {
  try { wx.setStorageSync(ROLE_KEY, role) } catch (e) { console.warn('[auth] 写入 role 失败:', e && e.message) }
}
function clear() {
  try { wx.removeStorageSync(TOKEN_KEY); wx.removeStorageSync(ROLE_KEY) } catch (e) { console.warn('[auth] 清理登录态失败:', e && e.message) }
}

module.exports = { getToken, setToken, setRole, clear }
