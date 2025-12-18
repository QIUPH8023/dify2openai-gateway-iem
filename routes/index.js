import express from 'express'
import modelRoutes from './modules/models.js'
import chatRoutes from './modules/chat.js'
import fileRoutes from './modules/file.js'

const router = express.Router()

// 子路由
router.use('/v1/models', modelRoutes) // 实际路径: /api/v1/models
router.use('/v1/chat', chatRoutes) // 实际路径: /api/v1/chat
router.use('/v1/file', fileRoutes) // 实际路径: /ai-api/v1/file

export default router
