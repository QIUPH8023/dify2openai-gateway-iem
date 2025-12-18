// scripts/generate-apidoc.js
import fs from 'fs'
import path from 'path'
import { execSync } from 'child_process'
import dotenv from 'dotenv'

// 根据环境加载对应的 .env 文件
const nodeEnv = process.env.NODE_ENV || 'production'
const envFile = `.env.${nodeEnv}`
dotenv.config({ path: path.resolve(process.cwd(), envFile) })

// 关键路径配置
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3098/api'
const CONFIG_PATH = path.resolve(process.cwd(), 'build/apidoc.json') // 修正路径
const INPUT_DIR = path.resolve(process.cwd(), 'routes') // 扫描注释的源码目录
const OUTPUT_DIR = path.resolve(process.cwd(), 'public/apidoc') // 文档输出目录

// 默认配置（如果文件不存在则使用）
const defaultConfig = {
  name: 'Dify2OpenAI GateWay API Doc.',
  version: '1.0.0',
  title: 'Dify2OpenAI GateWay API Doc.',
}

// 读取或初始化配置
let finalConfig = { ...defaultConfig }
try {
  if (fs.existsSync(CONFIG_PATH)) {
    const existingConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    finalConfig = { ...defaultConfig, ...existingConfig, url: API_BASE_URL } // 合并配置
  } else {
    console.log('⚠️ build/apidoc.json 不存在，使用默认配置')
  }
  console.debug('build/apidoc.json配置:\n', finalConfig)
} catch (err) {
  console.error('❌ 配置文件读取失败:', err.message)
}

// 写入配置（可选：如果你想在脚本目录生成文件）
fs.writeFileSync(CONFIG_PATH, JSON.stringify(finalConfig, null, 2))

// 生成文档（注意：apidoc 默认从项目根目录读取配置）
execSync(`npx apidoc -i ${INPUT_DIR} -o ${OUTPUT_DIR} -c ${CONFIG_PATH}`, {
  stdio: 'inherit',
})

console.log('✅ 文档已生成至:', OUTPUT_DIR)
