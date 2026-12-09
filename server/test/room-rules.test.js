// Вихід творця, картки всіх перед голосуванням, таємні голоси, чат публічної кімнати, «прибрати гравця»
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, once, wait, createRoom, makeGame, readyUp, castVotes } = require('./helpers')
const { cleanMessage, hasLink, createChatLimit, LIMIT } = require('../chat')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

test('вийшов творець — кімната закривається для всіх; вийшов інший гравець — гра триває', async () => {
    const { ps, code } = await makeGame(url, 300)
    ps[3].emit('LEAVE_ROOM', { roomCode: code }); await wait(100)
    assert.equal(Object.keys(rooms.get(code).players).length, 3)
    assert.equal(rooms.get(code).phase, 'game')

    const closed = Promise.all([once(ps[1], 'ROOM_CLOSED'), once(ps[2], 'ROOM_CLOSED')])
    ps[0].emit('LEAVE_ROOM', { roomCode: code })
    for (const info of await closed) assert.deepEqual(info, { reason: 'creator_left', name: 'A300' })
    assert.equal(rooms.has(code), false)
})

test('творець здався — лишається хостом, гра триває; на фіналі його вихід нікого не викидає', async () => {
    const { ps, code } = await makeGame(url, 310)
    ps[0].emit('SURRENDER', { roomCode: code }); await wait(100)
    const room = rooms.get(code)
    assert.equal(room.phase, 'game')
    assert.equal(room.hostId, ps[0].playerId)
    ps[1].emit('SURRENDER', { roomCode: code }); await wait(100)
    assert.equal(room.phase, 'ended')
    ps[0].emit('LEAVE_ROOM', { roomCode: code }); await wait(100)
    assert.equal(rooms.get(code), room)
    assert.notEqual(room.hostId, ps[0].playerId, 'нову гру зможе почати інший')
})

test('«Готовий» — лише коли картку відкрили всі; здача не скидає відкрите в інших', async () => {
    const { ps, code } = await makeGame(url, 320)
    for (const s of ps.slice(0, 3)) s.emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(100)
    const err = once(ps[0], 'ACTION_ERROR')
    ps[0].emit('TOGGLE_READY', { roomCode: code })
    assert.match((await err)?.message || '', /не всі відкрили/)
    assert.deepEqual(rooms.get(code).readyVoters, {})

    const result = once(ps[0], 'ROUND_RESULT')
    const ready = once(ps[0], 'READY_UPDATE')
    ps[3].emit('SURRENDER', { roomCode: code })
    assert.equal((await result).midRound, true)
    assert.deepEqual((await ready).waitingIds, [], 'чекати більше нікого')
    const started = once(ps[0], 'VOTE_STARTED')
    for (const s of ps.slice(0, 2)) s.emit('TOGGLE_READY', { roomCode: code })
    assert.ok(await started)
})

test('голоси таємні: скільки голосів — видно лише за нічиєї, хто за кого — ніколи', async () => {
    const { ps, code } = await makeGame(url, 330)
    const seen = []
    ps[1].onAny((event, data) => seen.push([event, data]))
    await readyUp(ps, code)
    await castVotes(code, [[ps[0], ps[3]], [ps[1], ps[3]], [ps[2], ps[0]], [ps[3], ps[0]]])
    const tie = seen.find(([e]) => e === 'ROUND_RESULT')[1]
    assert.equal(tie.tieDecision, true)
    assert.deepEqual(tie.voteCounts.map(v => v.votes), [2, 2])

    seen.length = 0
    for (const s of ps) s.emit('TIE_CHOICE', { roomCode: code, choice: 'skip' })
    await wait(150)
    await readyUp(ps, code, 'Хобі')
    await castVotes(code, [[ps[0], ps[3]], [ps[1], ps[3]], [ps[2], ps[3]], [ps[3], ps[0]]])
    const out = seen.find(([e]) => e === 'ROUND_RESULT')[1]
    assert.equal(out.eliminatedId, ps[3].playerId)
    assert.equal(out.voteCounts, undefined)
    assert.doesNotMatch(JSON.stringify(seen), /voterName|voteBreakdown/)
})

