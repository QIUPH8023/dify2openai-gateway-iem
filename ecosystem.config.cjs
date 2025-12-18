module.exports = {
  apps: [
    {
      // 应用名称
      name: 'dify2openai-gateway',

      // 入口文件
      script: 'app.js',

      // 实例数量
      instances: 1,

      // 自动重启
      autorestart: true,

      // 监控变化
      watch: false,

      // 自定义日志文件路径
      output: '.pm2/logs/out.log', // 标准输出日志文件
      error: '.pm2/logs/err.log', // 错误输出日志文件
      log_date_format: 'YYYY-MM-DD HH:mm:ss' // 日志日期格式
    }
  ]
}
