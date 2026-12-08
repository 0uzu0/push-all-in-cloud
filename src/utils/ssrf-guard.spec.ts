import { assertSafeForwardConfig, isBlockedAddress } from './ssrf-guard'

describe('assertSafeForwardConfig', () => {
    it('允许公网 URL', async () => {
        await expect(assertSafeForwardConfig({ NTFY_URL: 'https://ntfy.sh' })).resolves.toBeUndefined()
    })

    it('拒绝回环地址', async () => {
        await expect(assertSafeForwardConfig({ url: 'http://127.0.0.1:8080' }))
            .rejects.toThrow('指向禁止访问的地址')
    })

    it('拒绝内网地址', async () => {
        await expect(assertSafeForwardConfig({ url: 'http://192.168.1.1' }))
            .rejects.toThrow('指向禁止访问的地址')
    })

    it('拒绝云元数据地址', async () => {
        await expect(assertSafeForwardConfig({ url: 'http://169.254.169.254/latest/meta-data' }))
            .rejects.toThrow('指向禁止访问的地址')
    })

    it('拒绝用户自带代理', async () => {
        await expect(assertSafeForwardConfig({ PROXY_URL: 'http://proxy.example:8080' }))
            .rejects.toThrow('PROXY_URL 不允许在 /forward 中使用')
    })
})

describe('isBlockedAddress', () => {
    it('识别公网与私网 IP', () => {
        expect(isBlockedAddress('1.1.1.1')).toBe(false)
        expect(isBlockedAddress('10.0.0.1')).toBe(true)
        expect(isBlockedAddress('::1')).toBe(true)
    })
})
