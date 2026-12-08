import app from './app'
import { assertUpstreamSuccess, getChannels, pushChannel } from './utils/channels'

jest.mock('./utils/channels', () => ({
    getChannels: jest.fn(),
    pushChannel: jest.fn(async () => ({ data: 'pushed', status: 200, statusText: 'OK', headers: {} })),
    assertUpstreamSuccess: jest.fn((response: unknown) => {
        const data = response && typeof response === 'object' ? (response as { data?: unknown }).data : undefined
        if (data && typeof data === 'object' && 'errcode' in data && (data as { errcode?: unknown }).errcode !== 0) {
            throw new Error('上游推送失败：errcode=40058, errmsg=invalid userid')
        }
    }),
    validateOption: jest.fn((value: unknown) => {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            const { HTTPException } = jest.requireActual('hono/http-exception')
            throw new HTTPException(400, { message: 'option must be an object with JSON-serializable values' })
        }
    }),
}))

jest.mock('./utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    winstonLogger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}))

jest.mock('push-all-in-one', () => ({
    PushAllInOne: { ServerChanTurbo: class {}, Ntfy: class {} },
    runPushAllInOne: jest.fn(async () => ({ data: 'forwarded', status: 200 })),
}))

jest.mock('./utils/ssrf-guard', () => ({
    assertSafeForwardConfig: jest.fn(async () => undefined),
    runWithForwardSsrfGuard: jest.fn(async (fn: () => Promise<unknown>) => fn()),
}))

jest.mock('./env', () => ({
    __esModule: true,
    API_KEY: undefined,
    ALLOW_PUBLIC_PUSH: false,
    FORWARD_API_KEY: undefined,
    ALLOW_PUBLIC_FORWARD: false,
    ALLOW_PRIVATE_FORWARD: false,
    RATE_LIMIT_MAX: 0,
    RATE_LIMIT_WINDOW_MS: 60000,
    TRUST_PROXY: true,
    CORS_ORIGIN: [],
    __PROD__: false,
    __DEV__: false,
    PORT: 3000,
    TIMEOUT: 20000,
}))

const mockedGetChannels = jest.mocked(getChannels)
const mockedPushChannel = jest.mocked(pushChannel)
const mockedAssertUpstreamSuccess = jest.mocked(assertUpstreamSuccess) as jest.Mock
const envMock = jest.requireMock('./env') as {
    API_KEY?: string
    ALLOW_PUBLIC_PUSH?: boolean
    FORWARD_API_KEY?: string
    ALLOW_PUBLIC_FORWARD?: boolean
    ALLOW_PRIVATE_FORWARD?: boolean
    __PROD__?: boolean
    __DEV__?: boolean
}

interface ErrorResponse {
    status: number
    statusText: string
    message: string
}

const jsonRequest = (path: string, body: unknown, headers: Record<string, string> = {}) => app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
})

beforeEach(() => {
    mockedPushChannel.mockClear()
    mockedPushChannel.mockImplementation(async () => ({ data: 'pushed', status: 200, statusText: 'OK', headers: {} }))
    mockedAssertUpstreamSuccess.mockClear()
    mockedAssertUpstreamSuccess.mockImplementation((response: unknown) => {
        const data = response && typeof response === 'object' ? (response as { data?: unknown }).data : undefined
        if (data && typeof data === 'object' && 'errcode' in data && (data as { errcode?: unknown }).errcode !== 0) {
            throw new Error('上游推送失败：errcode=40058, errmsg=invalid userid')
        }
    })
    mockedGetChannels.mockReturnValue(new Map([['demo', {
        name: 'demo',
        type: 'ServerChanTurbo',
        config: {},
        template: {},
    }]]) as never)
})

afterEach(() => {
    mockedPushChannel.mockReset()
    mockedAssertUpstreamSuccess.mockReset()
    envMock.API_KEY = undefined
    envMock.ALLOW_PUBLIC_PUSH = false
    envMock.FORWARD_API_KEY = undefined
    envMock.ALLOW_PUBLIC_FORWARD = false
    envMock.ALLOW_PRIVATE_FORWARD = false
    envMock.__PROD__ = false
    envMock.__DEV__ = false
})

