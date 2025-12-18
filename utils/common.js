// 生成唯一的请求ID
export function generateId(pre = '') {
  let result = ''
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  for (let i = 0; i < 29; i++) {
    result += characters.charAt(Math.floor(Math.random() * characters.length))
  }
  return (pre ? pre + '-' : '') + result
}
