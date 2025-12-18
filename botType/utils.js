// utils.js
import fetch from 'node-fetch'
import { PassThrough } from 'stream'
import FormData from 'form-data'
import queryString from 'query-string'
import { StringDecoder } from 'string_decoder'
import get from 'lodash/get.js'
import { log } from '../config/logger.js'
import { DIFY_APPS, BOT_TYPES } from '../config/dify-apps.js'
import { handleJsonResponse, handleMediaResponse, handleReqBody } from '../utils/res.js'
import { authDifyHeader } from '../utils/auth.js'
import { generateId } from '../utils/common.js'

// 安全地记录对象（移除敏感信息）
/**
 * @param {any} obj
 */
export function sanitizeLog(obj) {
  if (!obj) return obj
  const sanitized = JSON.parse(JSON.stringify(obj))

  // 隐藏敏感字段
  if (sanitized.headers && sanitized.headers.authorization) {
    sanitized.headers.authorization = '******'
  }
  if (sanitized.API_KEY) {
    sanitized.API_KEY = '******'
  }

  return sanitized
}

// 记录请求详情
/**
 * @param {import("express").Request} req
 * @param {string} requestId
 */
export function logRequest(req, requestId) {
  log('info', '收到新请求', {
    requestId,
    method: req.method,
    url: req.url,
    headers: sanitizeLog(req.headers),
    body: sanitizeLog(req.body),
    query: req.query,
  })
}

// 记录响应详情
/**
 * @param {any} requestId
 * @param {any} status
 * @param {any} data
 */
export function logResponse(requestId, status, data) {
  log('info', '发送响应', {
    requestId,
    status,
    response: sanitizeLog(data),
  })
}

// 记录API调用详情
/**
 * @param {any} requestId
 * @param {{ BOT_TYPE: string; }} config
 * @param {string} apiPath
 * @param {number} duration
 */
export function logApiCall(requestId, config, apiPath, duration) {
  log('info', 'Dify API调用完成', {
    requestId,
    apiPath,
    botType: config.BOT_TYPE,
    durationMs: duration,
  })
}

// 从 URL 中提取文件扩展名
/**
 * @param {string} url
 */
export function getFileExtension(url) {
  // 如果是 base64 数据，从 MIME 类型提取
  if (url.startsWith('data:')) {
    const mimeMatch = url.match(/data:([^;]+)/)
    if (mimeMatch && mimeMatch[1]) {
      const mime = mimeMatch[1]
      // 常见 MIME 类型映射到扩展名
      const mimeToExt = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/gif': 'gif',
        'image/webp': 'webp',
        'image/svg+xml': 'svg',
        'application/pdf': 'pdf',
        'text/plain': 'txt',
        'text/html': 'html',
        'audio/mpeg': 'mp3',
        'video/mp4': 'mp4',
      }
      return mimeToExt[mime] || 'bin' // 默认二进制文件
    }
    return 'bin' // 默认二进制文件
  }

  // 如果是 URL，清除参数并提取扩展名
  try {
    // 移除 URL 参数
    const cleanUrl = url.split('?')[0]
    // 获取最后一部分并提取扩展名
    const parts = cleanUrl.split('/')
    const filename = parts[parts.length - 1]
    const ext = filename?.split('.')?.pop()?.toLowerCase()
    return ext || 'bin' // 如果没有扩展名，返回默认值
  } catch (error) {
    log('warn', '无法从 URL 提取文件扩展名', { url: url.substring(0, 30) + '...', error })
    return 'bin'
  }
}

// 根据扩展名判断文件类型
/**
 * @param {string} extension
 */
export function getFileType(extension) {
  // 根据 Dify API 文档中的类型分类
  const documentExts = [
    'txt',
    'md',
    'markdown',
    'pdf',
    'html',
    'xlsx',
    'xls',
    'docx',
    'csv',
    'eml',
    'msg',
    'pptx',
    'ppt',
    'xml',
    'epub',
  ]
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg']
  const audioExts = ['mp3', 'm4a', 'wav', 'webm', 'amr']
  const videoExts = ['mp4', 'mov', 'mpeg', 'mpga']

  // 将扩展名转为小写进行比较
  const ext = extension.toLowerCase()

  if (documentExts.includes(ext)) return 'document'
  if (imageExts.includes(ext)) return 'image'
  if (audioExts.includes(ext)) return 'audio'
  if (videoExts.includes(ext)) return 'video'

  // 默认作为自定义类型
  return 'custom'
}

/**
 * @param {import("node-fetch").Response} resp
 * @param {string} requestId
 */
