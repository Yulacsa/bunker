// Оплата через Plata by mono: рахунок, перевірка підпису webhook, преміум і повернення.
// API monobank підробляємо (fetch), а підпис — справжній ECDSA, як у monobank
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const { dbWrites, startServer, stopServer } = require('./helpers')

// Ключі «monobank»: публічний віддаємо через /api/merchant/pubkey, приватним підписуємо webhook
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const pubPem = publicKey.export({ type: 'spki', format: 'pem' })
const sign = (body) => crypto.sign('SHA256', Buffer.from(body), privateKey).toString('base64')

const invoices = []
const realFetch = global.fetch
let url, ioServer

before(async () => {
    Object.assign(process.env, { MONO_TOKEN: 'test-mono-token', MONO_PRICE_UAH: '149', PUBLIC_SERVER_URL: 'https://bunker-api.test' })
    global.fetch = async (input, init = {}) => {
        const href = String(input)
        if (!href.startsWith('https://api.monobank.ua')) return realFetch(input, init)
        assert.equal(init.headers['X-Token'], 'test-mono-token')
        const json = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
        if (href.endsWith('/api/merchant/pubkey')) return json({ key: Buffer.from(pubPem).toString('base64') })
        if (href.endsWith('/api/merchant/invoice/create')) {
            invoices.push(JSON.parse(init.body))
            return json({ invoiceId: 'inv-1', pageUrl: 'https://pay.mbnk.biz/inv-1' })
        }
        return new Response('{}', { status: 404 })
    }
    ;({ url, io: ioServer } = await startServer())
})
after(async () => {
    global.fetch = realFetch
    await stopServer(ioServer)
})

const webhook = (body, signature = sign(body)) => realFetch(`${url}/api/mono-webhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sign': signature }, body,
})

test('ціна з .env і рахунок на сторінку monobank (Apple Pay / Google Pay / картка)', async () => {
    const me = await (await realFetch(`${url}/api/me`, { headers: { Authorization: 'Bearer t1' } })).json()
    assert.deepEqual(me.price, { amount: 14900, currency: 'uah' })

    const res = await realFetch(`${url}/api/create-checkout-session`, {
        method: 'POST', headers: { Authorization: 'Bearer t1', 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: 'lobby' }),
    })
    assert.equal((await res.json()).url, 'https://pay.mbnk.biz/inv-1')
    const inv = invoices.at(-1)
    assert.equal(inv.amount, 14900)
    assert.equal(inv.ccy, 980)
    assert.equal(inv.merchantPaymInfo.reference, 'p1', 'за reference webhook знає, кому вмикати преміум')
    assert.equal(inv.webHookUrl, 'https://bunker-api.test/api/mono-webhook')
    assert.match(inv.redirectUrl, /\/lobby\?payment=success$/)
})

test('webhook із підробленим підписом нічого не вмикає', async () => {
    const before = dbWrites.length
    const body = JSON.stringify({ invoiceId: 'inv-1', status: 'success', amount: 14900, ccy: 980, reference: 'p1' })
    const res = await webhook(body, Buffer.from('fake').toString('base64'))
    assert.equal(res.status, 400)
    assert.equal(dbWrites.length, before)
})

test('оплата пройшла → преміум за акаунтом і рахунком; замала сума — ні', async () => {
    let before = dbWrites.length
    const ok = JSON.stringify({ invoiceId: 'inv-1', status: 'success', amount: 14900, ccy: 980, reference: 'p1' })
    assert.equal((await webhook(ok)).status, 200)
    const write = dbWrites.slice(before).find(w => w.op === 'upsert')
    assert.equal(write.row.email, 'p1@test.local')
    assert.equal(write.row.user_id, 'p1')
    assert.equal(write.row.payment_intent, 'inv-1')
    assert.equal(write.row.is_active, true)

    before = dbWrites.length
    const cheap = JSON.stringify({ invoiceId: 'inv-2', status: 'success', amount: 100, ccy: 980, reference: 'p1' })
    assert.equal((await webhook(cheap)).status, 200)
    assert.equal(dbWrites.length, before, 'підозріла сума — преміум не вмикаємо')
})

test('повернення грошей вимикає преміум саме за цим рахунком', async () => {
    const before = dbWrites.length
    const body = JSON.stringify({ invoiceId: 'inv-1', status: 'reversed', amount: 14900, ccy: 980, reference: 'p1' })
    assert.equal((await webhook(body)).status, 200)
    const write = dbWrites.slice(before).find(w => w.op === 'update')
    assert.equal(write.row.is_active, false)
    assert.ok(write.filters.some(([col, val]) => col === 'payment_intent' && val === 'inv-1'))
})
