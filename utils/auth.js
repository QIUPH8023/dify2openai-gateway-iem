import { log } from '../config/logger.js'

export function authDifyHeader(req, res, { requestId }) {
  const authHeader = req.headers.authorization
  if (!authHeader) {
    const error = new Error('Missing Authorization header')
    log('error', '缺少 Authorization header', {
      requestId,
      error: error.message,
    })
    res.status(401).json({ message: '缺少 Authorization header', success: false })
    return false
  }
  return true
}