export async function handleError(resp, requestId) {
  let errorBody = null
  try {
    errorBody = await resp.json()
  } catch (error) {
    errorBody = error.message
  }
  return {
    requestId,
    status: resp.status,
    statusText: resp.statusText,
    errorBody:
      typeof errorBody === 'string'
        ? {
            message: errorBody,
            success: false,
            status: resp.status,
          }
        : {
            ...errorBody,
            success: false,
            status: resp.status,
          },
  }
}

// 上传文件到 Dify 并获取文件 ID
/**
 * @param {string} base64Data
 * @param {{ DIFY_API_URL?: any; API_KEY?: any; }} config
 * @param {any} userId
 * @param {any} requestId
 */
export async function uploadFileToDify(base64Data, config, userId, requestId) {
  try {
    // 解析 base64 数据 URL，提取 contentType 和 base64 字符串
    const matches = base64Data.match(/^data:(.+);base64,(.+)$/)
    if (!matches || matches.length !== 3) {
      throw new Error('无效的 base64 数据')
    }
    let contentType = matches[1]
    const base64String = matches[2]
    let fileData = Buffer.from(base64String, 'base64')

    // 如果 contentType 是 'image/jpg'，将其调整为 'image/jpeg'
    if (contentType === 'image/jpg') {
      contentType = 'image/jpeg'
    }

    // 从 contentType 确定文件扩展名
    const fileExtension = contentType.split('/')[1] // 例如 'jpeg'、'png'、'gif'

    // 使用扩展名创建文件名
    const filename = `image.${fileExtension}`

    // 创建 FormData 并包含 'user' 字段
    const form = new FormData()
    form.append('file', fileData, {
      filename: filename,
      contentType: contentType,
    })
    form.append('user', userId) // 使用提供的用户标识符

    // 记录文件上传请求的详细信息
    log('info', '正在上传文件到 Dify', {
      requestId,
      url: `${config.DIFY_API_URL}/files/upload`,
      headers: {
        Authorization: `Bearer ${config.API_KEY}`,
        ...form.getHeaders(),
      },
      formData: '<<FILE DATA>>', // 出于安全考虑，不记录实际文件数据
    })

    // 发送上传请求
    const response = await fetch(`${config.DIFY_API_URL}/files/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.API_KEY}`,
        ...form.getHeaders(),
      },
      body: form,
    })

    // 记录文件上传响应的详细信息
    log('info', '文件上传响应', {
      requestId,
      status: response.status,
      statusText: response.statusText,
    })

    if (!response.ok) {
      const errorInfo = await handleError(response, requestId)
      log('error', '文件上传失败', errorInfo)
      throw new Error(`文件上传失败: ${errorInfo.status} ${errorInfo.statusText}: ${errorInfo.errorBody}`)
    }

    const result = await response.json()
    // @ts-ignore
    const { id = '' } = result || {}
    if (!id) {
      throw new Error('文件上传失败，未返回文件 ID')
    }
    log('info', '文件上传成功', { requestId, fileId: id || '' })
    return id // 返回文件 ID
  } catch (error) {
    log('error', '上传文件出错:', { requestId, error: error.message, stack: error.stack })
    throw error
  }
}

/**
 * @param {{ body: any; headers: any; }} req
 * @param {object} config
 * @param {any} requestId
 */