test('хост прибирає: у лобі — будь-кого, у грі — лише того, на кого чекають; назад не зайти', async () => {
    const { ps, code } = await makeGame(url, 340)
    ps[1].emit('KICK_PLAYER', { roomCode: code, targetId: ps[2].playerId }); await wait(80)
    assert.ok(rooms.get(code).players[ps[2].playerId], 'не хост не може')
    for (const s of ps.slice(0, 3)) s.emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(100)
    const err = once(ps[0], 'ACTION_ERROR')
    ps[0].emit('KICK_PLAYER', { roomCode: code, targetId: ps[1].playerId })
    assert.match((await err)?.message || '', /на кого всі чекають/)
    const kicked = once(ps[3], 'ROOM_CLOSED')
    ps[0].emit('KICK_PLAYER', { roomCode: code, targetId: ps[3].playerId })
    assert.equal((await kicked).reason, 'kicked')

    const host = await connect(url, 't350', 'kick-host-tab'), guest = await connect(url, 't351', 'kick-guest-tab')
    const lobby = await createRoom(host, 'Х')
    guest.emit('JOIN_ROOM', { roomCode: lobby, playerName: 'Г' }); await wait(80)
    host.emit('KICK_PLAYER', { roomCode: lobby, targetId: guest.playerId }); await wait(80)
    const refused = once(guest, 'JOIN_ERROR')
    guest.emit('JOIN_ROOM', { roomCode: lobby, playerName: 'Г' })
    assert.match((await refused)?.message || '', /прибрав/)
})

test('чат є лише в публічній кімнаті; новий гравець бачить попереднє; чужі не пишуть', async () => {
    const host = await connect(url, 't360', 'chat-host-tab'), guest = await connect(url, 't361', 'chat-guest-tab'), stranger = await connect(url, 't362', 'chat-stranger')
    const code = await createRoom(host, 'Х')
    host.emit('CHAT_SEND', { roomCode: code, text: 'привіт' }); await wait(80)
    assert.equal(rooms.get(code).chat.length, 0, 'приватна кімната — без чату')

    host.emit('SET_ROOM_PUBLIC', { roomCode: code, isPublic: true }); await wait(50)
    host.emit('CHAT_SEND', { roomCode: code, text: '  Всім   привіт ' }); await wait(50)
    stranger.emit('CHAT_SEND', { roomCode: code, text: 'я не тут' }); await wait(50)
    const history = once(guest, 'CHAT_HISTORY')
    guest.emit('JOIN_ROOM', { roomCode: code, playerName: 'Г' })
    assert.deepEqual((await history).map(m => [m.name, m.text]), [['Х', 'Всім привіт']])

    const link = once(guest, 'CHAT_ERROR')
    guest.emit('CHAT_SEND', { roomCode: code, text: 'заходь t.me/spam' })
    assert.match((await link)?.message || '', /заборонені/)
    const got = once(host, 'CHAT_MESSAGE')
    guest.emit('CHAT_SEND', { roomCode: code, text: 'Хімік' })
    assert.equal((await got).text, 'Хімік')
})

test('чат: вигнаний під час гри лише читає', async () => {
    const { ps, code } = await makeGame(url, 370)
    rooms.get(code).isPublic = true
    ps[3].emit('SURRENDER', { roomCode: code }); await wait(80)
    ps[3].emit('CHAT_SEND', { roomCode: code, text: 'Оля бреше' }); await wait(80)
    assert.equal(rooms.get(code).chat.length, 0)
})

test('чат: чистка тексту, посилання, ліміт', () => {
    assert.equal(cleanMessage(null), '')
    assert.equal(cleanMessage('а'.repeat(500)).length, 200)
    for (const t of ['www.x', 'https://a.b', 'site.com', '@my_channel']) assert.ok(hasLink(t), t)
    for (const t of ['Я лікар.Беріть мене', 'о 2.30', 'Треба вода, їжа і т.д.']) assert.ok(!hasLink(t), t)
    let now = 0
    const allow = createChatLimit(() => now)
    for (let i = 0; i < LIMIT; i++) assert.ok(allow())
    assert.ok(!allow())
    now = 11000
    assert.ok(allow())
})
