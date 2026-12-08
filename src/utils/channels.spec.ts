import { parseChannelDefinitions, pushChannel, pushAllInOneMeta, type ChannelConfig } from './channels'

const runPushAllInOne = jest.fn(async (..._args: unknown[]) => ({ data: 'ok' as unknown, status: 200 }))

jest.mock('push-all-in-one', () => ({
    PushAllInOne: { ServerChanTurbo: {}, Dingtalk: {}, Ntfy: {}, WechatApp: {} },
    runPushAllInOne: (...args: unknown[]) => runPushAllInOne(...args),
}))

const parse = (raw: string) => parseChannelDefinitions(raw)

const channel = (overrides: Partial<ChannelConfig> = {}): ChannelConfig => ({
    name: 'demo',
    type: 'Ntfy',
    config: {},
    template: {},
    ...overrides,
})

describe('parseChannelDefinitions', () => {
    beforeEach(() => runPushAllInOne.mockClear())

    it('解析 apiKey/url/config/template 并合并默认模板', () => {
        const channels = parse(JSON.stringify({
            ntfy: {
                type: 'Ntfy',
                apiKey: 'topic',
                url: 'https://ntfy.sh',
                template: { priority: 3 },
            },
        }))

        expect(channels.get('ntfy')).toEqual({
            name: 'ntfy',
            type: 'Ntfy',
            config: {
                NTFY_TOPIC: 'topic',
                NTFY_URL: 'https://ntfy.sh',
            },
            template: { priority: 3 },
        })
    })

    it('拒绝未知渠道类型', () => {
        expect(() => parse(JSON.stringify({ x: { type: 'Nope' } }))).toThrow('Unknown push type')
    })

    it('跳过 enabled=false 的渠道', () => {
        const channels = parse(JSON.stringify({
            x: { type: 'Ntfy', enabled: false },
        }))
        expect(channels.size).toBe(0)
    })

    it('缺少 apiKey 时不填充主密钥字段', () => {
        const channels = parse(JSON.stringify({
            ding: { type: 'Dingtalk', config: { DINGTALK_ACCESS_TOKEN: 'token' } },
        }))
        expect(channels.get('ding')?.config.DINGTALK_ACCESS_TOKEN).toBe('token')
    })
})

describe('pushAllInOneMeta', () => {
    it('微信应用默认使用 text 并关闭重复检查', () => {
        expect(pushAllInOneMeta.WechatApp.defaultTemplate).toEqual({
            msgtype: 'text',
            touser: '@all',
            safe: 0,
            enable_id_trans: 0,
            enable_duplicate_check: 0,
        })
    })
})

describe('pushChannel', () => {
    beforeEach(() => runPushAllInOne.mockClear())

    it('成功响应原样返回', async () => {
        const response = await pushChannel(channel(), '标题', undefined)
        expect(response).toEqual({ data: 'ok', status: 200, statusText: undefined, headers: undefined })
    })

    it('企业微信业务码非 0 时抛出可识别错误', async () => {
        runPushAllInOne.mockResolvedValueOnce({
            data: { errcode: 40058, errmsg: 'invalid userid' },
            status: 200,
        })
        await expect(pushChannel(channel(), '标题', undefined)).rejects.toThrow('上游推送失败：errcode=40058, errmsg=invalid userid')
    })

    it('success=false 时抛出可识别错误', async () => {
        runPushAllInOne.mockResolvedValueOnce({
            data: { success: false, msg: 'bad token' },
            status: 200,
        })
        await expect(pushChannel(channel(), '标题', undefined)).rejects.toThrow('上游推送失败：success=false, msg=bad token')
    })
})