export async function getDifyReqParams(req, config, requestId) {
  const data = req.body
  const messages = data.messages
  let queryString = ''
  let files = []
  let inputs = data.inputs || {}

  // 记录收到的请求头和请求体
  log('info', '收到请求', {
    requestId,
    headers: req.headers,
    body: data,
  })

  const userId = data.user // 如果可用，替换为实际的用户 ID
  const lastMessage = messages[messages.length - 1]

  // const isWorkflow = config.BOT_TYPE === BOT_TYPES.WORKFLOW
  // const workflowInputs = isWorkflow ? inputs : {}

  // 第一步：先扫描所有消息中的图片内容
  log('info', '开始扫描所有消息中的图片', { requestId, messageCount: messages.length })
  for (const message of messages) {
    if (Array.isArray(message.content)) {
      for (const content of message.content) {
        if (content.type === 'image_url' && content.image_url && content.image_url.url) {
          const imageUrl = content.image_url.url

          // 检查URL是否为base64数据
          if (imageUrl.startsWith('data:')) {
            // 是base64数据，需要上传
            const fileExt = getFileExtension(imageUrl)
            const fileType = getFileType(fileExt)
            log('info', '检测到base64数据，准备上传', { requestId, fileType, fileExt })
            const fileId = await uploadFileToDify(imageUrl, config, userId, requestId)
            files.push({
              type: fileType,
              transfer_method: 'local_file',
              upload_file_id: fileId,
            })
            // 构建输入格式，Dify Workflow API需要的输入格式
            /* workflowInputs['file_input'] = {
              transfer_method: 'local_file',
              upload_file_id: fileId,
              type: fileType,
            } */
          } else {
            // 是真正的URL，直接使用remote_url方式
            const fileExt = getFileExtension(imageUrl)
            const fileType = getFileType(fileExt)
            log('info', '检测到远程文件URL', { requestId, url: imageUrl.substring(0, 30) + '...', fileType, fileExt })
            files.push({
              type: fileType,
              transfer_method: 'remote_url',
              url: imageUrl,
            })
            // 构建输入格式，Dify Workflow API需要的输入格式
            /* workflowInputs['file_input'] = {
              transfer_method: 'remote_url',
              url: imageUrl,
              type: fileType,
            } */
          }
        } else if (['document', 'image', 'audio', 'video', 'custom'].includes(content.type)) {
          files.push(content)
          // workflowInputs['file_input'] = content
        }
      }
    }
  }

  // 第二步：从最后一条消息中提取查询文本
  if (Array.isArray(lastMessage.content)) {
    for (const content of lastMessage.content) {
      // 处理字符串类型的内容（OpenAI格式）
      if (typeof content === 'string') {
        queryString += content + '\n'
        // 将字符串类型的内容设置为输入变量
        // workflowInputs['text_input'] = content
      }
      // 处理对象类型的内容
      else if (content.type === 'text') {
        queryString += content.text + '\n'
        // 假设文本内容是输入变量，需要根据您的应用逻辑调整
        // workflowInputs['text_input'] = content.text
      }
      // 注意：这里不再重复处理image_url，因为已经在上面处理过了
    }
    queryString = queryString.trim() // 去除末尾的换行符
  } else {
    queryString = lastMessage.content
    // 假设消息内容是输入变量，需要根据您的应用逻辑调整
    // workflowInputs['text_input'] = lastMessage.content
  }

  // 构建对话历史，使用最后七条（三组历史问答+当前问题）；不足七条时，使用所有消息。且不包括最后一条消息；
  // dify 通过 conversation_id 来做历史问答，无需再解析处理。使用该方法，查看历史消息时，用户问题会保留历史消息，而非原始消息。
  /* if (config.BOT_TYPE === BOT_TYPES.CHAT && messages.length > 1) {
    const history = messages.slice(-7, -1)

    const historyPrompt = history
      .map((message) => {
        // 处理可能为数组的消息内容
        let contentText = ''
        if (Array.isArray(message.content)) {
          for (const content of message.content) {
            if (content.type === 'text') {
              contentText += content.text + '\n'
            }
            // TODO 注意：如果需要，可以不同地处理 'image_url'
          }
          contentText = contentText.trim()
        } else {
          contentText = message.content
        }
        return `${message.role}: ${contentText}`
      })
      .join('\n')
    // 如果存在历史记录，将其包含在 queryString 中
    if (history.length) {
      queryString = `Here is our chat history:\n'''\n${historyPrompt}\n'''\n\nHere is my question:\n${queryString}`
    }
  } */

  // const currInputs = isWorkflow ? workflowInputs : inputs
  // 记录消息处理
  log('info', `处理 ${config.BOT_TYPE} 类型消息`, {
    requestId,
    messageCount: messages.length,
    lastMessageRole: lastMessage.role,
    hasFiles: files.length > 0,
    query: queryString,
    inputs,
    files,
  })

  const stream = data.stream !== undefined ? data.stream : true

  // 为 Dify 准备请求体
  return {
    inputs,
    query: queryString,
    stream,
    response_mode: stream ? 'streaming' : 'blocking',
    conversation_id: data.conversationId || '', // 如果可用，使用现有的 conversation_id
    user: userId, // 确保一致的 'user' 标识符
    files: files,
    model: data.model || 'dify',
    // parent_message_id: req.body.parentMessageId, // 当前开放api没有提供 parent_message_id
  }
}

/**
 * 将 dify 的引用文段列表转换为 OpenAI 格式
 * @param {Object} retriever_resources dify 引用文段列表
 * @return citations in OpenAI format
 */
export function handleDifyRetrieverResources(retriever_resources) {
  return (retriever_resources || []).map((resource, index) => ({
    id: resource.position || index + 1,
    file_id: resource.document_id,
    file_name: resource.document_name,
    quote: resource.content,
    // 额外需要的字段
    dataset_id: resource.dataset_id,
    dataset_name: resource.dataset_name,
  }))
}

// 转换为 OpenAI 兼容的流式格式
/**
 * @param {string} content
 * @param {object} chunkObj
 * @param {object} options
 * @return {(isSseData?: boolean) => string | object}
 */
