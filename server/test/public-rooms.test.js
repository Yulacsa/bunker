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

test('набір карток випадковий: класичний або тематичний — і тоді катастрофа з нього', async () => {
    const { PACKS } = require('../packs')
    const seen = new Set()
    for (let g = 0; g < 8; g++) {
        const ps = []
        for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${540 + g * 4 + i}`, `pack-tab-${g}-${i}`))
        const code = await createRoom(ps[0], 'Хост')
        for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Г${i}` }); await wait(20) }
        ps[0].emit('START_GAME', { roomCode: code })
        await wait(150)
        const room = rooms.get(code)
        seen.add(room.pack)
        if (room.pack) assert.ok(Object.keys(PACKS[room.pack].disasters).includes(room.disaster), 'катастрофа з набору')
        else assert.ok(!Object.values(PACKS).some(p => p.disasters[room.disaster]), 'класична катастрофа')
        for (const s of ps) s.close()
    }
    assert.ok(seen.size >= 2, 'бувають різні набори')
})
