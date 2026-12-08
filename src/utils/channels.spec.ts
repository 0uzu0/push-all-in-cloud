import { buildChannels, pushChannel, type ChannelConfig } from './channels'

const runPushAllInOne = jest.fn(async (..._args: unknown[]) => ({ data: 'ok' as unknown, status: 200 }))

jest.mock('push-all-in-one', () => ({
    runPushAllInOne: (...args: unknown[]) => runPushAllInOne(...args),
}))

const channel = (overrides: Partial<ChannelConfig> = {}): ChannelConfig => ({
    name: 'demo',
    type: 'Ntfy',
    config: {},
    template: {},
    ...overrides,
})

describe('buildChannels', () => {
    beforeEach(() => runPushAllInOne.mockClear())

    it('只注册必填环境变量完整的渠道', () => {
        const channels = buildChannels({
            SERVER_CHAN_TURBO_SENDKEY: 'sendkey',
            WECHAT_APP_CORPID: 'corpid',
            WECHAT_APP_AGENTID: '1000002',
            WECHAT_APP_SECRET: 'secret',
            WECHAT_APP_USERID: 'userid1|userid2',
        })

        expect(channels.get('serverchan')).toEqual({
            name: 'serverchan',
            type: 'ServerChanTurbo',
            config: { SERVER_CHAN_TURBO_SENDKEY: 'sendkey' },
            template: {},
        })
        expect(channels.get('wecomapp')).toEqual({
            name: 'wecomapp',
            type: 'WechatApp',
            config: {
                WECHAT_APP_CORPID: 'corpid',
                WECHAT_APP_AGENTID: 1000002,
                WECHAT_APP_SECRET: 'secret',
            },
            template: {
                msgtype: 'text',
                touser: 'userid1|userid2',
                safe: 0,
                enable_id_trans: 0,
                enable_duplicate_check: 0,
            },
        })
        // 两个渠道 name + 两个类名（含小写）+ 两个显式别名
        expect(channels.size).toBe(6)
    })

    it('兼容原项目类名与渠道别名', () => {
        const channels = buildChannels({
            SERVER_CHAN_TURBO_SENDKEY: 'sendkey',
            WECHAT_ROBOT_KEY: 'robot-key',
        })

        expect(channels.get('serverchaturbo')).toBeUndefined()
        expect(channels.get('ServerChanTurbo')).toBe(channels.get('serverchan'))
        expect(channels.get('WechatRobot')).toBe(channels.get('wecom'))
        expect(channels.get('wechatrobot')).toBe(channels.get('wecom'))
        expect(channels.get('wecomrobot')).toBe(channels.get('wecom'))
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

    it('合并单次请求的 option 覆盖默认模板', async () => {
        await pushChannel(channel({ template: { a: 1, nested: { x: 1, y: 2 } } }), '标题', undefined, {
            a: 2,
            nested: { x: 3 },
        })

        expect(runPushAllInOne).toHaveBeenCalledWith('标题', '', {
            type: 'Ntfy',
            config: {},
            option: { a: 2, nested: { x: 3, y: 2 } },
        })
    })
})
