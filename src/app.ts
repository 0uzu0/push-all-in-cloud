import { Hono, type Context } from 'hono'
import { logger } from 'hono/logger'
import { timeout } from 'hono/timeout'
import { bearerAuth } from 'hono/bearer-auth'
import { HTTPException } from 'hono/http-exception'
import { StatusCode } from 'hono/utils/http-status'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { bodyLimit } from 'hono/body-limit'
import {
    ALLOW_PUBLIC_PUSH, API_KEY, CORS_ORIGIN, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS,
    TIMEOUT, TRUST_PROXY, __DEV__, __PROD__,
} from './env'
import { getChannels, pushChannel, validateOption, type OptionValue } from './utils/channels'
import { winstonLogger } from './utils/logger'
import { rateLimit } from './utils/rate-limit'

const app = new Hono()

const MAX_REQUEST_BODY_SIZE = 1024 * 1024

const CONTENT_SECURITY_POLICY = {
    defaultSrc: ['\'self\''],
    baseUri: ['\'self\''],
    scriptSrc: ['\'none\''],
    scriptSrcAttr: ['\'none\''],
    styleSrc: ['\'self\''],
    styleSrcAttr: ['\'none\''],
    imgSrc: ['\'self\'', 'data:'],
    fontSrc: ['\'self\'', 'data:'],
    connectSrc: ['\'none\''],
    objectSrc: ['\'none\''],
    frameAncestors: ['\'none\''],
    formAction: ['\'self\''],
}

app.use(logger())
app.use(timeout(TIMEOUT))
if (CORS_ORIGIN.length > 0) {
    app.use(cors({ origin: CORS_ORIGIN.includes('*') ? '*' : CORS_ORIGIN }))
}
app.use(secureHeaders({
    contentSecurityPolicy: CONTENT_SECURITY_POLICY,
    xFrameOptions: 'DENY',
}))
app.use('/push/*', rateLimit({
    keyPrefix: 'api',
    max: RATE_LIMIT_MAX,
    windowMs: RATE_LIMIT_WINDOW_MS,
    trustProxy: TRUST_PROXY,
}))
app.use('/push/*', bodyLimit({ maxSize: MAX_REQUEST_BODY_SIZE }))

if (__PROD__ && !API_KEY && !ALLOW_PUBLIC_PUSH) {
    winstonLogger.warn('API_KEY 未设置：生产环境 /push 将返回 503。如确需匿名访问，请设置 ALLOW_PUBLIC_PUSH=true')
}
if (ALLOW_PUBLIC_PUSH) {
    winstonLogger.warn('ALLOW_PUBLIC_PUSH=true：/push 可被匿名调用，存在推送被盗刷的风险')
}

async function readJson<T>(c: Context): Promise<T> {
    try {
        return await c.req.json<T>()
    } catch {
        throw new HTTPException(400, { message: 'Invalid JSON body' })
    }
}

const STATUS_TEXT: Record<number, string> = {
    '400': 'BAD_REQUEST',
    '401': 'UNAUTHORIZED',
    '403': 'FORBIDDEN',
    '404': 'NOT_FOUND',
    '405': 'METHOD_NOT_ALLOWED',
    '413': 'PAYLOAD_TOO_LARGE',
    '429': 'TOO_MANY_REQUESTS',
    '502': 'BAD_GATEWAY',
    '503': 'SERVICE_UNAVAILABLE',
    '504': 'GATEWAY_TIMEOUT',
}

app.onError((error, c) => {
    let status = 500
    let statusText = 'INTERNAL_SERVER_ERROR'
    let message = 'Internal Server Error'
    if (error instanceof HTTPException) {
        const response = error.getResponse()
        status = response.status
        statusText = response.statusText || STATUS_TEXT[status] || statusText
        message = error.message || statusText
    } else if (error instanceof Error && error.message.startsWith('上游推送失败')) {
        status = 502
        statusText = 'BAD_GATEWAY'
        message = error.message
    } else if (__DEV__) {
        message = error.stack ?? error.message
    }
    c.status(status as StatusCode)
    winstonLogger.error(`Error in ${c.req.path}: \n${error.stack ?? error.message}`)
    return c.json({ status, statusText, message })
})

interface PushBody {
    title: string
    desp?: string
    option?: Record<string, OptionValue>
}

function assertString(value: unknown, field: string): asserts value is string {
    if (typeof value !== 'string') {
        throw new HTTPException(400, { message: `${field} must be a string` })
    }
}

app.post('/push/:channel', async (c, next) => {
    if (API_KEY) {
        return bearerAuth({ token: API_KEY })(c, next)
    }
    if (__PROD__ && !ALLOW_PUBLIC_PUSH) {
        throw new HTTPException(503, {
            message: 'API_KEY is required in production; set ALLOW_PUBLIC_PUSH=true to allow anonymous /push',
        })
    }
    return next()
}, async (c) => {
    const channelName = c.req.param('channel')
    const channels = getChannels()
    const channel = channels.get(channelName)
    if (!channel) {
        throw new HTTPException(404, { message: `Unknown channel: ${channelName}` })
    }

    const body = await readJson<PushBody>(c)
    if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HTTPException(400, { message: 'title is required' })
    }
    assertString(body.title, 'title')
    if (body.desp !== undefined) {
        assertString(body.desp, 'desp')
    }
    if (body.option !== undefined) {
        validateOption(body.option, 'option')
    }

    const data = await pushChannel(channel, body.title, body.desp, body.option)
    c.header('X-Push-Channel', channel.name)
    c.header('X-Push-Type', channel.type)
    return c.json({ message: 'OK', data })
})

export default app
