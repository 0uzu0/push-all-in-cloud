import { HTTPException } from 'hono/http-exception'
import { runPushAllInOne, type PushType } from 'push-all-in-one'

export type ConfigValue = string | number | boolean
export type OptionValue = string | number | boolean | null | OptionValue[] | { [key: string]: OptionValue }

export interface ChannelConfig {
    name: string
    type: PushType
    config: Record<string, ConfigValue>
    template: Record<string, OptionValue>
}

interface LegacyChannelDefinition {
    name: string
    type: PushType
    aliases: string[]
    required: string[]
    config: (env: NodeJS.ProcessEnv) => Record<string, ConfigValue>
    template: (env: NodeJS.ProcessEnv) => Record<string, OptionValue>
}

function text(env: NodeJS.ProcessEnv, key: string): string {
    return env[key] ?? ''
}

function numberValue(value: string | undefined): number {
    const parsed = Number(value ?? '')
    return Number.isFinite(parsed) ? parsed : 0
}

function optionalNumber(env: NodeJS.ProcessEnv, key: string): number | undefined {
    const raw = env[key]
    if (raw === undefined || raw === '') {
        return undefined
    }
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : undefined
}

function optionalBoolean(env: NodeJS.ProcessEnv, key: string): boolean | undefined {
    const raw = env[key]
    if (raw === undefined || raw === '') {
        return undefined
    }
    return raw === 'true' || raw === '1'
}

function compact<T extends Record<string, unknown>>(value: T): T {
    return Object.fromEntries(
        Object.entries(value).filter(([, item]) => item !== undefined && item !== ''),
    ) as T
}

/**
 * 原项目 batchPushAllInOne 支持的全部渠道。
 * 渠道名即 /push/{渠道名} 中的名称；aliases 同时接受类名/别名。
 * 所有凭证和目标参数都来自原项目环境变量，调用方无需感知。
 */
