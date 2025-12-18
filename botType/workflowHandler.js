// workflowHandler.js
import { getDifyReqParams, handleDifyResponse } from './utils.js'

// 处理 Workflow 类型请求
async function handleRequest(req, res, config, requestId, startTime) {
  const apiPath = '/workflows/run'

  const { model, stream, response_mode, conversation_id, query, inputs, user, files } = await getDifyReqParams(
    req,
    config,
    requestId,
  )
  const workflowInputs = { ...inputs }
  if (query) workflowInputs[config.inputVariable || 'query'] = query
  if (files?.length) workflowInputs['files'] = files

  // 为 Dify 准备请求体
  const requestBody = {
    inputs,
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
