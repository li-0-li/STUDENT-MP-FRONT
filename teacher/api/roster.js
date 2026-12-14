"use strict";const e=require("../utils/request.js");exports.getRoster=function(r){return e.request({url:"/mp/teacher/roster",method:"get",params:{courseId:r}})};
