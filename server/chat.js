// Текстовий чат публічної кімнати: незнайомі люди не сидять поруч і не мають спільного дзвінка.
// У приватних кімнатах чату немає — друзі говорять голосом
const MAX_LENGTH = 200
const HISTORY = 100
const LIMIT = 5                 // повідомлень...
const WINDOW_MS = 10 * 1000     // ...за 10 секунд від одного гравця

// Посилання й @адреси в чаті незнайомців — це реклама або шахрайство
const LINK = /https?:|www\.|t\.me|@[a-z0-9_]{3,}|[a-z0-9-]{2,}\.(?:com|net|org|ua|ru|me|io|gg|link|xyz|info|site|online)(?![a-z])/i

// Невидимі символи (керівні, нульової ширини, розриви рядків) — на пробіл
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

function cleanMessage(text) {
    if (typeof text !== 'string') return ''
    return text.normalize('NFC').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH)
}

const hasLink = (text) => LINK.test(text)

// Лічильник на одне підключення: true — можна писати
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
