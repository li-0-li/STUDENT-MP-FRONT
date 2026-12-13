/**
 * URL 参数安全解码（2026-12-13，报告 D25）。
 *
 * 背景：页面 onLoad 里直接 decodeURIComponent(options.xxx)，当分享/跳转参数含畸形
 * 百分号（如孤立的 % 或非法的 %E4）时会抛 URIError，异常中断 onLoad，页面白屏。
 *
 * 约定：解码失败时回退原值（保留可读信息，不显示空白），并输出告警日志便于排查。
 */
function safeDecode(v) {
  if (v == null || v === '') return ''
  try {
    return decodeURIComponent(String(v))
  } catch (e) {
    console.warn('[safeDecode] 参数解码失败，回退原值:', v)
    return String(v)
  }
}

module.exports = { safeDecode }
