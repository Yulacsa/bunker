// Оплата через Plata by mono (інтернет-еквайринг monobank).
// Сторінка оплати monobank сама показує Apple Pay / Google Pay / картку.
// Схема: створюємо рахунок (invoice) → гравець платить на pay.monobank.ua → monobank шле webhook
// з підписом X-Sign (ECDSA) → перевіряємо підпис відкритим ключем monobank → вмикаємо преміум.
// Документація: https://api.monobank.ua/docs/acquiring.html
const crypto = require('crypto')

const API = 'https://api.monobank.ua'
const isUnset = (value) => !value || /ЗАМІНИТИ|xxxx|\.\.\.|your[-_]/i.test(value)

const token = () => process.env.MONO_TOKEN
const configured = () => !isUnset(process.env.MONO_TOKEN) && Number(process.env.MONO_PRICE_UAH) > 0

// Ціна в копійках (monobank рахує в мінімальних одиницях, 980 — гривня)
const priceKop = () => Math.round(Number(process.env.MONO_PRICE_UAH) * 100)
const price = () => (configured() ? { amount: priceKop(), currency: 'uah' } : null)

async function call(path, { method = 'GET', body } = {}) {
    const res = await fetch(API + path, {
        method,
        headers: { 'X-Token': token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`monobank ${path}: ${res.status} ${data.errText || data.errCode || ''}`.trim())
    return data
}

/**
 * Рахунок на преміум. reference — id акаунта Supabase: за ним webhook знає, кому вмикати преміум.
 * Повертає { invoiceId, pageUrl }
 */
async function createInvoice({ userId, redirectUrl, webHookUrl }) {
    return call('/api/merchant/invoice/create', {
        method: 'POST',
        body: {
            amount: priceKop(),
            ccy: 980,
            merchantPaymInfo: {
                reference: userId,
                destination: 'Преміум «БУНКЕР»: кімнати до 30 гравців і здібності',
                basketOrder: [{ name: 'Преміум «БУНКЕР» назавжди', qty: 1, sum: priceKop(), code: 'premium' }],
            },
            redirectUrl,
            webHookUrl,
            validity: 3600, // рахунок дійсний годину
            paymentType: 'debit',
        },
    })
}

// Поточний стан рахунку (на випадок, якщо webhook запізнився)
const invoiceStatus = (invoiceId) => call(`/api/merchant/invoice/status?invoiceId=${encodeURIComponent(invoiceId)}`)

// Відкритий ключ monobank для перевірки підпису. Кешуємо; якщо підпис не зійшовся — пробуємо оновити ключ раз
let pubKeyPem = null
async function getPubKey(refresh = false) {
    if (!pubKeyPem || refresh) {
        const { key } = await call('/api/merchant/pubkey')
        pubKeyPem = Buffer.from(key, 'base64').toString('utf8')
    }
    return pubKeyPem
}

// Справжній webhook від monobank? rawBody — тіло запиту байт у байт, sign — заголовок X-Sign (base64)
async function verifyWebhook(rawBody, sign) {
    if (!sign || !Buffer.isBuffer(rawBody)) return false
    const check = (pem) => {
        try {
            return crypto.createVerify('SHA256').update(rawBody).verify(pem, Buffer.from(sign, 'base64'))
        } catch {
            return false
        }
    }
    if (check(await getPubKey())) return true
    return check(await getPubKey(true)) // monobank міг змінити ключ
}

module.exports = { configured, price, priceKop, createInvoice, invoiceStatus, verifyWebhook }