describe('POST /push/:channel', () => {
    it('缺少 title 返回 400', async () => {
        const response = await jsonRequest('/push/demo', { desp: '内容' })
        const body = await response.json() as ErrorResponse
        expect(response.status).toBe(400)
        expect(body.message).toContain('title is required')
        expect(mockedPushChannel).not.toHaveBeenCalled()
    })

    it('非法 JSON 返回 400', async () => {
        const response = await app.request('/push/demo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{bad',
        })
        expect(response.status).toBe(400)
    })

    it('title 不是字符串返回 400', async () => {
        const response = await jsonRequest('/push/demo', { title: 123 })
        expect(response.status).toBe(400)
    })

    it('未知渠道返回 404', async () => {
        mockedGetChannels.mockReturnValue(new Map() as never)
        const response = await jsonRequest('/push/unknown', { title: '标题' })
        const body = await response.json() as ErrorResponse
        expect(response.status).toBe(404)
        expect(body.message).toContain('Unknown channel')
        expect(mockedPushChannel).not.toHaveBeenCalled()
    })

    it('按渠道名推送并返回上游响应', async () => {
        const response = await jsonRequest('/push/demo', { title: '标题', desp: '描述' })
        const body = await response.json() as { message: string, data: unknown }
        expect(response.status).toBe(200)
        expect(body).toEqual({ message: 'OK', data: { data: 'pushed', status: 200, statusText: 'OK', headers: {} } })
        expect(mockedPushChannel).toHaveBeenCalledTimes(1)
        expect(mockedPushChannel.mock.calls[0][1]).toBe('标题')
        expect(mockedPushChannel.mock.calls[0][2]).toBe('描述')
    })

    it('上游业务失败时返回 502', async () => {
        mockedPushChannel.mockRejectedValueOnce(new Error('上游推送失败：errcode=40058, errmsg=invalid userid'))
        const response = await jsonRequest('/push/demo', { title: '标题' })
        const body = await response.json() as ErrorResponse
        expect(response.status).toBe(502)
        expect(body.message).toContain('上游推送失败')
    })

    it('配置 API_KEY 后需要 Bearer token', async () => {
        envMock.API_KEY = 'secret'
        const unauthorized = await jsonRequest('/push/demo', { title: '标题' })
        expect(unauthorized.status).toBe(401)
        const authorized = await jsonRequest('/push/demo', { title: '标题' }, { Authorization: 'Bearer secret' })
        expect(authorized.status).toBe(200)
    })

    it('生产环境缺少 API_KEY 且未放行时返回 503', async () => {
        envMock.__PROD__ = true
        envMock.ALLOW_PUBLIC_PUSH = false
        const response = await jsonRequest('/push/demo', { title: '标题' })
        expect(response.status).toBe(503)
        expect(mockedPushChannel).not.toHaveBeenCalled()
    })

    it('ALLOW_PUBLIC_PUSH=true 时生产环境允许匿名访问', async () => {
        envMock.__PROD__ = true
        envMock.ALLOW_PUBLIC_PUSH = true
        const response = await jsonRequest('/push/demo', { title: '标题' })
        expect(response.status).toBe(200)
    })
})

describe('POST /forward', () => {
    it('缺少 title 返回 400', async () => {
        const response = await jsonRequest('/forward', { type: 'Ntfy' })
        expect(response.status).toBe(400)
    })

    it('未知 type 返回 400', async () => {
        const response = await jsonRequest('/forward', { title: '标题', type: 'Unknown' })
        expect(response.status).toBe(400)
    })

    it('临时配置推送成功', async () => {
        const response = await jsonRequest('/forward', {
            title: '标题',
            type: 'Ntfy',
            config: { NTFY_URL: 'https://ntfy.sh', NTFY_TOPIC: 'topic' },
        })
        const body = await response.json() as { message: string, data: unknown }
        expect(response.status).toBe(200)
        expect(body).toEqual({ message: 'OK', data: 'forwarded' })
    })

    it('上游业务失败时返回 502', async () => {
        mockedAssertUpstreamSuccess.mockImplementationOnce(() => {
            throw new Error('上游推送失败：errcode=40058, errmsg=invalid userid')
        })
        const response = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' })
        const body = await response.json() as ErrorResponse
        expect(response.status).toBe(502)
        expect(body.message).toContain('上游推送失败')
    })

    it('配置 FORWARD_API_KEY 后需要 Bearer token', async () => {
        envMock.FORWARD_API_KEY = 'forward-secret'
        const unauthorized = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' })
        expect(unauthorized.status).toBe(401)
        const authorized = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' }, { Authorization: 'Bearer forward-secret' })
        expect(authorized.status).toBe(200)
    })

    it('生产环境缺少 FORWARD_API_KEY 且未放行时返回 503', async () => {
        envMock.__PROD__ = true
        envMock.ALLOW_PUBLIC_FORWARD = false
        const response = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' })
        expect(response.status).toBe(503)
    })

    it('ALLOW_PUBLIC_FORWARD=true 时生产环境允许匿名访问', async () => {
        envMock.__PROD__ = true
        envMock.ALLOW_PUBLIC_FORWARD = true
        const response = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' })
        expect(response.status).toBe(200)
    })
})
