"use strict";const t=require("../../../utils/request.js");exports.getDicts=function(e){return t.request({url:"/system/dict/data/type/"+e,method:"get"})};
