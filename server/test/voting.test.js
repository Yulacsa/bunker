// Відкриття карт, готовність, голосування, нічиї, здібності-вето
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, closeAll, once, wait, createRoom, makeGame, readyUp, castVotes, cycle } = require('./helpers')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

const vetoRevote = () => ({ id: 'veto_revote', category: 'Вето', name: 'Вето: Перевибори', desc: '', timing: 'post_elimination', target: 'none', used: false })

test('6 гравців: «Готовий» лише після карти, по 2 карти, більшість стартує голосування, вихід не блокує підрахунок', async () => {
    const ps = []
    for (let i = 1; i <= 6; i++) ps.push(await connect(url, `t${i}`))
    const code = await createRoom(ps[0], 'А')
    for (let i = 1; i < 6; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Г${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code })
    await wait(150)

    const notYet = once(ps[1], 'ACTION_ERROR')
    ps[1].emit('TOGGLE_READY', { roomCode: code })
    assert.match((await notYet)?.message || '', /відкрий картку/)

    // 5 закритих карт / 4 виключення, що лишились → по 2 за раунд
    let revealed = 0
    ps[1].on('CARD_REVEALED', e => { if (e.playerId === ps[0].playerId) revealed++ })
    for (const category of ['Вік', 'Хобі', 'Багаж']) ps[0].emit('REVEAL_CARD', { roomCode: code, category })
    await wait(150)
    assert.equal(revealed, 2)

    for (const s of ps.slice(1)) s.emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(150)
    let voteStarted = false, lastReady = null
    ps[0].on('VOTE_STARTED', () => { voteStarted = true })
    ps[0].on('READY_UPDATE', r => { lastReady = r })

    ps[1].emit('TOGGLE_READY', { roomCode: code }); await wait(80)
    assert.equal(lastReady.readyIds.length, 1)
    assert.equal(lastReady.needed, 4)
    ps[1].emit('TOGGLE_READY', { roomCode: code }); await wait(80)
    assert.equal(lastReady.readyIds.length, 0, 'готовність можна зняти')
    for (const s of ps.slice(0, 3)) s.emit('TOGGLE_READY', { roomCode: code })
    await wait(100)
    assert.equal(voteStarted, false, '3 з 6 — ще не більшість')
    ps[3].emit('TOGGLE_READY', { roomCode: code }); await wait(100)
    assert.equal(voteStarted, true)

    let result = null
    ps[0].on('ROUND_RESULT', r => { result = r })
    const target = ps[1]
    for (const s of [ps[0], ps[2], ps[3], ps[4]]) s.emit('VOTE', { roomCode: code, targetId: target.playerId })
    ps[1].emit('VOTE', { roomCode: code, targetId: ps[0].playerId })
    await wait(150)
    assert.equal(result, null, 'чекаємо останнього')
    ps[5].disconnect() // той, хто не голосував, відключився
    await wait(200)
    assert.equal(result?.eliminatedId, target.playerId)
    assert.equal(result.round, 2)
})

// Нічия → кожен обирає варіант; повертає TIE_DECISION, отриманий першим гравцем
async function tieRound(ps, code, category = 'Вік') {
    const decision = once(ps[0], 'TIE_DECISION')
    await readyUp(ps, code, category)
    await castVotes(code, cycle(ps))
    return decision
}
const choose = async (code, pairs) => {
    for (const [s, choice] of pairs) s.emit('TIE_CHOICE', { roomCode: code, choice })
    await wait(150)
}

test('нічия: більшість обирає «пропустити» — ніхто не вибуває, раунд іде далі; пропуск лише раз за гру', async () => {
    const { ps, code } = await makeGame(url, 20)
    const d = await tieRound(ps, code)
    assert.deepEqual(d.options, ['revote', 'skip', 'lottery'])
    assert.equal(d.candidates.length, 4)

    // Поки вирішують — «Готовий» не діє
    let voteStarted = false
    ps[0].on('VOTE_STARTED', () => { voteStarted = true })
    for (const s of ps) s.emit('TOGGLE_READY', { roomCode: code })
    await wait(100)
    assert.equal(voteStarted, false)

    const decided = once(ps[1], 'TIE_DECIDED')
    await choose(code, [[ps[0], 'skip'], [ps[1], 'skip'], [ps[2], 'skip']])
    const r = await decided
    assert.equal(r.choice, 'skip')
    assert.equal(r.round, 2)
    assert.equal(rooms.get(code).players[ps[3].playerId].alive, true)

    const second = await tieRound(ps, code, 'Хобі')
    assert.deepEqual(second.options, ['revote', 'lottery'], 'вдруге пропустити не можна')
    const err = once(ps[0], 'TIE_DECIDED', 300)
    await choose(code, [[ps[0], 'skip']])
    assert.equal(await err, null, 'недоступний варіант ігнорується')
})