function toOpenAIStreamChunk(content, chunkObj, { isLast = false, messageId, model }) {
  const chunkId = messageId || generateId(`chatcmpl-${Date.now()}`)
  const chunkCreated = Math.floor(Date.now() / 1000) // chunkObj.created_at // 奇怪，dify message 的 created_at 一样
  let citations
  // 问答结束时，返回的 citations 是 retriever_resources 中的内容
  if (chunkObj.metadata?.retriever_resources?.length && isLast) {
    citations = handleDifyRetrieverResources(chunkObj.metadata?.retriever_resources)
  }
  const data = {
    id: chunkId,
    object: 'chat.completion.chunk',
    created: chunkCreated,
    model,
    conversationId: chunkObj.conversation_id,
    taskId: chunkObj.task_id,
    choices: [
      {
        index: 0,
        delta: content
          ? {
              content: content,
              citations,
            }
          : {
              citations,
            },
        finish_reason: isLast ? 'stop' : null,
      },
    ],
  }
  return (isSseData = true) => {
    return isSseData ? `data: ${JSON.stringify(data)}\n\n` : data
  }
}

// 转换为 OpenAI 兼容的流式格式
/**
 * @param {string} content
 * @param {object} options
 */
function toOpenAIBlockData(content, { conversationId, taskId, messageId, model, usageData }) {
  const id = messageId || generateId(`chatcmpl-${Date.now()}`)
  const chunkCreated = Math.floor(Date.now() / 1000) // chunkObj.created_at // 奇怪，dify message 的 created_at 一样
  return {
    id,
    object: 'chat.completion',
    created: chunkCreated,
    model,
    conversationId,
    taskId,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          // Workflow 时是对象，其他场景时是字符串
          content: typeof content === 'string' ? content.trim() : content,
        },
        logprobs: null,
        finish_reason: 'stop',
      },
    ],
    usage: usageData,
    system_fingerprint: 'fp_2f57f81c11',
  }
}

/**
 * @param {object | undefined} reqInfo
 * @param {import('express').Response|import('ws').WebSocket} res
 * @param {object} config
 * @param {object} options
 */
