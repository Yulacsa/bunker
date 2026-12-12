const crypto = require('crypto')

const API = 'https://api.monobank.ua'
const isUnset = (value) => !value || /ЗАМІНИТИ|xxxx|\.\.\.|your[-_]/i.test(value)

const token = () => process.env.MONO_TOKEN
const configured = () => !isUnset(process.env.MONO_TOKEN) && Number(process.env.MONO_PRICE_UAH) > 0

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
            validity: 3600,
            paymentType: 'debit',
        },
    })
}

const invoiceStatus = (invoiceId) => call(`/api/merchant/invoice/status?invoiceId=${encodeURIComponent(invoiceId)}`)

let pubKeyPem = null
async function getPubKey(refresh = false) {
    if (!pubKeyPem || refresh) {
        const { key } = await call('/api/merchant/pubkey')
        pubKeyPem = Buffer.from(key, 'base64').toString('utf8')
    }
    return pubKeyPem
}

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
    return check(await getPubKey(true))
}

module.exports = { configured, price, priceKop, createInvoice, invoiceStatus, verifyWebhook }
