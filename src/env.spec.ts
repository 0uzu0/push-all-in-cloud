const mockDotenvConfig = jest.fn(() => ({ parsed: {} }))

jest.mock('dotenv', () => ({
    __esModule: true,
    default: { config: mockDotenvConfig },
}))

const originalEnv = process.env

function loadEnv(overrides: Record<string, string | undefined>): typeof import('./env') {
    jest.resetModules()
    process.env = { ...originalEnv }
    Object.entries(overrides).forEach(([key, value]) => {
        if (value === undefined) {
            delete process.env[key]
            return
        }
        process.env[key] = value
    })
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./env') as typeof import('./env')
}

beforeEach(() => mockDotenvConfig.mockClear())

afterAll(() => {
    process.env = originalEnv
    jest.resetModules()
})

describe('env', () => {
    it('读取默认值', () => {
        const env = loadEnv({
            NODE_ENV: 'test', PORT: undefined, TIMEOUT: undefined, LOGFILES: undefined,
            API_KEY: undefined, ALLOW_PUBLIC_PUSH: undefined,
            FORWARD_API_KEY: undefined, ALLOW_PUBLIC_FORWARD: undefined, ALLOW_PRIVATE_FORWARD: undefined,
            RATE_LIMIT_MAX: undefined,
            RATE_LIMIT_WINDOW_MS: undefined, TRUST_PROXY: undefined, VERCEL: undefined,
            CORS_ORIGIN: undefined, PUSH_CHANNELS: undefined,
        })
        expect(env.PORT).toBe(3000)
        expect(env.TIMEOUT).toBe(20000)
        expect(env.API_KEY).toBe('')
        expect(env.ALLOW_PUBLIC_PUSH).toBe(false)
        expect(env.FORWARD_API_KEY).toBe('')
        expect(env.ALLOW_PUBLIC_FORWARD).toBe(false)
        expect(env.ALLOW_PRIVATE_FORWARD).toBe(false)
        expect(env.RATE_LIMIT_MAX).toBe(60)
        expect(env.RATE_LIMIT_WINDOW_MS).toBe(60000)
        expect(env.TRUST_PROXY).toBe(false)
        expect(env.CORS_ORIGIN).toEqual([])
        expect(env.PUSH_CHANNELS).toBe('')
    })

    it('读取显式配置', () => {
        const env = loadEnv({
            PORT: '8080', TIMEOUT: '5000', LOGFILES: 'true',
            API_KEY: 'secret', ALLOW_PUBLIC_PUSH: 'true',
            FORWARD_API_KEY: 'forward-secret', ALLOW_PUBLIC_FORWARD: 'true', ALLOW_PRIVATE_FORWARD: 'true',
            RATE_LIMIT_MAX: '120', RATE_LIMIT_WINDOW_MS: '30000',
            TRUST_PROXY: 'false', CORS_ORIGIN: 'https://a.example, https://b.example',
            PUSH_CHANNELS: '{}',
        })
        expect(env.PORT).toBe(8080)
        expect(env.TIMEOUT).toBe(5000)
        expect(env.LOGFILES).toBe(true)
        expect(env.API_KEY).toBe('secret')
        expect(env.ALLOW_PUBLIC_PUSH).toBe(true)
        expect(env.FORWARD_API_KEY).toBe('forward-secret')
        expect(env.ALLOW_PUBLIC_FORWARD).toBe(true)
        expect(env.ALLOW_PRIVATE_FORWARD).toBe(true)
        expect(env.RATE_LIMIT_MAX).toBe(120)
        expect(env.RATE_LIMIT_WINDOW_MS).toBe(30000)
        expect(env.TRUST_PROXY).toBe(false)
        expect(env.CORS_ORIGIN).toEqual(['https://a.example', 'https://b.example'])
        expect(env.PUSH_CHANNELS).toBe('{}')
    })

    it('未显式配置 TRUST_PROXY 时仅在 Vercel 上默认开启', () => {
        expect(loadEnv({ TRUST_PROXY: undefined, VERCEL: undefined }).TRUST_PROXY).toBe(false)
        expect(loadEnv({ TRUST_PROXY: undefined, VERCEL: '1' }).TRUST_PROXY).toBe(true)
        expect(loadEnv({ TRUST_PROXY: 'false', VERCEL: '1' }).TRUST_PROXY).toBe(false)
    })
})