export async function handleDifyResponse(reqInfo, res, config, { requestId, startTime, handleRes }) {
  try {
    // 记录将要发送到 Dify 的请求载荷
    log('info', '发送请求到 Dify', reqInfo)

    const { url, method, headers, body, stream, model } = reqInfo

    // 发送请求到 Dify
    const resp = await fetch(url, {
      method,
      headers: {
        ...headers,
      },
      body: JSON.stringify(body),
    })

    // 记录 API 调用的持续时间
    const apiCallDuration = Date.now() - startTime
    logApiCall(requestId, config, url, apiCallDuration)

    // 记录 Dify 的响应状态
    log('info', '收到 Dify 响应', {
      requestId,
      status: resp.status,
      statusText: resp.statusText,
    })

    if (!resp.ok) {
      const errorInfo = await handleError(resp, requestId)
      log('error', 'Dify API 请求失败', errorInfo)
      // 判断是普通 response 对象还是 websocket 对象
      if (typeof handleRes === 'function') {
        handleRes({ event: 'error', errorBody: errorInfo.errorBody })
        return
      }

      // @ts-ignore
      res.status(resp.status).send(errorInfo.errorBody)
      return
    }

    const isWorkflow = config.BOT_TYPE === BOT_TYPES.WORKFLOW
    let isResponseEnded = false

    if (stream) {
      if (typeof handleRes === 'function') {
        handleRes({
          event: 'start',
        })
      }
      // @ts-ignore
      res.setHeader('Content-Type', 'text/event-stream')

      let buffer = ''
      let messageId = ''
      const decoder = new StringDecoder('utf8')

      const responseStream = resp?.body?.pipe(new PassThrough()).on('data', (chunk) => {
        // 使用 string_decoder 写入 chunk，处理多字节字符
        const currChunkStr = decoder.write(chunk)
        // 检查缓冲区中是否有完整的行（以换行符分隔）
        // let lines = buffer.split('\n')
        let lines = currChunkStr.split('\n').filter((line) => line !== '')
        // 如果最后一行不是空的（即没有换行符结尾），说明是不完整的数据，保留在缓冲区
        if (!currChunkStr.endsWith('\n')) {
          buffer += lines.pop() || '' // 取出最后一行不完整的部分放回缓冲区
        } else {
          if (lines.length) {
            buffer += lines.pop() || '' // 取出最后一行（空行），保留在缓冲区
            lines.push(buffer) // 将缓存完整行放回 lines
          }
          buffer = '' // 缓冲区内容已全部处理完，清空
        }

        for (let i = 0; i < lines.length; i++) {
          let line = lines[i].trim()

          if (!line.startsWith('data:')) continue
          line = line.slice(5).trim()
          let chunkObj
          try {
            if (line.startsWith('{')) {
              chunkObj = JSON.parse(line)
            } else {
              continue
            }
          } catch (error) {
            log('error', '解析 chunk 出错:', {
              requestId,
              error: error.message,
              chunk: line,
            })
            continue
          }

          // 记录每个 chunk 的内容
          log('debug', '处理 chunk', {
            requestId,
            chunkObj,
          })

          if (
            chunkObj.event === 'message' ||
            chunkObj.event === 'agent_message' ||
            chunkObj.event === 'text_chunk' ||
            chunkObj.event === 'message_replace'
          ) {
            let chunkContent
            if (chunkObj.event === 'text_chunk') {
              chunkContent = chunkObj.data.text
            } else {
              chunkContent = chunkObj.answer
            }

            if (chunkContent !== '') {
              messageId = chunkObj.message_id || messageId

              const chunkResFun = toOpenAIStreamChunk(chunkContent, chunkObj, {
                messageId,
                model,
                isLast: false,
              })
              if (!isResponseEnded) {
                if (typeof handleRes === 'function') {
                  handleRes({
                    event: 'message',
                    data: chunkResFun(false),
                    content: chunkContent,
                  })
                  return
                }

                const chunkRes = chunkResFun(true)
                // @ts-ignore
                res.write(chunkRes)
              }
            }
          } else if (chunkObj.event === 'message_end') {
            messageId = chunkObj.message_id || messageId
            if (!isResponseEnded) {
              const chunkResFun = toOpenAIStreamChunk('', chunkObj, {
                messageId,
                model,
                isLast: true,
              })
              if (typeof handleRes === 'function') {
                handleRes({
                  event: 'message',
                  data: chunkResFun(false),
                  content: '',
                })
                return
              }

              const chunkRes = chunkResFun(true)
              // @ts-ignore
              res.write(chunkRes)
              // @ts-ignore
              res.write('data: [DONE]\n\n')
              // @ts-ignore
              res.end()
              isResponseEnded = true
            }
          } else if (chunkObj.event === 'agent_thought') {
            // 如果需要，处理 agent_thought 事件
          } else if (chunkObj.event === 'workflow_started') {
            // 处理 workflow_started 事件
          } else if (chunkObj.event === 'node_started') {
            // 处理 node_started 事件
          } else if (chunkObj.event === 'node_finished') {
            // 处理 node_finished 事件
          } else if (chunkObj.event === 'workflow_finished') {
            const outputs = chunkObj.data.outputs
            let result
            if (config.OUTPUT_VARIABLE) {
              result = get(outputs, config.OUTPUT_VARIABLE)
            } else {
              result = outputs
            }

            const chunkId = messageId || generateId(`chatcmpl-${Date.now()}`)
            if (!isResponseEnded) {
              const chunkResFun = toOpenAIStreamChunk(isWorkflow ? result : '', chunkObj, {
                messageId: chunkId,
                model,
                isLast: true,
              })
              if (typeof handleRes === 'function') {
                handleRes({
                  event: 'message',
                  data: chunkResFun(false),
                  content: isWorkflow ? result : '',
                })
                return
              }

              // 流失输出时，问答结束，delta 为空；Workflow 则输出内容

              const chunkRes = chunkResFun(true)
              // @ts-ignore
              res.write(chunkRes)
              // workflow 工作流，到这里就结束了。如果是 Chat ，则后面还有 message_end 要处理
              if (isWorkflow) {
                // @ts-ignore
                res.write('data: [DONE]\n\n')
                // @ts-ignore
                res.end()

                isResponseEnded = true
              }
            }
          } else if (chunkObj.event === 'ping') {
            // 如果需要，处理 ping 事件
          } else if (chunkObj.event === 'error') {
            log('error', `Error: ${chunkObj.code}, ${chunkObj.message}`)
            if (typeof handleRes === 'function') {
              handleRes({
                event: 'error',
                errorBody: {
                  message: chunkObj.message,
                  data: { messageId: chunkObj.message_id, code: chunkObj.code },
                },
              })
              return
            }
            try {
              // @ts-ignore
              if (!res.writableEnded) {
                // @ts-ignore
                res.status(500).write(
                  `data: ${JSON.stringify({
                    error: chunkObj.message,
                    messageId: chunkObj.message_id,
                    code: chunkObj.code,
                  })}\n\n`,
                )
                if (!isResponseEnded) {
                  // @ts-ignore
                  res.write('data: [DONE]\n\n')
                }
              }

              // @ts-ignore
              res.end()
            } catch (err) {
              if (err.code === 'ERR_STREAM_WRITE_AFTER_END') {
                log('error', '尝试在响应结束后写入数据', {
                  requestId,
                  error: chunkObj.message,
                  messageId: chunkObj.message_id,
                  code: chunkObj.code,
                })
              } else {
                log('error', '其他错误:', {
                  requestId,
                  error: err.message,
                  stack: err.stack,
                })
              }
            }
            isResponseEnded = true
          }
        }

        // buffer = lines[lines.length]
      })

      if (!responseStream) {
        throw new Error('未输出响应流')
      }

      // 记录响应结束
      responseStream.on('end', () => {
        // 流结束时，处理缓冲区中可能残留的最后一点数据
        buffer += decoder.end()
        if (buffer.trim() !== '') {
          // 尝试处理缓冲区剩余的内容
          // 注意：这里可能仍然是不完整的数据，需要根据实际情况判断是否处理
          log('debug', '流结束，处理缓冲区残留数据', { requestId, buffer })
        }
        log('info', '响应结束', { requestId })
      })
    } else {
      let result = ''
      let usageData = {}
      let buffer = ''
      let hasError = false
      let conversationId = ''
      let taskId = ''
      let messageId = ''

      // 记录普通响应的开始
      log('info', '开始处理普通响应', {
        requestId,
        timestamp: new Date().toISOString(),
      })

      const responseStream = resp.body
      if (!responseStream) {
        throw new Error('未输出响应体')
      }

      const decoder = new StringDecoder('utf8')

      responseStream.on('data', (chunk) => {
        // 使用 string_decoder 写入 chunk，处理多字节字符
        const currChunkStr = decoder.write(chunk)
        // 检查缓冲区中是否有完整的行（以换行符分隔）
        // let lines = buffer.split('\n')
        let lines = currChunkStr.split('\n').filter((line) => line !== '')
        // 如果最后一行不是空的（即没有换行符结尾），说明是不完整的数据，保留在缓冲区
        if (!currChunkStr.endsWith('\n') && !currChunkStr.endsWith('}')) {
          buffer += lines.pop() || '' // 取出最后一行不完整的部分放回缓冲区
        } else {
          if (lines.length) {
            buffer += lines.pop() || '' // 取出最后一行（空行），保留在缓冲区
            try {
              const cleanedLine = buffer.replace(/^data: /, '').trim()
              if (cleanedLine.startsWith('{') && cleanedLine.endsWith('}')) {
                JSON.parse(cleanedLine) // 看看是否真的能解析成功，否则还要等待后续字符
                lines.push(cleanedLine) // 将缓存完整行放回 lines
                buffer = '' // 缓冲区内容已全部处理完，清空
              }
            } catch (error) {
              log('info', '字符不完整，等待后续字符')
            }
          }
        }

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim()
          if (line === '') continue
          let chunkObj
          try {
            const cleanedLine = line.replace(/^data: /, '').trim()
            if (cleanedLine.startsWith('{') && cleanedLine.endsWith('}')) {
              chunkObj = JSON.parse(cleanedLine)
            } else {
              continue
            }
          } catch (error) {
            log('error', '解析 chunk 出错:', {
              requestId,
              error: error.message,
              chunk: line,
            })
            continue
          }

          //   // 记录每个 chunk 的内容
          //   log('debug', '处理 chunk', {
          //     requestId,
          //     chunkObj,
          //   });
          conversationId = chunkObj.conversation_id
          taskId = chunkObj.task_id
          messageId = chunkObj.message_id

          if (
            chunkObj.event === 'message' ||
            chunkObj.event === 'agent_message' ||
            chunkObj.event === 'message_replace'
          ) {
            result += chunkObj.answer
          } else if (chunkObj.event === 'message_end') {
            usageData = {
              prompt_tokens: chunkObj.metadata.usage.prompt_tokens || 100,
              completion_tokens: chunkObj.metadata.usage.completion_tokens || 10,
              total_tokens: chunkObj.metadata.usage.total_tokens || 110,
            }
          } else if (chunkObj.event === 'workflow_finished') {
            const outputs = chunkObj.data.outputs
            if (config.OUTPUT_VARIABLE) {
              result = get(outputs, config.OUTPUT_VARIABLE)
            } else {
              result = outputs
            }
            // result = String(result)
            usageData = {
              prompt_tokens: chunkObj.metadata?.usage?.prompt_tokens || 100,
              completion_tokens: chunkObj.metadata?.usage?.completion_tokens || 10,
              total_tokens: chunkObj.data.total_tokens || 110,
            }
          } else if (chunkObj.event === 'agent_thought') {
            // 如果需要，处理 agent_thought 事件
          } else if (chunkObj.event === 'ping') {
            // 如果需要，处理 ping 事件
          } else if (chunkObj.event === 'error') {
            hasError = true
            log('error', `Error: ${chunkObj.code}, ${chunkObj.message}`)
            break
          } else if (chunkObj.workflow_run_id) {
            // /workflow/run
            const outputs = chunkObj.data.outputs
            // 如果设置了取具体值，则解析，否则全量输出 outputs
            result = get(outputs, config.OUTPUT_VARIABLE)
            if (config.OUTPUT_VARIABLE && result) {
              try {
                result = typeof result === 'string' ? JSON.parse(result) : result
              } catch (error) {
                result = result
              }
            } else {
              result = outputs
            }
          }
        }

        // buffer = lines[lines.length]
      })

      responseStream.on('end', () => {
        if (hasError) {
          if (typeof handleRes === 'function') {
            handleRes({
              event: 'error',
              errorBody: {
                message: '该请求处理过程中发生了一点错误.',
              },
            })
            return
          }

          // @ts-ignore
          res.status(500).json({ error: '该请求处理过程中发生了一点错误.' })
        } else {
          const currChunkObj = { conversationId, taskId, messageId, model, usageData }
          const formattedResponse = toOpenAIBlockData(result, currChunkObj)
          if (typeof handleRes === 'function') {
            handleRes({
              event: 'message',
              data: formattedResponse,
              content: result,
            })
            return
          }

          const jsonResponse = JSON.stringify(formattedResponse, null, 2)

          // 记录发送的响应
          log('info', '发送响应', {
            requestId,
            response: formattedResponse,
          })
          // @ts-ignore
          res.set('Content-Type', 'application/json')
          res.send(jsonResponse)
        }
      })
    }
  } catch (error) {
    // console.error(`处理 ${config.BOT_TYPE} 请求时发生错误:`, error)

    // 记录错误
    log('error', `处理 ${config.BOT_TYPE} 请求时发生错误`, {
      requestId,
      error: error.message,
      stack: error.stack,
    })
    if (typeof handleRes === 'function') {
      handleRes({
        event: 'error',
        errorBody: {
          message: error.message,
        },
      })
      return
    }

    // @ts-ignore
    res.status(500).json({ error: error.message })
  }
}

