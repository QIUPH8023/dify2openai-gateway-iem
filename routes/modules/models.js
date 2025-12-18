import express from 'express'
const router = express.Router()

/**
 * @api {get} /v1/models 获取模型列表
 * @apiName GetModels
 * @apiGroup Models
 * @apiSuccess {Object[]} data 模型列表
 * @apiSuccessExample {json} Success-Response:
 *     HTTP/1.1 200 OK
 *     {
 *       data: [
 *       {
 *         id: 'dify',
 *         object: 'model',
 *         owned_by: 'dify',
 *         permission: null,
 *         capabilities: {
 *           vision: true,
 *           file_processing: true,
 *         },
 *       },
 *       ],
 *     }
 *
 */
router.get('/', (req, res) => {
  const models = {
    object: 'list',
    data: [
      {
        id: 'dify',
        object: 'model',
        owned_by: 'dify',
        permission: null,
        capabilities: {
          vision: true,
          file_processing: true,
        },
      },
    ],
  }
  res.json(models)
})

export default router
