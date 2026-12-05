// Публічні кімнати: вмикає лише хост, видно лише лобі з місцями, без 18+, список лише для тих, хто увійшов
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, once, wait, createRoom } = require('./helpers')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

const list = async (token = 't1') => (await fetch(`${url}/api/public-rooms`, { headers: { Authorization: `Bearer ${token}` } }))

test('без входу список не віддаємо', async () => {
    assert.equal((await fetch(`${url}/api/public-rooms`)).status, 401)
})

test('публічною кімнату робить лише хост; список показує її з кількістю гравців і мовою', async () => {
    const host = await connect(url, 't501', 'pub-host')
    const guest = await connect(url, 't502', 'pub-guest')
    const code = await createRoom(host, 'Хостиня')
    guest.emit('JOIN_ROOM', { roomCode: code, playerName: 'Гість' })
    await wait(80)

    guest.emit('SET_ROOM_PUBLIC', { roomCode: code, isPublic: true }) // не хост — ігнор
    await wait(80)
    assert.ok(!(await (await list()).json()).rooms.some(r => r.code === code))

    const info = once(guest, 'ROOM_INFO')
    host.emit('SET_ROOM_PUBLIC', { roomCode: code, isPublic: true })
    assert.equal((await info).isPublic, true, 'усі в кімнаті бачать, що вона публічна')
    const found = (await (await list()).json()).rooms.find(r => r.code === code)
    assert.deepEqual(found, { code, host: 'Хостиня', players: 2, max: 8, lang: 'uk' })

    host.emit('SET_ROOM_PUBLIC', { roomCode: code, isPublic: false })
    await wait(80)
    assert.ok(!(await (await list()).json()).rooms.some(r => r.code === code))
})

test('публічна кімната: без 18+ навіть якщо хост увімкнув; після старту зникає зі списку', async () => {
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${510 + i}`, `pub-game-${i}`))
    const code = await createRoom(ps[0], 'Хост')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Г${i}` }); await wait(30) }
    ps[0].emit('SET_ROOM_PUBLIC', { roomCode: code, isPublic: true })
    await wait(80)
    assert.ok((await (await list()).json()).rooms.some(r => r.code === code))
    ps[0].emit('START_GAME', { roomCode: code, adultContent: true })
    await wait(200)
    assert.equal(rooms.get(code).adultContent, false)
    assert.ok(!(await (await list()).json()).rooms.some(r => r.code === code), 'гра йде — у списку її немає')
})

test('тематичний набір: обирає лише хост, катастрофа з набору, у грі є тематичні картки', async () => {
    const { PACKS } = require('../packs')
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${530 + i}`, `pack-tab-${i}`))
    const code = await createRoom(ps[0], 'Хост')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Г${i}` }); await wait(30) }
    ps[1].emit('SET_ROOM_PACK', { roomCode: code, pack: 'space' }) // не хост — ігнор
    await wait(60)
    assert.equal(rooms.get(code).pack, undefined)
    const info = once(ps[2], 'ROOM_INFO')
    ps[0].emit('SET_ROOM_PACK', { roomCode: code, pack: 'zombie' })
    assert.equal((await info).pack, 'zombie', 'усі бачать вибраний набір')
    ps[0].emit('SET_ROOM_PACK', { roomCode: code, pack: 'хакерський' }) // невідомий — класичний
    await wait(60)
    assert.equal(rooms.get(code).pack, null)
    ps[0].emit('SET_ROOM_PACK', { roomCode: code, pack: 'zombie' })
    await wait(60)
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(200)
    const room = rooms.get(code)
    assert.ok(Object.keys(PACKS.zombie.disasters).includes(room.disaster), 'катастрофа з набору')
    const state = once(ps[0], 'GAME_STARTED')
    ps[0].emit('GET_GAME_STATE', { roomCode: code })
    assert.ok((await state).disasterDesc, 'є опис катастрофи')
})
