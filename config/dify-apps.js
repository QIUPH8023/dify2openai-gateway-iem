import 'dotenv/config'
import dotenv from 'dotenv'
import path from 'path'

// 加载 .env 文件（确保路径正确）
dotenv.config({ path: path.resolve(process.cwd(), '.env.' + process.env.NODE_ENV) })

const env = process.env.NODE_ENV || 'development'
console.log('process.env.DIFY_API_URL: ', process.env.DIFY_API_URL)

export const BOT_TYPES = {
  CHAT: 'Chat',
  COMPLETION: 'Completion',
  WORKFLOW: 'Workflow',
}

const apps = {
  // 系统部署环境：development 开发、测试；production: 生产； rel: 预发布环境
  development: {
    // APP_ID: { appName: 'APP名称', appKey: 'APP KEY', apiUrl: 'API URL', botType: 'bot类型' },
    '8a0f57eb-2800-453f-91c1-6f4121f56e89': {
      appName: '问数机器人',
      appKey: 'app-NdBjCAsm8yeNX296EFAjd5oy',
      apiUrl: process.env.DIFY_API_URL,
      botType: BOT_TYPES.CHAT,
    },
    'ae866991-3181-4ef2-8902-43a009ffb9cd': { //appid
      appName: '问文机器人',
      appKey: 'app-a7uqqAYEqn0F6SJ2dMWCaKU9', //appkey
      apiUrl: process.env.DIFY_API_URL,
      botType: BOT_TYPES.CHAT,
    },
    '027982c7-5310-42b3-9cd1-f0a4802e7423': {
      appName: '智能隐患识别',
      appKey: 'app-1THnpJ22M68SpyXzNJyMPn09',
      apiUrl: process.env.DIFY_API_URL,
      botType: 'Workflow',
      inputVariable: '',
      outputVariable: 'data',
    },

    '5743b956-d863-42f3-9639-8948559aa638': {
      appName: '智能报告问答',
      appKey: 'app-ZZAAxAl1HWzpFuOrUsfI8I6K',
      apiUrl: process.env.DIFY_API_URL,
      botType: 'Chat',
      inputVariable: '',
      outputVariable: '',
    },
  },
  // 预发布版本
  release: {},
  production: {
        // APP_ID: { appName: 'APP名称', appKey: 'APP KEY', apiUrl: 'API URL', botType: 'bot类型' },
    'ac3be403-f124-49e1-9dad-d16b29878904': {
      appName: '智慧工地-质量模块 Agent',
      appKey: 'app-83JczDxHlQotbnAywoKjyuJi',
      apiUrl: process.env.DIFY_API_URL,
      botType: BOT_TYPES.CHAT,
    },
    'c11c3760-f688-40d0-988c-82a6c171ff2a': {
      appName: '大坝安全知识库问答',
      appKey: 'app-FXQ7BKUjGqxNBcJE6WwynlJz',
      apiUrl: process.env.DIFY_API_URL,
      botType: BOT_TYPES.CHAT,
    },
    '233bf515-e4f7-43c4-b573-adb31378a1f8': {
      appName: '智能隐患识别',
      appKey: 'app-H9elM7xwpMiuIC9mG3QLT35I',
      apiUrl: process.env.DIFY_API_URL,
      botType: 'Workflow',
      inputVariable: '',
      outputVariable: 'data',
    },
    '4d393e12-217b-4714-b04c-6052fc546fdb': {
      appName: '智能报告问答',
      appKey: 'app-3w43nXw7S2391FqZbWZfsF3Q',
      apiUrl: process.env.DIFY_API_URL,
      botType: 'Chat',
      inputVariable: '',
      outputVariable: '',
    },
    "5743b956-d863-42f3-9639-8948559aa638": {
      appName: '问答机器人-mcp',
      appKey: 'app-ZZAAxAl1HWzpFuOrUsfI8I6K',
      apiUrl: process.env.DIFY_API_URL,
      botType: 'Chat',
    }
  },
}

export const DIFY_APPS = apps[env] || {}
