import { serve } from '@hono/node-server'
import { PORT } from './env'
import app from './app'
import logger from './utils/logger'

serve({
    fetch: app.fetch,
    port: PORT,
})

logger.info(`push-all-in-cloud 启动成功，监听端口 ${PORT}`)
logger.info(`推送接口：POST http://localhost:${PORT}/push/{channel}`)
