import 'dotenv/config'
import dotenv from 'dotenv'
import { build } from 'esbuild'
import fs from 'fs-extra'
import path from 'path'
import { execSync } from 'child_process'
import minimist from 'minimist'

async function main() {
  // 根据环境加载对应的 .env 文件
  const nodeEnv = process.env.NODE_ENV || 'production'

  // 加载 .env 文件（确保路径正确）
  dotenv.config({ path: path.resolve(process.cwd(), '.env.' + nodeEnv) })

  console.log('process.env.DIFY_API_URL: ', process.env.DIFY_API_URL)

  // 解析命令行参数
  const argv = minimist(process.argv.slice(2), {
    string: ['port', 'env'], // 定义参数类型
    alias: { p: 'port', e: 'env' }, // 短参数别名
    default: { port: '3098', env: nodeEnv }, // 默认值
  })

  console.log('⚙️ 构建配置:', {
    port: argv.port,
    env: argv.env,
  })

  const INPUT_DIR = path.resolve(process.cwd(), 'app.js') // 入口文件
  const OUTPUT_DIR = path.resolve(process.cwd(), 'dist') // 输出目录
  const PUBLIC_DIR = path.resolve(process.cwd(), 'public') // 静态文件目录
  const ecosystemConfig = path.resolve(process.cwd(), 'ecosystem.config.cjs') // pm2 配置文件

  // 0. 清空 dist/ 目录
  await fs.remove(OUTPUT_DIR)

  // 1. 生成 API 文档（根据 env 决定是否生成）
  if (argv.env === 'development') {
    console.log('📄 生成开发环境 API 文档...')
    execSync('npm run docs', { stdio: 'inherit' })
  }

  // 2. 打包主代码（注入环境变量）
  console.log('🔨 打包 JavaScript 代码...')
  await build({
    entryPoints: [INPUT_DIR],
    bundle: true,
    platform: 'node',
    target: 'node18',
    outfile: path.join(OUTPUT_DIR, 'app.cjs'),
    // format: 'esm', // 明确指定 ESM 格式
    format: 'cjs', // 明确指定 CommonJS 格式
    define: {
      'process.env.PORT': JSON.stringify(argv.port),
      'process.env.NODE_ENV': JSON.stringify(argv.env),
      'process.env.DIFY_API_URL': JSON.stringify(process.env.DIFY_API_URL), // 静态替换
    },
    // 开发环境混淆代码
    ...(argv.env !== 'development'
      ? {
          sourcemap: false,
          minify: true, // 生产环境压缩
          minifyIdentifiers: true, // 混淆变量名
          minifySyntax: true, // 简化语法
          minifyWhitespace: true, // 删除空格
          legalComments: 'none', // 移除法律注释
        }
      : {}),
  })

  // 非正式环境复制静态文件
  if (argv.env !== 'development') {
    // 仅复制 index.html
    console.log('📂 复制 index.prod.html...')
    await fs.copy(path.join(PUBLIC_DIR, 'index.prod.html'), path.join(OUTPUT_DIR, 'public/index.html'))
  } else {
    // 3. 复制静态文件
    console.log('📂 复制静态资源...')
    await fs.copy(PUBLIC_DIR, path.join(OUTPUT_DIR, 'public/'))
  }
  // await fs.copy('views/', 'dist/views/')
  const ecosystemConfigOutput = path.join(OUTPUT_DIR, 'ecosystem.config.cjs')
  await fs.copy(ecosystemConfig, ecosystemConfigOutput)
  // 将 ecosystem.config.cjs 中的 app.js 替换为 app.cjs
  const ecosystem = await fs.readFile(ecosystemConfigOutput, 'utf8')
  await fs.writeFile(ecosystemConfigOutput, ecosystem.replace(/app\.js/g, 'app.cjs'))

  // 4. 生成压缩包
  console.log(`🗜 生成${argv.env}环境压缩包...`)
  execSync(`npx bestzip dist.zip dist/*`, { stdio: 'inherit' })

  console.log('✅ 构建完成！')
}

main().catch(console.error)
