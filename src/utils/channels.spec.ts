import { parseChannelDefinitions } from './channels'

jest.mock('push-all-in-one', () => ({
    PushAllInOne: { ServerChanTurbo: {}, Dingtalk: {}, Ntfy: {} },
    runPushAllInOne: jest.fn(async () => ({ data: 'ok', status: 200 })),
}))

const parse = (raw: string) => parseChannelDefinitions(raw)

describe('parseChannelDefinitions', () => {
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
