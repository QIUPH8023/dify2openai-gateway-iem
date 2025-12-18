// chatHandler.js
import { getDifyReqParams, handleDifyResponse } from './utils.js'

// 导入实用工具函数（假设定义在 utils.js 中）

// 处理 Chat 类型的请求
async function handleRequest(req, res, config, requestId, startTime) {
  const apiPath = '/chat-messages'

  const { model, query, stream, response_mode, conversation_id, user, files, inputs } = await getDifyReqParams(
    req,
    config,
    requestId,
  )

  // 为 Dify 准备请求体
  const requestBody = {
    inputs,
    query,
    response_mode,
    conversation_id,
    user,
    auto_generate_name: false,
    files,
  }

  const reqInfo = {
    requestId,
    url: config.DIFY_API_URL + apiPath,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.API_KEY}`,
      auth: req.headers.auth || inputs.fawkesAuth, // 将 auth 头传递给 Dify
    },
    body: requestBody,
    stream,
    model,
    user,
  }

  await handleDifyResponse(reqInfo, res, config, { requestId, startTime })
}

export default {
  handleRequest,
}
