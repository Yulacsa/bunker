// Безпека: авторизація, криві повідомлення, ліміти, HTTP
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, closeAll, once, wait, createRoom } = require('./helpers')

let url, ioServer
before(async () => { ({ url, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

test('сокет без входу не пускає', async () => {
    const anon = await connect(url, 'not-a-token')
    assert.equal(anon.err, 'unauthorized')
})

test('сокет без коректного id вкладки не пускає', async () => {
    const s = await connect(url, 't1', '!')
    assert.equal(s.err, 'bad_tab')
})

test('криві повідомлення не валять сервер', async () => {
    const s = await connect(url, 't2')
    const events = ['VOTE', 'CREATE_ROOM', 'JOIN_ROOM', 'USE_ABILITY', 'REVEAL_CARD', 'LEAVE_ROOM', 'START_GAME', 'REDIRECT_CONFIRM', 'GET_GAME_STATE']
    for (const ev of events) {
        s.emit(ev)
        s.emit(ev, null)
        s.emit(ev, 'рядок')
        s.emit(ev, { roomCode: '__proto__' })
        s.emit(ev, { roomCode: 'constructor', playerName: 'x' })
    }
    await wait(300)
    const fresh = await connect(url, 't3')
    assert.ok(!fresh.err, 'сервер має й далі приймати підключення')
})

test('з одного акаунта не більше 8 підключень', async () => {
    const socks = []
    for (let i = 0; i < 8; i++) socks.push(await connect(url, 't10', `many-tab-00${i}`))
    assert.ok(socks.every(s => !s.err))
    const ninth = await connect(url, 't10', 'many-tab-0009')
    assert.equal(ninth.err, 'too_many_connections')
    socks.forEach(s => s.close())
})

test('перебір кодів кімнат обмежено', async () => {
    const s = await connect(url, 't11', 'brute-tab-001')
    let notFound = 0
    s.on('JOIN_ERROR', e => { if (e.message === 'Кімнату не знайдено') notFound++ })
    for (let i = 0; i < 10; i++) { s.emit('JOIN_ROOM', { roomCode: `ZZZZ${i}`, playerName: 'b' }); await wait(20) }
    await wait(100)
    const blocked = once(s, 'JOIN_ERROR')
    s.emit('JOIN_ROOM', { roomCode: 'ZZZZZ', playerName: 'b' })
    assert.equal(notFound, 10)
    assert.match((await blocked)?.message || '', /Забагато спроб/)
})

test('надто часті події гальмуються', async () => {
    const s = await connect(url, 't12', 'flood-tab-001')
    const err = once(s, 'ACTION_ERROR')
    for (let i = 0; i < 60; i++) s.emit('VOTE', { roomCode: 'ZZZZ' })
    assert.equal((await err)?.message, 'Забагато дій — зачекай кілька секунд')
})

test('нова кімната виводить зі старої; більше 5 кімнат за хвилину — ні', async () => {
    const spam = await connect(url, 't13', 'spam-tab-0001')
    const first = await createRoom(spam, 'S')
    const second = await createRoom(spam, 'S')
    assert.ok(second)
    const probe = await connect(url, 't14', 'probe-tab-001')
    const probeErr = once(probe, 'JOIN_ERROR')
    probe.emit('JOIN_ROOM', { roomCode: first, playerName: 'probe' })
    assert.equal((await probeErr)?.message, 'Кімнату не знайдено')
    for (let i = 0; i < 3; i++) await createRoom(spam, 'S')
    const limit = once(spam, 'JOIN_ERROR')
    spam.emit('CREATE_ROOM', { playerName: 'S' })
    assert.equal((await limit)?.message, 'Забагато нових кімнат — спробуй за хвилину')
})

test('PING для перевірки звʼязку отримує відповідь', async () => {
    const s = await connect(url, 't15', 'ping-tab-0001')
    const ok = await new Promise(resolve => s.timeout(2000).emit('PING', {}, (err) => resolve(!err)))
    assert.equal(ok, true)
})

test('HTTP: /health, /api/me, оплата, CORS, webhook', async () => {
    const health = await (await fetch(`${url}/health`)).json()
    assert.equal(health.ok, true)

    const noToken = await fetch(`${url}/api/create-checkout-session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"x@x.com"}' })
    assert.equal(noToken.status, 401)

    const vip = await (await fetch(`${url}/api/me`, { headers: { Authorization: 'Bearer tVip' } })).json()
    const free = await (await fetch(`${url}/api/me`, { headers: { Authorization: 'Bearer t1' } })).json()
    assert.equal(vip.isVip, true)
    assert.equal(free.isVip, false)
    assert.deepEqual(free.price, { amount: 14900, currency: 'uah' })

    const alreadyVip = await fetch(`${url}/api/create-checkout-session`, { method: 'POST', headers: { Authorization: 'Bearer tVip' } })
    assert.equal(alreadyVip.status, 400)

    const preflight = await fetch(`${url}/api/me`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' } })
    assert.notEqual(preflight.headers.get('access-control-allow-origin'), 'https://evil.example')

    const webhook = await fetch(`${url}/api/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(webhook.status, 400)
    assert.equal(await webhook.text(), 'Webhook Error')
})
