import app from './app'
import { getChannels, pushChannel } from './utils/channels'

jest.mock('./utils/channels', () => ({
    getChannels: jest.fn(),
    pushChannel: jest.fn(async () => ({ data: 'pushed', status: 200, statusText: 'OK', headers: {} })),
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

jest.mock('./env', () => ({
    __esModule: true,
    API_KEY: undefined,
    ALLOW_PUBLIC_PUSH: false,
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
const envMock = jest.requireMock('./env') as {
    API_KEY?: string
    ALLOW_PUBLIC_PUSH?: boolean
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
    mockedGetChannels.mockReturnValue(new Map([['demo', {
        name: 'demo',
        type: 'ServerChanTurbo',
        config: {},
        template: {},
    }]]) as never)
})

afterEach(() => {
    mockedPushChannel.mockReset()
    envMock.API_KEY = undefined
    envMock.ALLOW_PUBLIC_PUSH = false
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

    it('空白标题返回 400', async () => {
        const response = await jsonRequest('/push/demo', { title: '   ' })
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
        expect(response.headers.get('X-Push-Channel')).toBe('demo')
        expect(response.headers.get('X-Push-Type')).toBe('ServerChanTurbo')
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

describe('已移除 /forward', () => {
    it('POST /forward 返回 404', async () => {
        const response = await jsonRequest('/forward', { title: '标题', type: 'Ntfy' })
        expect(response.status).toBe(404)
    })
})
