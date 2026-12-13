// 个人信息页（2026-11-11 新增）：点击「我的」页头像卡片进入
// 口径：头像可改（POST /users/me/avatar）；2026-11-26 手机号可改（PUT /users/me/profile，
//   后端已有唯一性校验）；姓名/性别/学校/学院/专业/班级/学号由管理端维护，只读展示。
const api = require('../../utils/api')
// 2026-12-13 D19：头像规则改用 utils/format（relativeAny：任意相对路径都拼静态根）
const { avatarUrl: avatarUrlBase } = require('../../utils/format')
function avatarUrl(u) { return avatarUrlBase(u, { relativeAny: true }) }

/** sys_user.sex：0 男 / 1 女 / 2 未知 */
function sexText(sex) {
  if (sex === '0' || sex === 0) return '男'
  if (sex === '1' || sex === 1) return '女'
  return '未设置'
}

Page({
  data: {
    loading: true,
    user: {
      name: '',
      sexText: '未设置',
      schoolName: '',
      collegeName: '',
      majorName: '',
      className: '',
      userNo: '',
      phone: ''
    },
    avatarSrc: ''
  },

  onLoad() {
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const u = await api.user.me()
      this.setData({
        loading: false,
        user: {
          name: u.nickName || u.username || '',
          sexText: sexText(u.sex),
          schoolName: u.schoolName || '未设置',
          collegeName: u.collegeName || '未设置',
          majorName: u.majorName || '未设置',
          className: u.className || '未设置',
          userNo: u.userNo || '未设置',
          phone: u.phone || ''
        },
        avatarSrc: avatarUrl(u.avatar)
      })
    } catch (e) {
      // request 层已 toast
      this.setData({ loading: false })
    }
  },

  /** 点头像：微信原生底部操作列表（查看头像 / 从相册选择） */
  onAvatarTap() {
    wx.showActionSheet({
      itemList: ['查看头像', '从相册选择'],
      success: (res) => {
        if (res.tapIndex === 0) {
          // 查看头像：全屏放大当前头像
          if (!this.data.avatarSrc) {
            wx.showToast({ title: '暂无头像', icon: 'none' })
            return
          }
          wx.previewImage({ current: this.data.avatarSrc, urls: [this.data.avatarSrc] })
        } else if (res.tapIndex === 1) {
          // 从相册选择：选图 → 上传 → 刷新
          this.chooseFromAlbum()
        }
        // 其余情况（用户取消）不处理
      },
      fail: () => { /* 用户取消，无操作 */ }
    })
  },

  /** 从相册选图 → 上传 → 刷新头像 */
  chooseFromAlbum() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (res) => {
        const filePath = res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath
        if (!filePath) return
        wx.showLoading({ title: '上传中…', mask: true })
        api.user.uploadAvatar(filePath).then((res) => {
          wx.hideLoading()
          wx.showToast({ title: '头像已更新', icon: 'success' })
          // 用后端返回的稳定 URL（预签名 7 天会过期，后端已改代理 URL），不要用本地临时路径 + ?t=（会裂图）
          const url = res && (res.url || res.avatar) || filePath
          this.setData({ avatarSrc: avatarUrl(url) })
        }).catch(() => {
          wx.hideLoading()
          // request 层已 toast
        })
      }
    })
  },

  /** 修改手机号（2026-11-26）：输入新号 → 格式校验 → PUT /users/me/profile → 刷新。
   *  与原换绑页口径一致：无短信验证（后端无 change_phone 短信场景），唯一性由后端校验。 */
  changePhone() {
    const that = this
    wx.showModal({
      title: '修改手机号',
      editable: true,
      placeholderText: '请输入 11 位手机号',
      content: this.data.user.phone || '',
      success(res) {
        if (!res.confirm) return
        const phone = (res.content || '').trim()
        if (!/^1[3-9]\d{9}$/.test(phone)) {
          wx.showToast({ title: '手机号格式不正确', icon: 'none' })
          return
        }
        if (phone === that.data.user.phone) {
          wx.showToast({ title: '新号码与当前一致', icon: 'none' })
          return
        }
        wx.showLoading({ title: '保存中…', mask: true })
        // 后端 PUT /users/me/profile 接收 SysUser 实体，字段名为 phonenumber（与 /users/me 返回的 phone 不同名）
        api.user.updateProfile({ phonenumber: phone }).then(() => {
          wx.hideLoading()
          that.setData({ 'user.phone': phone })
          wx.showToast({ title: '手机号已更新', icon: 'success' })
        }).catch(() => {
          wx.hideLoading()
          // request 层已 toast（含手机号被占用等后端校验失败）
        })
      }
    })
  }
})
