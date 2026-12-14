"use strict";
// 本文件由 scripts/sync-teacher-mp.mjs 生成，请勿手改（下次同步会被覆盖）。
// 合并双端后与主包共用同一后端地址：BASE_URL 去掉 /api 前缀即为教师端根（/login、/mp/teacher/**）。
const appConfig = require("../utils/config.js");
const host = appConfig.BASE_URL.replace(/\/api$/, "");

exports.config = {
  baseUrl: host,
  bridgeHost: appConfig.BRIDGE_HOST,
  appInfo: {
    name: "智能教学辅助平台",
    version: "1.0.0",
    logo: "/teacher/static/logo.png",
    site_url: "",
    agreements: [
      { title: "隐私政策", url: "https://ruoyi.vip/protocol.html" },
      { title: "用户服务协议", url: "https://ruoyi.vip/protocol.html" }
    ]
  }
};
