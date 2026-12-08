import dotenv from 'dotenv'

dotenv.config({ path: ['.env.local', '.env'] })

function parseIntEnv(value: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(value ?? '', 10)
    return Number.isNaN(parsed) ? fallback : parsed
}

export const __PROD__ = process.env.NODE_ENV === 'production'
export const __DEV__ = process.env.NODE_ENV === 'development'

export const PORT = parseIntEnv(process.env.PORT, 3000)
export const LOGFILES = process.env.LOGFILES === 'true'
export const TIMEOUT = parseIntEnv(process.env.TIMEOUT, 20000)

export const API_KEY = process.env.API_KEY ?? ''
export const ALLOW_PUBLIC_PUSH = process.env.ALLOW_PUBLIC_PUSH === 'true'

export const FORWARD_API_KEY = process.env.FORWARD_API_KEY ?? ''
export const ALLOW_PUBLIC_FORWARD = process.env.ALLOW_PUBLIC_FORWARD === 'true'
export const ALLOW_PRIVATE_FORWARD = process.env.ALLOW_PRIVATE_FORWARD === 'true'

export const RATE_LIMIT_MAX = parseIntEnv(process.env.RATE_LIMIT_MAX, 60)
export const RATE_LIMIT_WINDOW_MS = parseIntEnv(process.env.RATE_LIMIT_WINDOW_MS, 60000)
export const TRUST_PROXY = process.env.TRUST_PROXY === undefined
    ? Boolean(process.env.VERCEL)
    : process.env.TRUST_PROXY === 'true'

export const CORS_ORIGIN = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

export const PUSH_CHANNELS = process.env.PUSH_CHANNELS ?? ''
