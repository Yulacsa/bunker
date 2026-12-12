const crypto = require('crypto')

const GUEST_TTL_MS = 180 * 24 * 60 * 60 * 1000

function createGuests(serverSecret) {
    const derive = (purpose) => crypto.createHmac('sha256', serverSecret).update(purpose).digest()
    const tokenKey = derive('bunker-guest-token-v1')
    const netKey = derive('bunker-guest-net-v1')
    const sign = (body) => crypto.createHmac('sha256', tokenKey).update(body).digest('base64url')

    return {
        issue(ip, now = Date.now()) {
            const id = crypto.randomBytes(16).toString('hex')
            const net = crypto.createHmac('sha256', netKey).update(String(ip)).digest('hex').slice(0, 16)
            const body = `guest.${id}.${net}.${now + GUEST_TTL_MS}`
            return `${body}.${sign(body)}`
        },
        isGuestToken: (token) => typeof token === 'string' && token.startsWith('guest.'),
        verify(token, now = Date.now()) {
            const m = /^(guest\.([0-9a-f]{32})\.([0-9a-f]{16})\.(\d{13}))\.([\w-]{43})$/.exec(token)
            if (!m) return null
            const [, body, id, net, expires, signature] = m
            if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(sign(body)))) return null
            if (Number(expires) <= now) return null
            return { id: `guest:${id}`, isGuest: true, net }
        },
    }
}

module.exports = { createGuests, GUEST_TTL_MS }
