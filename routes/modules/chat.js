import express from 'express'
import { log } from '../../config/logger.js'

// 引入各 bot 类型的处理器
import chatHandler from '../../botType/chatHandler.js'
import completionHandler from '../../botType/completionHandler.js'
import workflowHandler from '../../botType/workflowHandler.js'

// 从 utils.js 中导入工具函数
import { logRequest, parseConfig, proxyToDify } from '../../botType/utils.js'
import { BOT_TYPES } from '../../config/dify-apps.js'
import { generateId } from '../../utils/common.js'

const router = express.Router()

/**
 * @api {post} /v1/chat/completions 对话接口
 * @apiName PostChatCompletions
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 对话接口，可对接 Dify 的聊天机器人、其他平台、其他模型。参数请参考 OpenAi API，部分参数是对接 Dify、其他平台、其他模型时需要的
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiBody {String} model 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiBody {Object[]} messages 消息内容列表，最后一条为当前用户的输入。历史消息则按顺序排列在前。
 * @apiBody {String} messages.role 消息角色类型，可以是 user 或 assistant。
 * @apiBody {String} messages.content 消息内容。
 * @apiBody {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiBody {String} [conversationId] 会话 ID，用于标识当前会话。为空，则创建新会话，否则使用已存在的会话。新会话 ID 会返回给调用者。
 * @apiBody {Boolean} [stream=true] 是否使用流式应答。
 *
 * @apiSuccess {String} conversationId 会话 ID，用于标识当前会话。
 * @apiSuccess {String} id 消息ID，用于标识当前消息。
 * @apiSuccess {Number} created 消息创建时间戳（单位是秒）。
 * @apiSuccess {String} taskId 任务 ID，用于请求跟踪和下方的停止响应接口。
 * @apiSuccess {Object[]} choices 消息列表。
 * @apiSuccess {Object} [choices.delta] 流式输出的当前 chunk 的数据。
 * @apiSuccess {String} [choices.delta.content] 消息内容。
 * @apiSuccess {String} choices.finish_reason 消息结束原因，为空时，表示未结束。有值表示结束，其中 'stop' 表示已结束。
 * @apiSuccess {Object} [choices.message] 非流式模式下，输出的消息对象。
 * @apiSuccess {String} [choices.message.content] 消息内容。
 * @apiSuccess {String} model 模型名称。和请求中的 model 保持一致
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "error": "UserNotFound"  // openAI 格式，错误原因
 *     }
 */
router.post('/completions', async (req, res) => {
  const requestId = generateId()
  const startTime = Date.now()

  // 记录请求详情
  logRequest(req, requestId)

  const authHeader = req.headers.authorization
  if (!authHeader) {
    const error = new Error('Missing Authorization header')
    log('error', '缺少 Authorization header', {
      requestId,
      error: error.message,
      stack: error.stack,
    })
    return res.status(401).json({ error: '缺少 Authorization header' })
  }

  try {
    // 解析配置
    const config = parseConfig(authHeader, req.body.model)
    const botType = config.BOT_TYPE

    log('debug', '请求参数处理', {
      requestId,
      botType,
    })

    // 根据 botType 分发请求
    if (botType === BOT_TYPES.CHAT) {
      await chatHandler.handleRequest(req, res, config, requestId, startTime)
    } else if (botType === BOT_TYPES.COMPLETION) {
      await completionHandler.handleRequest(req, res, config, requestId, startTime)
    } else if (botType === BOT_TYPES.WORKFLOW) {
      await workflowHandler.handleRequest(req, res, config, requestId, startTime)
    } else {
      log('error', '无效的 bot 类型', { botType })
      throw new Error('无效的 bot 类型.')
    }
  } catch (error) {
    // 详细记录错误信息
    log('error', '处理请求时发生错误', {
      requestId,
      error: {
        message: error.message,
        stack: error.stack,
        name: error.name,
      },
      timestamp: new Date().toISOString(),
    })
    res.status(500).json({ error: error.message })
  }
})

