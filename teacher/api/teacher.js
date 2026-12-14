"use strict";const e=require("../utils/request.js"),s=e=>`/mp/teacher/experiments/submissions/${e}/review`;exports.submitExpReview=function(t,r){return e.request({url:s(t),method:"post",data:r})};
