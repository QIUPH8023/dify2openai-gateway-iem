import { Buffer } from 'buffer'
import FormData from 'form-data'
import { log } from '../config/logger.js'

const STREAM_THRESHOLD = 1024 * 1024 // 1MB为阈值，小于则缓冲，大于则流式

/**
 * @param {import("node-fetch").Response} resp
 * @param {import("express").Response} res
 */
export async function handleMediaResponse(resp, res) {
  try {
    const contentLength = parseInt(resp.headers.get('content-length') || '0')
    if (contentLength) {
      res.set('Content-Length', contentLength.toString())
    }
    // 根据大小选择传输方式
    if (contentLength > STREAM_THRESHOLD || !contentLength) {
      // 大文件或未知大小文件使用流式传输
      log('debug', `Using streaming for ${contentLength ? contentLength + ' bytes' : 'unknown size'}`)

      if (!resp.body) {
        res.status(500).send('Internal server error')
        return
      }
      // 管道流式传输
      resp.body.pipe(res)

      resp.body.on('error', (err) => {
        console.error('Stream error:', err)
        if (!res.headersSent) {
          res.status(500).send('Stream error')
        }
      })
    } else {
      // 小文件使用缓冲方式
      log('debug', `Using buffering for ${contentLength} bytes`)
      // 替代已弃用的.buffer()方法
      const arrayBuffer = await resp.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      res.send(buffer)
    }
  } catch (error) {
    log('error', 'Error handling media', error)
    if (!res.headersSent) {
      res.status(502).send('Failed to fetch media')
    }
  }
}

// 获取响应并返回JSON格式

/**
 * @param {import("node-fetch").Response} resp
 * @param {import("express").Response} res
 * @param {{handleResult: (result: any) => any}} options
 */
export async function handleJsonResponse(resp, res, { handleResult }) {
  // 如果返回不是JSON格式，则输出文本内容
  let respResult = null
  try {
    respResult = await resp.json()
  } catch (error) {
    // 处理 resJson 不是对象的情况，如 204 No Content
    respResult = resp.status === 204 ? 'success' : resp.statusText
    log('error', 'Dify 响应不是JSON格式', { result: respResult, error, resp })
  }

  if (respResult) {
    log('info', 'Dify 响应成功: ', respResult)
    // @ts-ignore
    const { result, ...restResult } = typeof respResult === 'string' ? { result: respResult } : respResult
    const message = typeof result === 'string' ? result : ''
    // 修正 result 格式
    let currResult = Object.keys(restResult).length ? restResult : result || ''
    if (typeof handleResult === 'function') {
      currResult = handleResult(currResult)
    }
    log('info', '解析修正 Dify 响应: ', currResult)
    res.status(200).json({
      code: '200',
      message,
      result: currResult,
      success: true,
    })
  } else {
    // 处理 resJson 不是对象的情况
    log('error', 'Dify 响应失败: ', respResult || resp.statusText)
    res
      .status(500)
      .json({ message: 'Dify 响应失败或响应格式错误： ' + (respResult || resp.statusText), success: false })
  }
}

/**
 * @param {import("express").Request} req
 */
export function handleReqBody(req) {
  // 处理已经设置了 formData 的情况。此时原始 body 不是所有的数据

  const { file, body } = req
  const bodyKeys = body ? Object.keys(body) : []

  // 处理没有 body 的情况
  if (!body || bodyKeys.length === 0) {
    return undefined
  }

  // 如果请求方法为 GET，则 body 为空对象，所以需要使用 query
  if (req.method.toLowerCase() === 'get') {
    return undefined
  }

  // 处理 multipart/form-data
  const contentType = req.get('Content-Type') || ''
  if (contentType.includes('application/x-www-form-urlencoded') || contentType.startsWith('text/')) {
    return body
  }
  // 2. 构造新的 FormData 用于转发
  if (file && file.buffer && contentType.startsWith('multipart/form-data')) {
    const formData = new FormData()

    // let fileContentType = file.mimetype.replace('/x-', '/')
    let fileContentType = file.mimetype
    // 如果是 mp3，则使用 mp3 类型
    /* if (file.originalname.endsWith('.mp3')) {
      fileContentType = 'audio/mp3'
    } */
    log('info', `Uploading file ${file.originalname} with content type ${fileContentType}`)

    formData.append('file', file.buffer, {
      filename: file.originalname,
      // 修正类型
      contentType: fileContentType,
    })
    for (let i = 0; i < bodyKeys.length; i++) {
      const key = bodyKeys[i]
      formData.append(key, body[key])
    }
    return formData
  }

  // 默认按 JSON 处理
  try {
    return JSON.stringify(body)
  } catch (err) {
    console.error('Failed to stringify body:', err)
    return undefined
  }
}
