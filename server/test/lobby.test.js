// Лобі, старт гри, повернення після розриву, кінець гри
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, closeAll, once, wait, createRoom } = require('./helpers')

let url, ioServer
before(async () => { ({ url, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

const ADULT = ['Стриптизер', 'Проститутка', 'Інвентар для сексу', 'Колекціонування пікантних фото', 'Написання еротичних оповідань', 'Відкриті стосунки як філософія']

test('код кімнати — 5 символів, дубль імені відхиляється, безкоштовно до 8 гравців', async () => {
    const host = await connect(url, 't1')
    let players = {}
    host.on('PLAYERS_UPDATE', p => { players = p })
    const code = await createRoom(host, 'Хост')
    assert.match(code, /^[A-Z2-9]{5}$/)

    const dup = await connect(url, 't2')
    const dupErr = once(dup, 'JOIN_ERROR')
    dup.emit('JOIN_ROOM', { roomCode: code, playerName: 'хост' })
    assert.equal((await dupErr)?.message, 'Це імʼя вже зайняте в кімнаті')

    let rejected = 0
    for (let i = 3; i < 12; i++) {
        const s = await connect(url, `t${i}`)
        s.on('JOIN_ERROR', () => rejected++)
        s.emit('JOIN_ROOM', { roomCode: code, playerName: `P${i}` })
        await wait(30)
    }
    await wait(200)
    assert.equal(Object.keys(players).length, 8)
    assert.equal(rejected, 2)
})

test('преміум-кімната вміщує більше 8', async () => {
    const vip = await connect(url, 'tVip')
    let players = {}
    vip.on('PLAYERS_UPDATE', p => { players = p })
    const code = await createRoom(vip, 'VIP')
    for (let i = 20; i < 29; i++) {
        const s = await connect(url, `t${i}`)
        s.emit('JOIN_ROOM', { roomCode: code, playerName: `V${i}` })
        await wait(20)
    }
    await wait(200)
    assert.equal(Object.keys(players).length, 10)
})

test('старт: картка бункера, без здібностей у безкоштовній, без карт 18+; повернення після розриву', async () => {
    const ps = []
    for (let i = 30; i < 34; i++) ps.push(await connect(url, `t${i}`))
    const code = await createRoom(ps[0], 'Г')
    let players = {}
    ps[0].on('PLAYERS_UPDATE', p => { players = p })
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Г${i}` }); await wait(30) }

    const started = once(ps[1], 'START_GAME')
    ps[0].emit('START_GAME', { roomCode: code, abilitiesEnabled: true })
    const payload = await started
    assert.ok(payload?.bunker?.area)
    assert.equal(payload.bunker.rooms.length, 3)

    const states = []
    for (const s of ps) {
        const st = once(s, 'GAME_STARTED')
        s.emit('GET_GAME_STATE', { roomCode: code })
        states.push(await st)
    }
    assert.equal(states[0].abilitiesEnabled, false, 'безкоштовна кімната — без здібностей')
    const cards = states.flatMap(st => Object.values(st.myCards))
    assert.equal(cards.length, 24)
    assert.ok(!cards.some(c => ADULT.includes(c)), 'режим 18+ вимкнено')
    assert.ok(states.every(st => /^\d+ (рік|роки|років)$/.test(st.myCards['Вік']) && parseInt(st.myCards['Вік']) >= 18))

    // Розрив і повернення з тим самим акаунтом і вкладкою
    const oldId = ps[1].playerId
    ps[1].disconnect()
    await wait(150)
    assert.equal(players[oldId]?.connected, false)
    const back = await connect(url, 't31')
    const st = once(back, 'GAME_STARTED')
    back.emit('GET_GAME_STATE', { roomCode: code })
    const restored = await st
    assert.equal(back.playerId, oldId)
    assert.deepEqual(restored.myCards, states[1].myCards)
    await wait(100)
    assert.equal(players[oldId]?.connected, true)

    const otherTab = await connect(url, 't31', 'second-tab-xyz')
    assert.notEqual(otherTab.playerId, oldId, 'інша вкладка того самого акаунта — інший гравець')
})

test('реакції: лише дозволені емодзі й не частіше одної на 2 с', async () => {
    const ps = []
    for (let i = 50; i < 54; i++) ps.push(await connect(url, `t${i}`))
    const code = await createRoom(ps[0], 'Р')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Р${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)

    const got = []
    ps[2].on('REACTION', r => got.push(r))
    ps[1].emit('REACT', { roomCode: code, targetId: ps[0].playerId, emoji: '😂' })
    ps[1].emit('REACT', { roomCode: code, targetId: ps[0].playerId, emoji: '🔥' })        // занадто швидко
    ps[3].emit('REACT', { roomCode: code, targetId: ps[0].playerId, emoji: '<script>' })  // не з набору
    ps[3].emit('REACT', { roomCode: code, targetId: 'нема-такого', emoji: '👍' })        // неіснуючий гравець
    await wait(200)
    assert.equal(got.length, 1)
    assert.deepEqual(got[0], { fromName: 'Р1', targetId: ps[0].playerId, emoji: '😂' })
})

test('кінець гри: хроніка з 1-го раунду, загроза, далі дії не приймаються', async () => {
    const ps = []
    for (let i = 40; i < 44; i++) ps.push(await connect(url, `t${i}`))
    const code = await createRoom(ps[0], 'Ф')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Ф${i}` }); await wait(30) }
    let last = null
    ps[0].on('ROUND_RESULT', r => { last = r })
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)
    ps[1].emit('SURRENDER', { roomCode: code }); await wait(100)
    ps[2].emit('SURRENDER', { roomCode: code }); await wait(100)
    assert.equal(last?.gameOver, true)
    assert.deepEqual(last.roundLog.map(r => r.round), [1, 2])
    assert.ok(last.threat)

    let anything = false
    ps[0].on('READY_UPDATE', () => { anything = true })
    ps[0].on('VOTE_STARTED', () => { anything = true })
    ps[0].emit('TOGGLE_READY', { roomCode: code })
    ps[3].emit('TOGGLE_READY', { roomCode: code })
    await wait(150)
    assert.equal(anything, false)
})
