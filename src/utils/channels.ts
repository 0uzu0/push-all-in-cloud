import { HTTPException } from 'hono/http-exception'
import { PushAllInOne, PushType, runPushAllInOne } from 'push-all-in-one'
import { PUSH_CHANNELS } from '../env'

export type ConfigValue = string | number | boolean
export type OptionValue = string | number | boolean | null | OptionValue[] | { [key: string]: OptionValue }

export interface ChannelDefinition {
    type: PushType
    apiKey?: string
    url?: string
    config?: Record<string, ConfigValue>
    template?: Record<string, OptionValue>
    enabled?: boolean
}

export interface ChannelConfig {
    name: string
    type: PushType
    config: Record<string, unknown>
    template: Record<string, OptionValue>
}

export const pushAllInOneMeta: Record<PushType, { apiKeyField: string, urlField?: string, defaultTemplate?: Record<string, OptionValue> }> = {
    ServerChanTurbo: { apiKeyField: 'SERVER_CHAN_TURBO_SENDKEY' },
    ServerChanV3: { apiKeyField: 'SERVER_CHAN_V3_SENDKEY' },
    CustomEmail: { apiKeyField: 'EMAIL_AUTH_PASS' },
    Dingtalk: { apiKeyField: 'DINGTALK_ACCESS_TOKEN', defaultTemplate: { msgtype: 'text' } },
    WechatRobot: { apiKeyField: 'WECHAT_ROBOT_KEY', defaultTemplate: { msgtype: 'text' } },
    WechatApp: { apiKeyField: 'WECHAT_APP_SECRET', defaultTemplate: { msgtype: 'text', touser: '@all', safe: 0, enable_id_trans: 0, enable_duplicate_check: 0 } },
    Feishu: { apiKeyField: 'FEISHU_APP_SECRET' },
    PushPlus: { apiKeyField: 'PUSH_PLUS_TOKEN', defaultTemplate: { template: 'html', channel: 'wechat' } },
    IGot: { apiKeyField: 'I_GOT_KEY' },
    Qmsg: { apiKeyField: 'QMSG_KEY' },
    XiZhi: { apiKeyField: 'XI_ZHI_KEY' },
    PushDeer: { apiKeyField: 'PUSH_DEER_PUSH_KEY', defaultTemplate: { type: 'markdown' } },
    Discord: { apiKeyField: 'DISCORD_WEBHOOK', urlField: 'DISCORD_WEBHOOK' },
    Telegram: { apiKeyField: 'TELEGRAM_BOT_TOKEN' },
    OneBot: { apiKeyField: 'ONE_BOT_ACCESS_TOKEN', urlField: 'ONE_BOT_BASE_URL' },
    Ntfy: { apiKeyField: 'NTFY_TOPIC', urlField: 'NTFY_URL' },
    WxPusher: { apiKeyField: 'WX_PUSHER_APP_TOKEN' },
    WPush: { apiKeyField: 'WPUSH_APIKEY', defaultTemplate: { channel: 'wechat' } },
}

const pushTypes = new Set<string>(Object.keys(PushAllInOne))

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isConfigValue(value: unknown): value is ConfigValue {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

function isOptionValue(value: unknown): value is OptionValue {
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return true
    }
    if (Array.isArray(value)) {
        return value.every(isOptionValue)
    }
    if (isPlainObject(value)) {
        return Object.values(value).every(isOptionValue)
    }
    return false
}

function normalizeScalar(value: unknown): string {
    if (typeof value === 'string') {
        return value
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value)
    }
    throw new HTTPException(400, { message: 'channel values must be strings, numbers, or booleans' })
}