test('нічия: голоси за варіанти порівну — переголосування лише між кандидатами', async () => {
    const { ps, code } = await makeGame(url, 24)
    await tieRound(ps, code)
    const decided = once(ps[0], 'TIE_DECIDED')
    await choose(code, [[ps[0], 'revote'], [ps[1], 'revote'], [ps[2], 'lottery'], [ps[3], 'lottery']])
    assert.equal((await decided).choice, 'revote')
    assert.equal(rooms.get(code).tiedCandidates.length, 4)

    const started = once(ps[0], 'VOTE_STARTED')
    await readyUp(ps, code, 'Хобі')
    assert.equal((await started)?.tiedCandidates.length, 4)
})

test('нічия: жереб — вибуває один із кандидатів', async () => {
    const { ps, code } = await makeGame(url, 32)
    await tieRound(ps, code)
    const result = once(ps[0], 'ROUND_RESULT')
    await choose(code, [[ps[0], 'lottery'], [ps[1], 'lottery'], [ps[2], 'lottery']])
    const res = await result
    assert.ok(res.eliminatedId)
    assert.ok(res.abilityEvents.some(e => e.activatorName === 'Жереб'))
    assert.equal(res.round, 2)
})

test('Перевибори: карти не витікають, «Здатись» заблоковано, раунд не стрибає', async () => {
    const { ps, code } = await makeGame(url, 28)
    rooms.get(code).abilities[ps[1].playerId] = vetoRevote()
    let res = null
    ps[0].on('ROUND_RESULT', r => { res = r })
    await readyUp(ps, code)
    await castVotes(code, [[ps[0], ps[1]], [ps[2], ps[1]], [ps[3], ps[1]], [ps[1], ps[0]]])
    assert.equal(res.revoteAvailable, true)
    assert.equal(res.eliminatedId, ps[1].playerId)
    assert.ok(!('eliminatedCards' in res), 'карти гравця, який може повернутися, не надсилаються')
    assert.equal(res.round, 1)

    const err = once(ps[2], 'ACTION_ERROR')
    ps[2].emit('SURRENDER', { roomCode: code })
    assert.ok(await err)

    ps[1].emit('USE_VETO_REVOTE', { roomCode: code, openCategory: 'Факт' })
    await wait(150)
    await castVotes(code, [[ps[0], ps[2]], [ps[1], ps[2]], [ps[3], ps[2]], [ps[2], ps[0]]])
    assert.equal(res.eliminatedId, ps[2].playerId)
    assert.equal(res.round, 2)
})

test('Перевибори: відмова → карти відкриваються, раунд +1', async () => {
    const { ps, code } = await makeGame(url, 32)
    rooms.get(code).abilities[ps[1].playerId] = vetoRevote()
    let res = null
    ps[0].on('ROUND_RESULT', r => { res = r })
    await readyUp(ps, code)
    await castVotes(code, [[ps[0], ps[1]], [ps[2], ps[1]], [ps[3], ps[1]], [ps[1], ps[0]]])
    ps[1].emit('DECLINE_REVOTE', { roomCode: code })
    await wait(150)
    assert.ok(res.eliminatedCards)
    assert.equal(res.round, 2)
})

test('Захист: Перехоплення — виходить той, у кого 0 голосів', async () => {
    const { ps, code } = await makeGame(url, 36)
    rooms.get(code).abilities[ps[0].playerId] = { id: 'shield_redirect', category: 'Захист', name: 'Захист: Перехоплення', desc: '', timing: 'game', target: 'none', used: false }
    ps[0].emit('USE_ABILITY', { roomCode: code })
    await wait(100)
    let res = null
    ps[0].on('ROUND_RESULT', r => { res = r })
    await readyUp(ps, code)
    await castVotes(code, [[ps[1], ps[0]], [ps[2], ps[0]], [ps[3], ps[0]], [ps[0], ps[1]]])
    assert.ok([ps[2].playerId, ps[3].playerId].includes(res.eliminatedId))
})
