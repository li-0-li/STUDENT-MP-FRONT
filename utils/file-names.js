/**
 * 附件 URL → 原始文件名 映射（2026-12-13，修复"附件显示 UUID"问题）。
 *
 * 背景：实验/作业附件的 data_files、attachment 字段在库里只存 URL 字符串（List<String>），
 * 拿不到展示名；而服务端物理对象名是 UUID，微信 wx.uploadFile 的 multipart 文件名又是
 * 临时文件名（32 位 hex），此前从未上报真实文件名，导致页面重进后只能显示 UUID。
 *
 * 对策：
 *   1. 上传时把 chooseMessageFile 的 name 通过 originalName 上报，后端将其写入
 *      resource_file.file_name 并随上传响应返回（真名的权威来源）；
 *   2. 上传成功后在这里记一份 URL→真名 的本地映射，页面重进时用它回显真名；
 *   3. 两处都拿不到时才退回 URL 末段（历史数据无法找回真名）。
 *
 * 注意：仅用于展示，不参与鉴权/下载逻辑；临时文件名（32 位 hex）不记，避免把垃圾值当真名。
 */
const KEY = 'mp_file_names_v1'
const MAX_ENTRIES = 200
// 微信临时文件名形如 7a32c68e991e473cb2f2d87a22ddfc20.docx，比对时排除
const TEMP_NAME_RE = /^[0-9a-f]{32}(\.[a-z0-9]{1,8})?$/i

function normalize(url) {
  if (!url || typeof url !== 'string') return ''
  // 去掉 query（同一个对象可能带 ?name= 之类参数被当成不同 key）
  return url.split('?')[0].trim()
}

function isTempName(name) {
  return !name || TEMP_NAME_RE.test(String(name).trim())
}

function loadAll() {
  try {
    const raw = wx.getStorageSync(KEY)
    return raw && typeof raw === 'object' ? raw : {}
  } catch (e) {
    console.warn('[file-names] 读取本地文件名映射失败:', e && e.message)
    return {}
  }
}

function saveAll(map) {
  try {
    wx.setStorageSync(KEY, map)
  } catch (e) {
    // 超限/存储异常只影响回显，不影响上传与提交，降级忽略
    console.warn('[file-names] 写入本地文件名映射失败:', e && e.message)
  }
}

/** 记住某个附件 URL 对应的真实文件名 */
function remember(url, name) {
  const key = normalize(url)
  if (!key || isTempName(name)) return
  const map = loadAll()
  if (map[key] === name) return
  map[key] = String(name).trim()
  const keys = Object.keys(map)
  if (keys.length > MAX_ENTRIES) {
    keys.slice(0, keys.length - MAX_ENTRIES).forEach(function (k) { delete map[k] })
  }
  saveAll(map)
}

/** 取某个附件 URL 的真实文件名；没有则返回 '' */
function getName(url) {
  const key = normalize(url)
  if (!key) return ''
  const map = loadAll()
  const hit = map[key]
  if (hit) return hit
  // 兜底：URL 可能是完整地址而记录的是相对路径（或反之），按后缀再匹配一次
  const tail = key.substring(key.lastIndexOf('/') + 1)
  if (!tail) return ''
  const keys = Object.keys(map)
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].substring(keys[i].lastIndexOf('/') + 1) === tail) return map[keys[i]]
  }
  return ''
}

/**
 * 把临时文件复制成"可读文件名"的本地路径（2026-12-13，从 messages.js 抽取复用）。
 *
 * 用途：
 *   1) 上传前——wx.uploadFile 用 filePath 的 basename 作 multipart 文件名，临时文件是随机串；
 *   2) 打开文档前——wx.openDocument 的标题取自文件路径最后一段，不复制就会显示 tmp_xxx.docx。
 * 失败一律回退原路径，保证业务流程不中断。
 */
function nicePath(filePath, wantName) {
  return new Promise(function (resolve) {
    try {
      const fs = wx.getFileSystemManager()
      const safe = String(wantName || 'file').replace(/[\/\\:*?"<>|]/g, '_').slice(-80)
      const dest = wx.env.USER_DATA_PATH + '/' + safe
      fs.copyFile({
        srcPath: filePath,
        destPath: dest,
        success() { resolve(dest) },
        fail() { resolve(filePath) }
      })
    } catch (e) {
      console.warn('[file-names] 复制临时文件失败，使用原路径:', e && e.message)
      resolve(filePath)
    }
  })
}

/**
 * 用真实文件名打开文档（2026-12-13）。
 *
 * wx.openDocument 的文档标题取自 filePath 最后一段，直接传下载临时路径就会显示
 * 随机串 / UUID（用户感知为「文件名还是不对」）。本封装 = nicePath 改名 + openDocument，
 * 复制失败自动回退原路径，预览功能不受影响。
 *
 * @param {string} filePath 下载后的临时/本地路径
 * @param {object} opts { name 展示名, fileType 扩展名, showMenu, fail }
 */
function openDocument(filePath, opts) {
  const o = opts || {}
  const doOpen = function (p) {
    const args = {
      filePath: p,
      fail: o.fail || function () {}
    }
    if (o.fileType) args.fileType = o.fileType
    if (o.showMenu) args.showMenu = true
    wx.openDocument(args)
  }
  const want = String(o.name || '').trim()
  if (!want) {
    doOpen(filePath)
    return
  }
  nicePath(filePath, want).then(doOpen)
}

module.exports = { remember, getName, isTempName, nicePath, openDocument }