// 定义 parseConfig 函数
/**
 * @param {string|undefined} authHeader
 * @param {string} modelParam
 * @returns {Object} config
 */
export function parseConfig(authHeader, modelParam) {
  log('debug', '开始解析配置', {
    authHeader: authHeader ? authHeader.substring(0, 20) + '...' : 'No Auth Header',
    modelParam,
  })

  let config = {}
  // 检查当前环境

  // 从 Authorization header 获取信息
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    log('error', '缺少或无效的 Authorization header')
    throw new Error('缺少或无效的 Authorization header')
  }

  const [_, token] = authHeader.split('Bearer ')
  const tokenParts = token.split('|')

  // 方式一：所有信息都在 Authorization header 中
  if (tokenParts.length >= 3) {
    const [difyApiUrl, apiKey, botType, inputVariable, outputVariable] = tokenParts
    config = {
      DIFY_API_URL: difyApiUrl,
      API_KEY: apiKey,
      BOT_TYPE: botType,
      INPUT_VARIABLE: inputVariable || '',
      OUTPUT_VARIABLE: outputVariable || '',
      DIFY_APP_ID: '',
      SUB_APPS: undefined,
    }
    log('info', '配置解析成功 - 方式一', sanitizeLog(config))
    return config
  }

  // 方式二、方式三、方式四的处理
  if (tokenParts.length === 1) {
    const singleValue = tokenParts[0].trim()

    // 解析 model 参数
    if (!modelParam) {
      log('error', '缺少 model 参数')
      throw new Error('缺少 model 参数')
    }

    const modelParts = modelParam.split('|')

    // 方式二：Authorization 是 API_KEY
    if (singleValue.startsWith('app-')) {
      if (modelParts[0] !== 'dify' || modelParts.length < 3) {
        log('error', '配置方式二：无效的 model 参数格式')
        throw new Error('配置方式二：无效的 model 参数格式')
      }
      config.API_KEY = singleValue
      const [_, botType, difyApiUrl, inputVariable, outputVariable] = modelParts
      config.DIFY_API_URL = difyApiUrl
      config.BOT_TYPE = botType
      config.INPUT_VARIABLE = inputVariable || ''
      config.OUTPUT_VARIABLE = outputVariable || ''
      log('info', '配置解析成功 - 方式二', sanitizeLog(config))
    }
    // 方式三：Authorization 是 DIFY_API_URL
    else if (singleValue.startsWith('http')) {
      if (modelParts[0] !== 'dify' || modelParts.length < 3) {
        log('error', '配置方式三：无效的 model 参数格式')
        throw new Error('配置方式三：无效的 model 参数格式')
      }
      config.DIFY_API_URL = singleValue
      const [_, apiKey, botType, inputVariable, outputVariable] = modelParts
      config.API_KEY = apiKey
      config.BOT_TYPE = botType
      config.INPUT_VARIABLE = inputVariable || ''
      config.OUTPUT_VARIABLE = outputVariable || ''
      log('info', '配置解析成功 - 方式三', sanitizeLog(config))
    }
    // 方式四：Authorization 是 DIFY_APP_ID
    else {
      if (modelParts[0] !== 'dify' || modelParts.length < 1) {
        log('error', '配置方式四：无效的 model 参数格式')
        throw new Error('配置方式四：无效的 model 参数格式')
      }
      config.DIFY_APP_ID = singleValue
      const [_, botType, difyApiUrl, inputVariable, outputVariable] = modelParts
      const defaultAppInfo = DIFY_APPS[config.DIFY_APP_ID]
      config.API_KEY = defaultAppInfo.appKey
      config.BOT_TYPE = botType || defaultAppInfo.botType
      config.DIFY_API_URL = difyApiUrl || defaultAppInfo.apiUrl
      config.INPUT_VARIABLE = inputVariable || defaultAppInfo.inputVariable || ''
      config.OUTPUT_VARIABLE = outputVariable || defaultAppInfo.outputVariable || ''
      config.SUB_APPS = defaultAppInfo.subApps
      log('info', '配置解析成功 - 方式四', sanitizeLog(config))
    }
  }

  // 验证必要的配置参数
  if (!config.DIFY_API_URL || !config.API_KEY || !config.BOT_TYPE) {
    log('error', '缺少必要的配置参数', {
      DIFY_API_URL: !!config.DIFY_API_URL,
      API_KEY: !!config.API_KEY,
      BOT_TYPE: !!config.BOT_TYPE,
      config,
    })
    throw new Error('缺少必要的配置参数')
  }

  return config
}

