// 1. 获取当前运行环境
const systemInfo = wx.getSystemInfoSync();
// 如果 platform 是 'devtools'，说明在电脑的微信开发者工具里运行；否则就是真机（iOS/Android）
const isDevTools = systemInfo.platform === 'devtools';

// 2. 配置服务端地址（2026-11-20 服务器迁移：旧服务器 47.99.17.173 已下架）
// 公司公共服务器网关：https://192.168.100.3:1061（/api 统一代理后端；自签证书，内网/VPN 可达）
//   服务器后端（p04-backend，1064 直连）已随迁移部署；
const LOCAL_IP = '192.168.100.59'; // 2026-11-23 联调更新：电脑 WLAN 当前 IP（换网络时需同步改）
const PROD_URL = 'https://192.168.100.3:1061'; // 服务器网关（新接口部署后真机切回此地址）
const DEV_URL = 'http://127.0.0.1:8080';       // 本机后端（连新服务器资源，见 ruoyi-admin 配置）

// ★ 开发者工具后端开关：'local' = 本机后端；'server' = 公司服务器网关（2026-11-24 新增）
//   2026-12-08：学生 MP 接口（含实时语音）已部署到服务器网关，默认走 'server'，
//   不再依赖本机 8080 后端（本机后端未启动时开发者工具登录报网络错误的根因）。
//   如需联调本机新后端，临时切回 'local' 并运行 启动-本地后端.bat。
const DEVTOOLS_BACKEND = 'server';

// ★ 语音链路开关（2026-12-08）：'bridge' = 本地音频桥 BRIDGE_HOST:8081 过渡方案（默认，行为不变）；
//   'native' = live-player/live-pusher 原生 RTMP 链路（后端 pullUrl/pushUrl 已部署到网关）。
//   切 'native' 前提：微信小程序后台已开通 live-player/live-pusher 组件类目权限
//   （截至 2026-11-23 未开通；未开通切原生会静默失败）。权限开通后只改这一行，live.js 已预埋双分支。
const VOICE_MODE = 'bridge';

// 3. 核心判断逻辑
let BASE_HOST = '';
let FILE_HOST = '';

if (isDevTools) {
  // 在电脑开发者工具里：按开关选择本机后端或服务器网关（2026-11-24 修正：原三元表达式
  BASE_HOST = DEVTOOLS_BACKEND === 'local' ? DEV_URL : PROD_URL;
  // ★ 文件/图片静态根（2026-12-08）：与 BASE_URL 解耦。1061 网关为自签证书，
  //   <image>/<video> 组件不走 wx.request、不受 urlCheck:false 保护，头像/课件图会加载失败；
  //   server 模式改走后端 http 直连 1064（文件代理实测正常），local 模式仍走本机 8080。
  //   注意：此 http 明文仅开发者工具可用；真机/体验版会被微信拦截，正式发布需 1061 换正式 CA 证书后改回 https。
  FILE_HOST = DEVTOOLS_BACKEND === 'local' ? DEV_URL : 'http://192.168.100.3:1064';
} else {
  // MP 实时语音等新接口部署到服务器后，改为 BASE_HOST = PROD_URL
  BASE_HOST = `http://${LOCAL_IP}:8080`;
  FILE_HOST = BASE_HOST;
}

// 4. 语音桥（2026-11-23 过渡方案：live-pusher/live-player 无类目权限期间）
//    下行 mp3 播放流 + 上行 WS PCM，由本地音频桥进程提供（tools/audio-bridge.js）
//    2026-12-11：后端地址（DEVTOOLS_BACKEND）与桥地址（BRIDGE_HOST）相互独立——
//    后端切 local/server 不改变桥地址；开发者工具下桥固定 127.0.0.1:8081，
//    未运行「启动-音频桥.bat」时开麦会报「语音上行连接失败」。
const BRIDGE_HOST = isDevTools ? 'http://127.0.0.1:8081' : `http://${LOCAL_IP}:8081`;

// 5. 导出最终地址
const BASE_URL = `${BASE_HOST}/api`;
const FILE_BASE_URL = FILE_HOST;

module.exports = { BASE_URL, FILE_BASE_URL, BRIDGE_HOST, VOICE_MODE, IS_DEVTOOLS: isDevTools }