import express from 'express'
import multer from 'multer'
// 从 utils.js 中导入工具函数
import { proxyToDify } from '../../botType/utils.js'

const router = express.Router()
const fileMulter = multer({
  fileFilter: (req, file, callback) => {
    // 核心代码：将文件名从 latin1 编码转换为 utf8
    file.originalname = Buffer.from(file.originalname, 'latin1').toString('utf8')
    callback(null, true) // 允许文件上传
  },
}) // 不配置存储，仅解析内存中的文件

/**
 * @api {post} /v1/file/upload 上传文件
 * @apiName UploadFile
 * @apiGroup File
 * @apiVersion 1.1.0
 * @apiDescription 上传文件并在发送消息时使用，可实现图文多模态理解。 支持您的应用程序所支持的所有格式。 上传的文件仅供当前终端用户使用。**该接口需使用 multipart/form-data 进行请求**。
 * @apiHeader {String} authorization 用户授权信息，格式为 'Bearer APP_ID'。其他接入方式，请参考首页说明。
 * @apiHeader {String} [auth] 业务系统鉴权token。可选，用于是否可以对接业务系统；或者在对接 Dify 时，传递给 Dify 用于业务系统认证。
 * @apiQuery {String} model='dify' 模型名称，目前仅支持 dify。模型定义方式，请参考首页说明。
 * @apiQuery {String} file 需要上传的文件。
 * @apiQuery {String} user 用户标识，用于定义终端用户的身份。可以是业务系统中的用户 ID、或者免登时的 token（TODO）。
 *
 * @apiSuccess {Object} result 返回的数据
 * @apiSuccess {String} [result.id] uuid。
 * @apiSuccess {String} [result.name] 文件名
 * @apiSuccess {String} [result.size] 文件大小，单位为字节。
 * @apiSuccess {String} [result.extension] 文件后缀名。
 * @apiSuccess {String} [result.mime_type] 文件 MIME 类型。
 * @apiSuccess {String} [result.created_by] 上传者。
 * @apiSuccess {String} [result.created_at] 上传时间。
 * @apiSuccessExample Success-Response:
 * HTTP/1.1 200 OK
 * {
 *   "code": "200",
 *   "success": true,
 *   "result": {
 *     "id": "583107c9e4b0d416b8a2f887",
 *     "name": "example.txt",
 *     "size": 1024,
 *     "extension": ".txt",
 *     "mime_type": "text/plain",
 *     "created_by": "test",
 *     "created_at": "2017-01-05T03:49:45.688Z"
 *   }
 * }
 *
 * @apiErrorExample {json} Error-Response:
 *     HTTP/1.1 404 Not Found
 *     {
 *       "code": "too_many_files",
 *       "message": "Too many files.",
 *       "status": 400,
 *       "success": false
 *     }
 */
router.post('/upload', fileMulter.single('file'), async (req, res) => {
  // 处理 FormData 上传的音频文件
  await proxyToDify(req, res, { url: '/files/upload', hasFormData: true })
})

export default router
