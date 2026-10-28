// Знахідки перевірки якості: рішення не ухвалює меншість (відключення, перезапуск), чесні імена, здача
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { fork } = require('child_process')
const path = require('path')
const os = require('os')
const fs = require('fs')
const { startServer, stopServer, connect, once, wait, createRoom, makeGame, readyUp, castVotes, cycle } = require('./helpers')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

test('більшість відключилась посеред голосування — голос меншості нікого не виганяє', async () => {
    const { ps, code } = await makeGame(url, 200)
    await readyUp(ps, code)
    let result = null
    ps[0].on('ROUND_RESULT', r => { result = r })
    await castVotes(code, [[ps[0], ps[1]]])
    ps[2].disconnect()
    ps[3].disconnect()
    await wait(300)
    assert.equal(result, null, '1 голос з 4 — не більшість')
    assert.equal(rooms.get(code).phase, 'vote')
})

test('нічия: коли всі розійшлись, рішення само не ухвалюється', async () => {
    const { ps, code } = await makeGame(url, 210)
    await readyUp(ps, code)
    await castVotes(code, cycle(ps))
    assert.ok(rooms.get(code).tieDecision)
    for (const s of ps) s.disconnect()
    await wait(300)
    assert.ok(rooms.get(code).tieDecision, 'чекаємо, поки гравці повернуться й оберуть')
})

test('невидимі символи в імені: не можна взяти чуже імʼя чи порожнє', async () => {
    const host = await connect(url, 't220', 'names-tab-host-01')
    const code = await createRoom(host, 'Оля')
    const a = await connect(url, 't221', 'names-tab-aaaa-01')
    const err1 = once(a, 'JOIN_ERROR')
    a.emit('JOIN_ROOM', { roomCode: code, playerName: 'Оля​' })
    assert.ok(await err1, '«Оля» з невидимим пробілом — те саме імʼя')
    const b = await connect(url, 't222', 'names-tab-bbbb-01')
    const err2 = once(b, 'JOIN_ERROR')
    b.emit('JOIN_ROOM', { roomCode: code, playerName: '​⁠﻿' })
    assert.match((await err2)?.message || '', /імʼя/)
})

test('здача не закінчує раунд: номер раунду й відкриті цього раунду картки лишаються', async () => {
    const ps = []
    for (let i = 0; i < 6; i++) ps.push(await connect(url, `t${230 + i}`, `surrender-tab-${i}0000`))
    const code = await createRoom(ps[0], 'З0')
    for (let i = 1; i < 6; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `З${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)
    ps[0].emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(80)
    ps[5].emit('SURRENDER', { roomCode: code })
    await wait(150)
    const room = rooms.get(code)
    assert.equal(room.round, 1)
    assert.deepEqual(room.revealsThisRound[ps[0].playerId], ['Вік'])
})

// ── Перезапуск сервера (окремий процес, як у persistence.test.js) ──
const roomsFile = path.join(os.tmpdir(), `bunker-fair-${process.pid}.json`)
let child = null
function startChild() {
    return new Promise((resolve, reject) => {
        child = fork(path.join(__dirname, 'server-child.js'), { env: { ...process.env, ROOMS_FILE: roomsFile }, silent: true })
        child.on('message', (m) => { if (m.port) resolve(`http://localhost:${m.port}`) })
        child.on('error', reject)
    })
}
function stopChild() {
    return new Promise((resolve) => {
        if (!child || child.exitCode !== null) return resolve()
        child.once('exit', resolve)
        child.kill()
    })
}
after(async () => { await stopChild(); fs.rmSync(roomsFile, { force: true }) })

test('після перезапуску сервера 2 голоси з 4 не виганяють, поки інші не повернулись', async () => {
    fs.rmSync(roomsFile, { force: true })
    let childUrl = await startChild()
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(childUrl, `t${240 + i}`, `restart-tab-${i}0000`))
    const code = await createRoom(ps[0], 'Р0')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Р${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)
    await readyUp(ps, code)
    await castVotes(code, [[ps[0], ps[3]], [ps[1], ps[3]]])
    await wait(800) // запис у файл відкладений
    for (const s of ps) s.close()
    await stopChild()

    childUrl = await startChild()
    const back = await connect(childUrl, 't240', 'restart-tab-00000')
    let result = null
    back.on('ROUND_RESULT', r => { result = r })
    const state = once(back, 'GAME_STARTED')
    back.emit('GET_GAME_STATE', { roomCode: code })
    assert.equal((await state)?.phase, 'vote')
    await wait(400)
    assert.equal(result, null, 'ніхто не вибув, поки більшість офлайн')
    back.close()
})