/**
 * @api {get} /v1/chat/conversations 获取会话列表
 * @apiName GetConversations
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 获取当前用户的会话列表
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiQuery {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiQuery {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiQuery {Boolean} pinned=false 是否只获取已置顶的会话，默认 false
 * @apiQuery {Number} [limit=20] 分页参数，指定每次获取的记录数量。最大值 100，最小值 1，默认值 20。
 * @apiQuery {String} [last_id=''] 当前页最后面一条记录的 ID，默认 null。利用这个参数，搭配 limit 可以实现分页功能。
 * @apiQuery {String} [sort_by='updated_at'] 排序字段，默认 -updated_at(按更新时间倒序排列).\n - 可选值：created_at, -created_at, updated_at, -updated_at\n - 字段前面的符号代表顺序或倒序，-代表倒序
 * @apiSuccess {Object} result 返回的数据
 * @apiSuccess {Array} result.data 返回的会话列表
 * @apiSuccess {String} result.data.id 会话 ID
 * @apiSuccess {String} result.data.name 会话标题，默认由大语言模型生成。
 * @apiSuccess {String} result.data.created_at 会话创建时间
 * @apiSuccess {String} result.data.updated_at 会话最后更新时间
 * @apiSuccess {String} result.has_more 是否还有更多数据，true: 表示还有数据；false: 表示没有数据
 * @apiSuccess {Number} result.limit 当前请求返回的数据量
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": {
 *      "limit": 20,
 *      "has_more": false,
 *      "data": [
 *         {
 *           "id": "10799fb8-64f7-4296-bbf7-b42bfbe0ae54",
 *           "name": "New chat",
 *           "created_at": 1679667915,
 *           "updated_at": 1679667915
 *         },
 *         {
 *            "id": "hSIhXBhNe8X1d8Et"
 *            // ...
 *         }
 *      ]
 *    }
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Conversation Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.get('/conversations', async (req, res) => {
  await proxyToDify(req, res, { url: '/conversations' })
})

/**
 * @api {delete} /v1/chat/conversations/:conversationId 删除指定会话
 * @apiName DeleteConversation
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 删除指定会话
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiParam {String} conversationId 会话 ID
 * @apiBody {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiBody {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiSuccess {String} result 若成功，则固定返回 success
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": "success",
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Conversation Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.delete('/conversations/:conversationId', async (req, res) => {
  // 解析出 :conversationId
  const { conversationId } = req.params
  await proxyToDify(req, res, { url: '/conversations/' + conversationId })
})

/**
 * @api {post} /v1/chat/conversations/:conversationId/name 重命名指定会话
 * @apiName RenameConversation
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 重命名指定会话
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiParam {String} conversationId 会话 ID
 * @apiBody {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiBody {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiBody {String} [name=''] 会话的新名称。若 auto_generate 为 true 时，该参数可不传。
 * @apiBody {Boolean} [auto_generate=false] 是否自动生成名称。若为 true，则 name 参数可不传。
 * @apiSuccess {Object} result 返回的数据
 * @apiSuccess {String} result.id 会话 ID
 * @apiSuccess {String} result.name 会话标题，默认由大语言模型生成。
 * @apiSuccess {String} result.created_at 会话创建时间
 * @apiSuccess {String} result.updated_at 会话最后更新时间
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": {
 *      "id": "10799fb8-64f7-4296-bbf7-b42bfbe0ae54",
 *      "name": "New chat",
 *      "created_at": 1679667915,
 *      "updated_at": 1679667915
 *    }
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Conversation Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.post('/conversations/:conversationId/name', async (req, res) => {
  // 解析出 :conversationId
  const { conversationId } = req.params
  await proxyToDify(req, res, { url: '/conversations/' + conversationId + '/name' })
})

/**
 * @api {get} /v1/chat/messages 获取会话历史消息列表
 * @apiName GetMessages
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 获取当前用户的指定会话的历史消息列表
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiQuery {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiQuery {String} conversation_id 会话 ID
 * @apiQuery {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiQuery {Number} [limit=20] 分页参数，指定每次获取的记录数量。最小值 1，默认值 20。
 * @apiQuery {String} [first_id=''] 当前页第一条聊天记录的 ID，默认 null。利用这个参数，搭配 limit 可以实现分页功能。
 * @apiSuccess {Object} result 返回的数据
 * @apiSuccess {Array} result.data 返回的会话的历史消息列表
 * @apiSuccess {String} result.data.id 该条消息的 ID
 * @apiSuccess {String} result.data.conversation_id 会话 ID
 * @apiSuccess {String} result.data.query 用户输入 / 提问内容。
 * @apiSuccess {Object} [result.data.message_files] 消息文件
 * @apiSuccess {String} [result.data.message_files.id] 消息文件 ID
 * @apiSuccess {String} [result.data.message_files.type] 消息文件类型。image 图片；
 * @apiSuccess {String} [result.data.message_files.url] 消息文件 URL
 * @apiSuccess {String} [result.data.message_files.belongs_to] 消息文件所属，user 用户；assistant 机器人提供方。
 * @apiSuccess {String} result.data.answer 机器人回答内容。
 * @apiSuccess {Object} [result.data.feedback] 反馈信息。无反馈 none
 * @apiSuccess {String} [result.data.feedback.rating] 反馈等级，点赞 like / 点踩 dislike
 * @apiSuccess {String} result.data.created_at 会话创建时间
 * @apiSuccess {String} result.data.updated_at 会话最后更新时间
 * @apiSuccess {String} result.has_more 是否还有更多数据，true: 表示还有数据；false: 表示没有数据
 * @apiSuccess {Number} result.limit 当前请求返回的数据量
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": {
 *      "limit": 20,
 *      "has_more": false,
 *      "data": [
 *         {
 *           "id": "d35e006c-7c4d-458f-9142-be4930abdf94",
 *           "conversation_id": "957c068b-f258-4f89-ba10-6e8a0361c457",
 *           "inputs": {},
 *           "query": "draw a cat",
 *           "answer": "I have generated an image of a cat for you. Please check your messages to view the image.",
 *           "message_files": [
 *              {
 *                 "id": "976990d2-5294-47e6-8f14-7356ba9d2d76",
 *                 "type": "image",
 *                 "url": "http://127.0.0.1:5001/files/tools/976990d2-5294-47e6-8f14-7356ba9d2d76.png?timestamp=1705988524&nonce=55df3f9f7311a9acd91bf074cd524092&sign=z43nMSO1L2HBvoqADLkRxr7Biz0fkjeDstnJiCK1zh8=",
 *                 "belongs_to": "assistant"
 *              }
 *           ],
 *           "created_at": 1705988524,
 *           "updated_at": 1705988524
 *         }
 *      ]
 *    }
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Conversation Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.get('/messages', async (req, res) => {
  await proxyToDify(req, res, { url: '/messages' })
})

/**
 * @api {post} /v1/chat/messages/:taskId/stop 停止消息响应任务
 * @apiName StopTask
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 停止指定的消息任务，响应将停住，不再输出（仅支持流式模式下使用）
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiParam {String} taskId 任务 ID，可在流式返回 Chunk 中获取
 * @apiBody {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiBody {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiSuccess {String} result 若成功，则固定返回 success
 *
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": "success",
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Task Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.post('/messages/:taskId/stop', async (req, res) => {
  // 解析出 :taskId
  const { taskId } = req.params
  await proxyToDify(req, res, { url: '/chat-messages/' + taskId + '/stop' })
})

/**
 * @api {post} /v1/chat/messages/:messageId/feedbacks 消息反馈
 * @apiName Feedback
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 对指定消息进行反馈，目前仅支持 Dify 模型
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiParam {String} messageId 消息 ID，流式返回 Chunk 中的 id.
 * @apiBody {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiBody {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiBody {String} rating 用户对消息的响应，点赞 like, 点踩 dislike, 撤销点赞 null
 * @apiBody {String} [content] 用户对消息的评论内容。
 * @apiSuccess {String} result 若成功，则固定返回 success
 *
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": "success",
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Message Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.post('/messages/:messageId/feedbacks', async (req, res) => {
  // 解析出 :messageId
  const { messageId } = req.params
  await proxyToDify(req, res, { url: '/messages/' + messageId + '/feedbacks' })
})

/**
 * @api {get} /v1/chat/messages/:messageId/suggested 获取推荐问题列表
 * @apiName Suggested
 * @apiGroup Chat
 * @apiVersion 1.0.0
 * @apiDescription 获取推荐问题列表
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiParam {String} messageId 消息 ID，流式返回 Chunk 中的 id.
 * @apiQuery {String} model='dify|Chat' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiQuery {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 * @apiSuccess {Object} result 返回的数据
 * @apiSuccess {Array} result.data 返回的推荐问题列表
 *
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": {
 *      data: ["suggest a","suggest b","suggest c"]
 *   }
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "not_found",
 *       "message": "Message Not Exists.",
 *       "status": 404,
 *       "success": false
 *     }
 */
router.get('/messages/:messageId/suggested', async (req, res) => {
  // 解析出 :messageId
  const { messageId } = req.params
  await proxyToDify(req, res, { url: '/messages/' + messageId + '/suggested' })
})

export default router
