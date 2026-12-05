// Перезапуск сервера не обриває гру; вихід гравців завершує гру; фінал після оновлення сторінки
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { fork } = require('child_process')
const path = require('path')
const os = require('os')
const fs = require('fs')
const { connect, closeAll, once, wait, createRoom } = require('./helpers')

const roomsFile = path.join(os.tmpdir(), `bunker-persist-${process.pid}.json`)
let child = null

// Сервер в окремому процесі — щоб його можна було «вбити» і запустити знову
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

after(async () => {
    closeAll()
    await stopChild()
    fs.rmSync(roomsFile, { force: true })
})

test('гра переживає перезапуск сервера, вихід гравців завершує гру', async () => {
    fs.rmSync(roomsFile, { force: true })
    let url = await startChild()
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${i}`, `persist-tab-${i}`))
    const code = await createRoom(ps[0], 'Хост')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `P${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)
    const before = once(ps[1], 'GAME_STARTED')
    ps[1].emit('GET_GAME_STATE', { roomCode: code })
    const cardsBefore = (await before).myCards
    await wait(800) // запис у файл відкладений на 0,5 с
    assert.ok(fs.existsSync(roomsFile))
    closeAll()
    await stopChild()

    url = await startChild()
    const back = []
    for (let i = 0; i < 4; i++) back.push(await connect(url, `t${i}`, `persist-tab-${i}`))
    const after = once(back[1], 'GAME_STARTED')
    back[1].emit('GET_GAME_STATE', { roomCode: code })
    assert.deepEqual((await after).myCards, cardsBefore)
    for (const i of [0, 2, 3]) back[i].emit('GET_GAME_STATE', { roomCode: code })
    await wait(150)

    // 4 гравці → вижити мають 2. Двоє виходять — гра закінчується сама
    let final = null
    back[0].on('ROUND_RESULT', r => { if (r.gameOver) final = r })
    back[3].emit('LEAVE_ROOM', { roomCode: code }); await wait(100)
    assert.equal(final, null)
    back[2].emit('LEAVE_ROOM', { roomCode: code }); await wait(150)
    assert.equal(final?.survivors.length, 2)

    // Оновлення сторінки на фіналі — результат на місці
    const refreshed = once(back[1], 'GAME_STARTED')
    back[1].emit('GET_GAME_STATE', { roomCode: code })
    assert.equal((await refreshed).finalResult?.survivors.length, 2)
})

test('пошкоджений файл кімнат не стирається: сервер відкладає його копію', async () => {
    await stopChild()
    fs.writeFileSync(roomsFile, '{ це не JSON')
    const url = await startChild()
    const backups = fs.readdirSync(path.dirname(roomsFile)).filter(f => f.startsWith(path.basename(roomsFile) + '.corrupt-'))
    assert.equal(backups.length, 1, 'копія пошкодженого файлу є')
    const full = path.join(path.dirname(roomsFile), backups[0])
    assert.equal(fs.readFileSync(full, 'utf8'), '{ це не JSON')
    fs.rmSync(full, { force: true })
    assert.ok((await fetch(`${url}/health`)).ok)
})
