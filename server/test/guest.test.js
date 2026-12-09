// Гра без реєстрації: гість заходить у готову кімнату й грає як усі, але не створює кімнат і не має преміуму
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, once, wait, createRoom } = require('./helpers')
const { createGuests, GUEST_TTL_MS } = require('../guest')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

const newGuest = async () => (await (await fetch(`${url}/api/guest`, { method: 'POST' })).json()).token
const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } })

test('токен: свій приймаємо, чужий, змінений і прострочений — ні', () => {
    const guests = createGuests('secret-a')
    const token = guests.issue('1.2.3.4')
    const user = guests.verify(token)
    assert.match(user.id, /^guest:[0-9a-f]{32}$/)
    assert.equal(user.email, undefined)
    assert.ok(!token.includes('1.2.3.4'), 'IP у токені не видно')
    assert.equal(guests.verify(guests.issue('1.2.3.4')).net, user.net, 'одна мережа — один відбиток')
    assert.notEqual(guests.verify(guests.issue('1.2.3.4')).id, user.id)

    assert.equal(createGuests('secret-b').verify(token), null)
    assert.equal(guests.verify(token, Date.now() + GUEST_TTL_MS + 1), null)
    const parts = token.split('.')
    parts[3] = String(Number(parts[3]) + 1000)
    assert.equal(guests.verify(parts.join('.')), null, 'продовжити термін самому не вийде')
    assert.equal(guests.verify('guest.x'), null)
})

test('гості заходять за кодом і грають; після оновлення гість на своєму місці', async () => {
    const tokens = []
    tokens.push('t950')
    for (let i = 1; i < 4; i++) tokens.push(await newGuest())
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, tokens[i], `guest-tab-${i}`))
    const code = await createRoom(ps[0], 'Хост')
    assert.ok(code)
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Гість${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code, abilitiesEnabled: true })
    await wait(200)
    const room = rooms.get(code)
    assert.notEqual(room.phase, 'lobby')
    assert.equal(room.isVip, false)
    assert.equal(room.abilitiesEnabled, false)

    const before = ps[1].playerId
    ps[1].close()
    const again = await connect(url, tokens[1], 'guest-tab-1')
    assert.equal(again.playerId, before)
})

test('створити кімнату гість не може, навіть якщо надішле запит без кнопки', async () => {
    const guest = await connect(url, await newGuest(), 'guest-create-tab')
    const before = rooms.size
    const err = once(guest, 'JOIN_ERROR')
    guest.emit('CREATE_ROOM', { playerName: 'Гість' })
    assert.match((await err).message, /увійди в акаунт/)
    assert.equal(rooms.size, before)
})

test('гість не бачить списку публічних кімнат, не має преміуму й купити його не може', async () => {
    const token = await newGuest()
    assert.equal((await fetch(`${url}/api/public-rooms`, auth(token))).status, 401)
    assert.equal((await (await fetch(`${url}/api/me`, auth(token))).json()).isVip, false)
    const buy = await fetch(`${url}/api/create-checkout-session`, { method: 'POST', ...auth(token) })
    assert.equal(buy.status, 401)
})

test('підроблений токен гостя сервер не пускає', async () => {
    const fake = createGuests('wrong-secret').issue('1.1.1.1')
    assert.equal((await connect(url, fake, 'guest-fake-tab')).err, 'unauthorized')
    assert.equal((await fetch(`${url}/api/public-rooms`, auth(fake))).status, 401)
})

test('перебір кодів: нові гості з тієї самої мережі не обнуляють ліміт', async () => {
    const tryCodes = async (n) => {
        const s = await connect(url, await newGuest(), `guest-brute-${n}`)
        const messages = []
        s.on('JOIN_ERROR', e => messages.push(e.message))
        for (let i = 0; i < 10; i++) s.emit('JOIN_ROOM', { roomCode: 'ZZZZZ', playerName: 'X' })
        await wait(150)
        return messages
    }
    for (let n = 0; n < 4; n++) assert.ok((await tryCodes(n)).every(m => m === 'Кімнату не знайдено'))
    assert.ok((await tryCodes(4)).every(m => m.startsWith('Забагато спроб')))
    // Акаунта в тій самій мережі це не зачіпає
    const account = await connect(url, 't901', 'guest-brute-acc')
    const err = once(account, 'JOIN_ERROR')
    account.emit('JOIN_ROOM', { roomCode: 'ZZZZZ', playerName: 'X' })
    assert.equal((await err).message, 'Кімнату не знайдено')
})