export function parseChannelDefinitions(raw: string): Map<string, ChannelConfig> {
    const channels = new Map<string, ChannelConfig>()
    if (!raw.trim()) {
        return channels
    }

    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    } catch {
        throw new Error('PUSH_CHANNELS must be valid JSON')
    }

    if (!isPlainObject(parsed)) {
        throw new Error('PUSH_CHANNELS must be a JSON object keyed by channel name')
    }

    Object.entries(parsed).forEach(([name, rawDefinition]) => {
        if (!name || !/^[A-Za-z0-9_-]+$/.test(name)) {
            throw new Error(`Invalid channel name: ${name}`)
        }
        if (!isPlainObject(rawDefinition)) {
            throw new Error(`Invalid channel definition: ${name}`)
        }
        if (rawDefinition.enabled === false) {
            return
        }

        const type = normalizeScalar(rawDefinition.type)
        if (!pushTypes.has(type)) {
            throw new Error(`Unknown push type: ${type}`)
        }

        const meta = pushAllInOneMeta[type as PushType]
        const config: Record<string, unknown> = {}
        const rawConfig = rawDefinition.config === undefined ? {} : rawDefinition.config
        if (!isPlainObject(rawConfig)) {
            throw new Error(`Invalid channel config: ${name}`)
        }
        Object.entries(rawConfig).forEach(([key, value]) => {
            if (!isConfigValue(value)) {
                throw new Error(`Invalid channel config value: ${name}.${key}`)
            }
            config[key] = value
        })

        const apiKey = rawDefinition.apiKey === undefined ? undefined : normalizeScalar(rawDefinition.apiKey)
        if (apiKey !== undefined) {
            config[meta.apiKeyField] = apiKey
        }
        if (rawDefinition.url !== undefined) {
            const url = normalizeScalar(rawDefinition.url)
            if (!meta.urlField) {
                throw new Error(`Channel ${type} does not support a url field`)
            }
            config[meta.urlField] = url
        }

        const template: Record<string, OptionValue> = { ...(meta.defaultTemplate ?? {}) }
        if (rawDefinition.template !== undefined) {
            if (!isPlainObject(rawDefinition.template)) {
                throw new Error(`Invalid channel template: ${name}`)
            }
            Object.entries(rawDefinition.template).forEach(([key, value]) => {
                if (!isOptionValue(value)) {
                    throw new Error(`Invalid channel template value: ${name}.${key}`)
                }
                template[key] = value
            })
        }

        channels.set(name, {
            name,
            type: type as PushType,
            config,
            template,
        })
    })

    return channels
}

function mergeOption(template: Record<string, OptionValue>, override: Record<string, OptionValue>): Record<string, OptionValue> {
    const result: Record<string, OptionValue> = {}
    Object.entries(template).forEach(([key, value]) => {
        result[key] = isPlainObject(value) ? { ...value } : value
    })
    Object.entries(override).forEach(([key, value]) => {
        const current = result[key]
        result[key] = isPlainObject(current) && isPlainObject(value)
            ? { ...current, ...value }
            : value
    })
    return result
}

function validateOption(value: unknown, field: string): asserts value is Record<string, OptionValue> {
    if (!isPlainObject(value) || !Object.values(value).every(isOptionValue)) {
        throw new HTTPException(400, { message: `${field} must be an object with JSON-serializable values` })
    }
}

export function getChannels(): Map<string, ChannelConfig> {
    return parseChannelDefinitions(PUSH_CHANNELS)
}

type UpstreamResponse = Partial<{
    data: unknown
    status: number
    statusText: string
    headers: unknown
}>

function getResponseData(response: unknown): unknown {
    if (!response || typeof response !== 'object') {
        return undefined
    }
    return (response as { data?: unknown }).data
}

/**
 * 检查业务码字段。只把明确的失败哨兵当作失败，避免把成功响应中的
 * 订单号/消息 ID（例如 code=200、大整数）误判为失败。
 */
function assertUpstreamSuccess(response: unknown): void {
    const body = getResponseData(response)
    if (!body || typeof body !== 'object') {
        return
    }
    const record = body as Record<string, unknown>
    const failure = (() => {
        if ('errcode' in record && record.errcode !== 0 && record.errcode !== '0') {
            return `errcode=${String(record.errcode)}${record.errmsg !== undefined ? `, errmsg=${String(record.errmsg)}` : ''}`
        }
        if ('success' in record && record.success === false) {
            return `success=false${record.msg !== undefined ? `, msg=${String(record.msg)}` : ''}`
        }
        if ('data' in record) {
            const nested = record.data
            if (nested && typeof nested === 'object') {
                const inner = nested as Record<string, unknown>
                if ('code' in inner && inner.code !== 0 && inner.code !== '0' && inner.code !== 200 && inner.code !== '200') {
                    return `data.code=${String(inner.code)}${inner.msg !== undefined ? `, msg=${String(inner.msg)}` : ''}`
                }
            }
        }
        return undefined
    })()
    if (failure) {
        throw new Error(`上游推送失败：${failure}`)
    }
}

export async function pushChannel(
    channel: ChannelConfig,
    title: string,
    desp: string | undefined,
    override?: Record<string, OptionValue>,
): Promise<unknown> {
    const option = override ? mergeOption(channel.template, override) : { ...channel.template }
    const response = await runPushAllInOne(title, desp ?? '', {
        type: channel.type,
        config: channel.config,
        option,
    } as never) as UpstreamResponse
    assertUpstreamSuccess(response)
    return {
        data: response.data,
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
    }
}

export { validateOption }