export const LEGACY_CHANNELS: LegacyChannelDefinition[] = [
    {
        name: 'serverchan',
        type: 'ServerChanTurbo',
        aliases: ['ServerChanTurbo', 'serverchanturbo'],
        required: ['SERVER_CHAN_TURBO_SENDKEY'],
        config: (env) => ({ SERVER_CHAN_TURBO_SENDKEY: text(env, 'SERVER_CHAN_TURBO_SENDKEY') }),
        template: () => ({}),
    },
    {
        name: 'serverchan3',
        type: 'ServerChanV3',
        aliases: ['ServerChanV3', 'serverchanv3'],
        required: ['SERVER_CHAN_V3_SENDKEY'],
        config: (env) => ({ SERVER_CHAN_V3_SENDKEY: text(env, 'SERVER_CHAN_V3_SENDKEY') }),
        template: () => ({}),
    },
    {
        name: 'email',
        type: 'CustomEmail',
        aliases: ['CustomEmail', 'customemail', 'mail'],
        required: ['EMAIL_AUTH_USER', 'EMAIL_AUTH_PASS', 'EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_TO_ADDRESS'],
        config: (env) => compact({
            EMAIL_TYPE: text(env, 'EMAIL_TYPE') || 'text',
            EMAIL_TO_ADDRESS: text(env, 'EMAIL_TO_ADDRESS'),
            EMAIL_AUTH_USER: text(env, 'EMAIL_AUTH_USER'),
            EMAIL_AUTH_PASS: text(env, 'EMAIL_AUTH_PASS'),
            EMAIL_HOST: text(env, 'EMAIL_HOST'),
            EMAIL_PORT: numberValue(env.EMAIL_PORT),
            EMAIL_ALLOW_ADVANCED_OPTIONS: optionalBoolean(env, 'EMAIL_ALLOW_ADVANCED_OPTIONS') ?? false,
            EMAIL_SECURE: optionalBoolean(env, 'EMAIL_SECURE') ?? false,
            EMAIL_REQUIRE_TLS: optionalBoolean(env, 'EMAIL_REQUIRE_TLS') ?? false,
        }),
        template: () => ({}),
    },
    {
        name: 'dingtalk',
        type: 'Dingtalk',
        aliases: ['Dingtalk'],
        required: ['DINGTALK_ACCESS_TOKEN'],
        config: (env) => compact({
            DINGTALK_ACCESS_TOKEN: text(env, 'DINGTALK_ACCESS_TOKEN'),
            DINGTALK_SECRET: text(env, 'DINGTALK_SECRET'),
        }),
        template: (env) => ({ msgtype: text(env, 'DINGTALK_MSG_TYPE') || 'text' }),
    },
    {
        name: 'wecom',
        type: 'WechatRobot',
        aliases: ['WechatRobot', 'wechatrobot', 'wecomrobot'],
        required: ['WECHAT_ROBOT_KEY'],
        config: (env) => ({ WECHAT_ROBOT_KEY: text(env, 'WECHAT_ROBOT_KEY') }),
        template: (env) => ({ msgtype: text(env, 'WECHAT_ROBOT_MSG_TYPE') || 'text' }),
    },
    {
        name: 'wecomapp',
        type: 'WechatApp',
        aliases: ['WechatApp', 'wechatapp'],
        required: ['WECHAT_APP_CORPID', 'WECHAT_APP_AGENTID', 'WECHAT_APP_SECRET'],
        config: (env) => ({
            WECHAT_APP_CORPID: text(env, 'WECHAT_APP_CORPID'),
            WECHAT_APP_AGENTID: numberValue(env.WECHAT_APP_AGENTID),
            WECHAT_APP_SECRET: text(env, 'WECHAT_APP_SECRET'),
        }),
        template: (env) => ({
            msgtype: text(env, 'WECHAT_APP_MSG_TYPE') || 'text',
            touser: text(env, 'WECHAT_APP_USERID') || '@all',
            safe: 0,
            enable_id_trans: 0,
            enable_duplicate_check: 0,
        }),
    },
    {
        name: 'feishu',
        type: 'Feishu',
        aliases: ['Feishu'],
        required: ['FEISHU_APP_ID', 'FEISHU_APP_SECRET', 'FEISHU_RECEIVE_ID'],
        config: (env) => ({
            FEISHU_APP_ID: text(env, 'FEISHU_APP_ID'),
            FEISHU_APP_SECRET: text(env, 'FEISHU_APP_SECRET'),
        }),
        template: (env) => ({
            receive_id_type: text(env, 'FEISHU_RECEIVE_ID_TYPE') || 'open_id',
            receive_id: text(env, 'FEISHU_RECEIVE_ID'),
            msg_type: text(env, 'FEISHU_MSG_TYPE') || 'text',
        }),
    },
    {
        name: 'pushplus',
        type: 'PushPlus',
        aliases: ['PushPlus'],
        required: ['PUSH_PLUS_TOKEN'],
        config: (env) => ({ PUSH_PLUS_TOKEN: text(env, 'PUSH_PLUS_TOKEN') }),
        template: (env) => ({
            template: text(env, 'PUSH_PLUS_TEMPLATE_TYPE') || 'html',
            channel: text(env, 'PUSH_PLUS_CHANNEL_TYPE') || 'wechat',
        }),
    },
    {
        name: 'igot',
        type: 'IGot',
        aliases: ['IGot', 'igot'],
        required: ['I_GOT_KEY'],
        config: (env) => ({ I_GOT_KEY: text(env, 'I_GOT_KEY') }),
        template: () => ({}),
    },
    {
        name: 'qmsg',
        type: 'Qmsg',
        aliases: ['Qmsg', 'qmsg'],
        required: ['QMSG_KEY'],
        config: (env) => ({ QMSG_KEY: text(env, 'QMSG_KEY') }),
        template: (env) => ({ type: 'send', qq: text(env, 'QMSG_QQ') }),
    },
    {
        name: 'xizhi',
        type: 'XiZhi',
        aliases: ['XiZhi', 'xizhi'],
        required: ['XI_ZHI_KEY'],
        config: (env) => ({ XI_ZHI_KEY: text(env, 'XI_ZHI_KEY') }),
        template: () => ({}),
    },
    {
        name: 'pushdeer',
        type: 'PushDeer',
        aliases: ['PushDeer'],
        required: ['PUSH_DEER_PUSH_KEY'],
        config: (env) => compact({
            PUSH_DEER_PUSH_KEY: text(env, 'PUSH_DEER_PUSH_KEY'),
            PUSH_DEER_ENDPOINT: text(env, 'PUSH_DEER_ENDPOINT'),
        }),
        template: (env) => ({ type: text(env, 'PUSH_DEER_PUSH_TYPE') || 'markdown' }),
    },
    {
        name: 'discord',
        type: 'Discord',
        aliases: ['Discord'],
        required: ['DISCORD_WEBHOOK'],
        config: (env) => ({ DISCORD_WEBHOOK: text(env, 'DISCORD_WEBHOOK') }),
        template: (env) => compact({ username: text(env, 'DISCORD_USERNAME') }),
    },
    {
        name: 'telegram',
        type: 'Telegram',
        aliases: ['Telegram'],
        required: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
        config: (env) => compact({
            TELEGRAM_BOT_TOKEN: text(env, 'TELEGRAM_BOT_TOKEN'),
            TELEGRAM_CHAT_ID: numberValue(env.TELEGRAM_CHAT_ID),
            PROXY_URL: text(env, 'PROXY_URL'),
        }),
        template: () => ({ disable_notification: false }),
    },
    {
        name: 'onebot',
        type: 'OneBot',
        aliases: ['OneBot'],
        required: ['ONE_BOT_BASE_URL'],
        config: (env) => compact({
            ONE_BOT_BASE_URL: text(env, 'ONE_BOT_BASE_URL'),
            ONE_BOT_ACCESS_TOKEN: text(env, 'ONE_BOT_ACCESS_TOKEN'),
        }),
        template: (env) => {
            const messageType = text(env, 'ONE_BOT_MSG_TYPE') === 'group' ? 'group' : 'private'
            const receiverId = numberValue(env.ONE_BOT_RECIEVER_ID)
            const template: Record<string, OptionValue> = { message_type: messageType }
            if (messageType === 'group') {
                template.group_id = receiverId
            } else {
                template.user_id = receiverId
            }
            return template
        },
    },
    {
        name: 'ntfy',
        type: 'Ntfy',
        aliases: ['Ntfy'],
        required: ['NTFY_TOPIC'],
        config: (env) => compact({
            NTFY_URL: text(env, 'NTFY_URL') || 'https://ntfy.sh',
            NTFY_TOPIC: text(env, 'NTFY_TOPIC'),
            NTFY_AUTH: text(env, 'NTFY_AUTH'),
        }),
        template: (env) => compact({
            priority: optionalNumber(env, 'NTFY_PRIORITY') ?? 1,
            tags: text(env, 'NTFY_TAGS'),
            click: text(env, 'NTFY_CLICK'),
            actions: text(env, 'NTFY_ACTIONS'),
            filename: text(env, 'NTFY_FILENAME'),
            attach: text(env, 'NTFY_ATTACH'),
            delay: text(env, 'NTFY_DELAY'),
            title: text(env, 'NTFY_TITLE'),
            email: text(env, 'NTFY_EMAIL'),
            icon: text(env, 'NTFY_ICON'),
            markdown: optionalBoolean(env, 'NTFY_MARKDOWN') ?? false,
            cache: optionalBoolean(env, 'NTFY_CACHE') ?? false,
            firebase: optionalBoolean(env, 'NTFY_FIREBASE') ?? false,
            unifiedPush: optionalBoolean(env, 'NTFY_UNIFIED_PUSH') ?? false,
        }),
    },
    {
        name: 'wxpusher',
        type: 'WxPusher',
        aliases: ['WxPusher', 'wxpusher'],
        required: ['WX_PUSHER_APP_TOKEN', 'WX_PUSHER_UID'],
        config: (env) => ({
            WX_PUSHER_APP_TOKEN: text(env, 'WX_PUSHER_APP_TOKEN'),
            WX_PUSHER_UID: text(env, 'WX_PUSHER_UID'),
        }),
        template: () => ({ contentType: 3 }),
    },
]

export function buildChannels(env: NodeJS.ProcessEnv = process.env): Map<string, ChannelConfig> {
    const channels = new Map<string, ChannelConfig>()
    LEGACY_CHANNELS.forEach((definition) => {
        if (!definition.required.every((key) => text(env, key) !== '')) {
            return
        }
        const channel: ChannelConfig = {
            name: definition.name,
            type: definition.type,
            config: definition.config(env),
            template: definition.template(env),
        }
        ;[definition.name, definition.type, definition.type.toLowerCase(), ...definition.aliases]
            .forEach((alias) => {
                if (!channels.has(alias)) {
                    channels.set(alias, channel)
                }
            })
    })
    return channels
}

export function getChannels(): Map<string, ChannelConfig> {
    return buildChannels(process.env)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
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

export function validateOption(value: unknown, field: string): asserts value is Record<string, OptionValue> {
    if (!isPlainObject(value) || !Object.values(value).every(isOptionValue)) {
        throw new HTTPException(400, { message: `${field} must be an object with JSON-serializable values` })
    }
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
        if ('ok' in record && record.ok === false) {
            return 'ok=false'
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
