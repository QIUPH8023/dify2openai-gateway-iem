// completionHandler.js
import { getDifyReqParams, handleDifyResponse } from './utils.js'

// 处理 Completion 类型请求
async function handleRequest(req, res, config, requestId, startTime) {
  const apiPath = '/completion-messages'

  const { model, query, stream, response_mode, conversation_id, user, files, inputs } = await getDifyReqParams(
    req,
    config,
    requestId,
  )

  // 如果指定了 INPUT_VARIABLE，则使用它作为键，否则默认使用 'query'
  const inputKey = config.INPUT_VARIABLE || 'query'

  // 为 Dify 准备请求体
  const requestBody = {
    inputs: { ...inputs, [inputKey]: query },
    response_mode,
    conversation_id,
    user,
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
