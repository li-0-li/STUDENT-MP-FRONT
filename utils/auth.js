// 登录态存储（token / role）。
// 2026-12-13（报告 D18/D24）：
//   ① 原 getRole 从未被任何页面调用，删除以免误导（角色以登录接口返回为准，不落本地作鉴权依据）；
//   ② 空的 catch 全部补一条 warn，存储异常时至少能在控制台定位，业务行为不变（仍静默降级）。
const TOKEN_KEY = 'itap_token'
const ROLE_KEY = 'itap_role'

// 教师端登录态：教师端产物（uni-app 编译结果）内部固定读 `App-Token`，
// 改名会让分包里 33 页的鉴权全部失效，因此这里保持同一个 key 与之共用。
const TEACHER_TOKEN_KEY = 'App-Token'

function getToken() {
  try { return wx.getStorageSync(TOKEN_KEY) || '' } catch (e) { console.warn('[auth] 读取 token 失败:', e && e.message); return '' }
}
function setToken(token) {
  try { wx.setStorageSync(TOKEN_KEY, token) } catch (e) { console.warn('[auth] 写入 token 失败:', e && e.message) }
}
function getTeacherToken() {
  try { return wx.getStorageSync(TEACHER_TOKEN_KEY) || '' } catch (e) { console.warn('[auth] 读取教师 token 失败:', e && e.message); return '' }
}
function setTeacherToken(token) {
  try { wx.setStorageSync(TEACHER_TOKEN_KEY, token) } catch (e) { console.warn('[auth] 写入教师 token 失败:', e && e.message) }
}
/**
 * 当前身份：'teacher' | 'student'。
 * 2026-12-14 恢复：此前删除是因为「角色以登录接口返回为准」，
 * 现在登录页要按角色分流到两个分包、启动时也要据此决定首屏，必须落本地。
 */
function getRole() {
  try { return wx.getStorageSync(ROLE_KEY) || '' } catch (e) { console.warn('[auth] 读取 role 失败:', e && e.message); return '' }
}
function setRole(role) {
  try { wx.setStorageSync(ROLE_KEY, role) } catch (e) { console.warn('[auth] 写入 role 失败:', e && e.message) }
}
function clear() {
  try { wx.removeStorageSync(TOKEN_KEY); wx.removeStorageSync(ROLE_KEY) } catch (e) { console.warn('[auth] 清理登录态失败:', e && e.message) }
}
/** 只清教师端登录态：切换身份时不能把另一端也踢掉 */
function clearTeacher() {
  try { wx.removeStorageSync(TEACHER_TOKEN_KEY) } catch (e) { console.warn('[auth] 清理教师登录态失败:', e && e.message) }
}

module.exports = { getToken, setToken, getTeacherToken, setTeacherToken, getRole, setRole, clear, clearTeacher }
