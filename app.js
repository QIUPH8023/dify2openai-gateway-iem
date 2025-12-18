// app.js

import express from 'express'
import path from 'path'
import http from 'http'

import { log } from './config/logger.js'

import apiRouter from './routes/index.js'

// 检查当前环境
const env = process.env.NODE_ENV || 'development'
log('NODE_ENV: ' + env)

const app = express()

// 配置 CORS 中间件，允许所有跨域请求
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.header('Access-Control-Allow-Headers', '*')
  // @ts-ignore
  res.header('Access-Control-Allow-Credentials', true)
  res.header('Access-Control-Max-Age', '86400')

  if (req.method === 'OPTIONS') {
    return res.sendStatus(200)
  }
  next()
})

// 配置静态文件服务
app.use(express.static('public'))

// 配置请求体解析
app.use(express.json({ limit: '100mb' }))
app.use(express.urlencoded({ limit: '100mb', extended: true }))
app.use(express.raw({ limit: '100mb' }))

// 添加请求体日志（仅开发环境）
app.use((req, res, next) => {
  if (env === 'development') {
    log('info', 'Incoming request', {
      method: req.method,
      path: req.path,
    })

    if (req.method === 'POST') {
      log('debug', 'Raw request body', { body: req.body })
    }
  }
  next()
})

// 根路径
app.get('/', (req, res) => {
  // 文档路径
  res.sendFile(path.join(__dirname, 'public/index.html'))
})

// 为所有路由添加统一前缀 /api
app.use('/ai-api', apiRouter)

const server = http.createServer(app)

server.listen(process.env.PORT || 3098, () => {
  log('info', '服务器启动成功', {
    port: process.env.PORT || 3098,
    env: env,
  })
})