/**
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {object} options
 */
export async function proxyToDify(req, res, { url, contentType = 'application/json', hasFormData, handleResult }) {
  // 记录将要发送到 Dify 的请求载荷
  const requestId = generateId()
  logRequest(req, requestId)

  const authHeader = req.headers.authorization
  if (!authDifyHeader(req, res, { requestId })) return

  try {
    const { method, body } = req

    // 获取 req 上路由参数，? 后面的部分
    let queryStr = req.url.split('?')[1]
    // 将参数 query 转成对象
    let query = null
    if (queryStr) {
      query = queryString.parse(queryStr)
    }

    const model = body?.model || query?.model || 'dify'
    const user = body?.user || query?.user

    // 解析配置
    const config = parseConfig(authHeader, model)

    // 根据 botType 分发请求
    if (model.startsWith('dify')) {
      // 发送请求到 Dify

      // 去掉参数中不需要的 model 字段
      delete query?.model
      queryStr = query ? queryString.stringify(query) : ''
      delete body?.model

      const currBody = handleReqBody(req)
      const currContentType = hasFormData
        ? currBody.getHeaders()['content-type']
        : req.get('Content-Type') || contentType
      const currHeader = {
        // ...req.headers, // 传递所有原始头
        ...(hasFormData ? currBody.getHeaders() : {}),
        'Content-Type': currContentType,
        Authorization: `Bearer ${config.API_KEY}`,
        Accept: 'application/json, */*',
        'X-Request-ID': requestId,
      }

      const resp = await fetch(config.DIFY_API_URL + url + (queryStr ? '?' + queryStr : ''), {
        method,
        headers: currHeader,
        // 如果是 get 请求（忽略大小写），则不需要 body，且放置到 url 的 query string 中
        body: currBody,
      })

      // 记录 Dify 的响应状态
      log('info', '收到 Dify 响应', {
        requestId,
        status: resp.status,
        statusText: resp.statusText,
      })

      if (!resp.ok) {
        const errorInfo = await handleError(resp, requestId)
        log('error', 'Dify API 请求失败', errorInfo)
        res.status(resp.status).send(errorInfo.errorBody)
        return
      }

      // 获取Content-Type并标准化处理
      const contentTypeHeader = resp.headers.get('Content-Type') || ''
      const normalizedContentType = contentTypeHeader.split(';')[0].trim().toLowerCase()

      // 增强的响应类型判断
      if (normalizedContentType === 'application/json') {
        await handleJsonResponse(resp, res, { handleResult })
      } else {
        // 所有非JSON响应都视为媒体响应
        await handleMediaResponse(resp, res)
      }
    } else {
      log('error', '无效的 model 类型')
      throw new Error('无效的 model 类型.')
    }
  } catch (error) {
    // 详细记录错误信息
    log('error', '处理请求时发生错误', {
      error: {
        message: error.message,
        stack: error.stack,
        name: error.name,
      },
      timestamp: new Date().toISOString(),
    })
    res.status(500).json({ message: error.message, success: false })
  }
}

// 导出日志函数，以便其他模块直接使用
export { log }
