const MAX_LENGTH = 200
const HISTORY = 100
const LIMIT = 5
const WINDOW_MS = 10 * 1000

const LINK = /https?:|www\.|t\.me|@[a-z0-9_]{3,}|[a-z0-9-]{2,}\.(?:com|net|org|ua|ru|me|io|gg|link|xyz|info|site|online)(?![a-z])/i

const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

function cleanMessage(text) {
    if (typeof text !== 'string') return ''
    return text.normalize('NFC').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH)
}

const hasLink = (text) => LINK.test(text)

function createChatLimit(now = Date.now) {
    let sent = []
    return () => {
        sent = sent.filter(t => now() - t < WINDOW_MS)
        if (sent.length >= LIMIT) return false
        sent.push(now())
        return true
    }
}

module.exports = { cleanMessage, hasLink, createChatLimit, HISTORY, LIMIT, MAX_LENGTH }
