// Етап 5: баланс здібностей, загроза в бункері, розширення кімнати, приховані id гравців
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, once, wait, createRoom, makeGame, readyUp, castVotes } = require('./helpers')
const { THREATS, THREAT_SIGNS, DISASTER_DESCRIPTIONS } = require('../content')

let url, rooms, ioServer
before(async () => { ({ url, rooms, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

const ability = (id, name, extra = {}) => ({ id, category: 'Тест', name, desc: '', timing: 'game', target: 'player', used: false, ...extra })

test('«Підглядання: Дві» показує рівно дві закриті карти', async () => {
    const { ps, code } = await makeGame(url, 100)
    rooms.get(code).abilities = { [ps[0].playerId]: ability('spy_all', 'Підглядання: Дві') }
    const peek = once(ps[0], 'PEEK_RESULT')
    ps[0].emit('USE_ABILITY', { roomCode: code, targetId: ps[1].playerId })
    const values = (await peek)?.values || {}
    assert.equal(Object.keys(values).length, 2)
    assert.ok(!('Професія' in values), 'професія вже відкрита — її не підглядаємо')
})

test('Підглянуте лишається після оновлення сторінки — і лише в того, хто підглядав', async () => {
    const { ps, code } = await makeGame(url, 105)
    const room = rooms.get(code)
    const target = ps[1].playerId
    room.abilities = { [ps[0].playerId]: ability('spy_health', 'Підглядання: Здоровʼя', { peekCat: 'Здоровя' }) }
    const peek = once(ps[0], 'PEEK_RESULT')
    ps[0].emit('USE_ABILITY', { roomCode: code, targetId: target })
    const seen = { Здоровя: room.cards[target]['Здоровя'] }
    const result = await peek
    assert.equal(result.targetId, target)
    assert.deepEqual(result.values, seen)

    const stateOf = async (p) => {
        const state = once(p, 'GAME_STARTED')
        p.emit('GET_GAME_STATE', { roomCode: code })
        return state
    }
    assert.deepEqual((await stateOf(ps[0])).peeked, { [target]: seen })
    for (const other of [ps[1], ps[2]]) {
        const state = await stateOf(other)
        assert.deepEqual(state.peeked, {})
        assert.equal(state.revealedCards[target]['Здоровя'], undefined, 'для інших картка закрита')
    }
})

test('«Обмін: Всі закриті» не чіпає відкриті карти; лічильник здібностей оновлюється', async () => {
    const { ps, code } = await makeGame(url, 110)
    const room = rooms.get(code)
    room.abilities = {
        [ps[0].playerId]: ability('swap_all', 'Обмін: Всі закриті'),
        [ps[2].playerId]: ability('spy_age', 'Підглядання: Вік', { peekCat: 'Вік' }),
    }
    ps[0].emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(100)
    const before0 = { ...room.cards[ps[0].playerId] }
    const before1 = { ...room.cards[ps[1].playerId] }

    const stats = once(ps[3], 'ABILITY_STATS')
    ps[0].emit('USE_ABILITY', { roomCode: code, targetId: ps[1].playerId })
    assert.deepEqual(await stats, { total: 2, used: 1 })

    const after0 = room.cards[ps[0].playerId]
    assert.equal(after0['Вік'], before0['Вік'], 'відкритий вік лишився')
    assert.equal(after0['Професія'], before0['Професія'], 'відкрита професія лишилась')
    for (const cat of ['Здоровя', 'Хобі', 'Багаж', 'Факт']) assert.equal(after0[cat], before1[cat])
})

test('«Вето: Скасування» бачать усі', async () => {
    const { ps, code } = await makeGame(url, 120)
    rooms.get(code).abilities = { [ps[0].playerId]: ability('veto_cancel', 'Вето: Скасування', { target: 'none' }) }
    const seen = once(ps[2], 'ABILITY_USED')
    ps[0].emit('USE_ABILITY', { roomCode: code })
    assert.equal((await seen)?.abilityName, 'Вето: Скасування')
})

test('4 гравці: підказка — після карток 1-го раунду, звістка — після карток 2-го, загроза — лише у фіналі разом із вироком', async () => {
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${130 + i}`, `threat-tab-${i}`))
    const code = await createRoom(ps[0], 'Х')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `З${i}` }); await wait(30) }
    const started = once(ps[1], 'START_GAME')
    ps[0].emit('START_GAME', { roomCode: code })
    assert.equal((await started).threat, undefined, 'на старті загрозу не шлемо')

    const state = once(ps[1], 'GAME_STARTED')
    ps[1].emit('GET_GAME_STATE', { roomCode: code })
    const s = await state
    assert.equal(s.threat, null)
    assert.equal(s.threatSign, null, 'на старті підказки немає')
    const order = []
    ps[1].onAny((event, data) => { if (['THREAT_SIGN', 'OUTSIDE_NEWS', 'THREAT_REVEALED', 'VOTE_STARTED'].includes(event)) order.push([event, data]) })
    // Набір карток випадковий — опис катастрофи може бути з тематичного набору
    const { PACK_DISASTER_DESCRIPTIONS, PACKS } = require('../packs')
    assert.equal(s.disasterDesc, DISASTER_DESCRIPTIONS[s.disaster] || PACK_DISASTER_DESCRIPTIONS[s.disaster])

    // 4 гравці → виживуть 2, вибути мають 2: загроза — лише у фіналі
    await readyUp(ps, code)
    await castVotes(code, [[ps[0], ps[3]], [ps[1], ps[3]], [ps[2], ps[3]], [ps[3], ps[0]]])
    await wait(100)

    const alive = ps.slice(0, 3)
    const final = once(ps[0], 'ROUND_RESULT')
    await readyUp(alive, code, 'Хобі')
    await castVotes(code, [[ps[0], ps[2]], [ps[1], ps[2]], [ps[2], ps[0]]])
    const r = await final
    assert.equal(r.gameOver, true)
    assert.deepEqual(order.map(([e]) => e), ['THREAT_SIGN', 'VOTE_STARTED', 'OUTSIDE_NEWS', 'VOTE_STARTED'])
    assert.doesNotMatch(`${r.outside.truth} ${r.outside.newsTruth}`, /[Зз]вістки|одна/, 'звістка була одна')
    const full = [...THREATS, ...Object.values(PACKS).flatMap(p => p.threats)].find(t => t.text === r.threat)
    assert.ok(full, 'загроза — у фіналі')
    const sign = THREAT_SIGNS.find(x => x.text === order[0][1].text)
    assert.ok(sign.threats.includes(full.text), 'підказка підходить до загрози')
    assert.ok(['high', 'medium', 'low'].includes(r.threatVerdict.chance))
    for (const m of r.threatVerdict.matches) assert.ok(full.helps.includes(m.what.split(' · ')[0]), m.what)
})

test('розклад: за раз щось одне, підказка завжди раніше за загрозу', () => {
    const { storySchedule } = require('../deal')
    for (let n = 4; n <= 30; n++) {
        const out = n - Math.ceil(n / 3)
        const p = storySchedule(out)
        if (out <= 2) assert.equal(p.threat, null, '4 гравці: загроза — лише у фіналі')
        else {
            assert.equal(p.threat, out - 1, 'загроза — перед останнім раундом')
            assert.ok(p.sign < p.threat)
        }
        assert.equal(new Set(p.news).size, p.news.length, 'звістки — у різних раундах')
        assert.ok(p.news.every(x => x >= 0 && x < out))
        if (p.signAfterCards) assert.ok(!p.news.includes(p.sign))
    }
})

test('8 гравців: підказка посередині, загроза — перед останнім раундом, навіть якщо хтось просто вийшов', async () => {
    const ps = []
    for (let i = 0; i < 8; i++) ps.push(await connect(url, `t${150 + i}`, `late-tab-${i}`))
    const code = await createRoom(ps[0], 'Х')
    for (let i = 1; i < 8; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `П${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code }); await wait(200)
    const room = rooms.get(code)
    // Виживуть 3, вибути мають 5
    const state = []
    for (const i of [7, 6, 5]) {
        ps[i].emit('SURRENDER', { roomCode: code }); await wait(80)
        state.push([room.signShown, room.threatRevealed])
    }
    assert.deepEqual(state, [[false, false], [true, false], [true, false]])
    const revealed = once(ps[0], 'THREAT_REVEALED')
    ps[4].emit('LEAVE_ROOM', { roomCode: code })
    assert.equal((await revealed)?.text, room.threat.text)
    assert.equal(room.phase, 'game')
    assert.equal(room.outsideNewsShown, 0, 'звістка чекає, поки всі відкриють картки')
    for (const s of ps.slice(0, 4)) s.emit('REVEAL_CARD', { roomCode: code, category: 'Вік' })
    await wait(120)
    assert.equal(room.outsideNewsShown, 1, 'не дві одразу')
})

test('Id гравця не розкриває акаунт і не змінюється для тієї ж вкладки', async () => {
    const a = await connect(url, 't140', 'same-tab-140')
    const b = await connect(url, 't140', 'same-tab-140')
    const c = await connect(url, 't140', 'other-tab-140')
    assert.equal(a.playerId, b.playerId)
    assert.notEqual(a.playerId, c.playerId)
    assert.ok(!a.playerId.includes('p140') && !a.playerId.includes(':'))
})

test('Заповнена кімната: хост бачить, хто не зміг зайти, і може розширити кімнату преміумом', async () => {
    const host = await connect(url, 'tVip', 'full-host-tab')
    const code = await createRoom(host, 'Хост')
    const room = rooms.get(code)
    room.isVip = false // наче кімнату створили до покупки
    for (let i = 1; i < 8; i++) {
        const p = await connect(url, `t${150 + i}`, `full-tab-${i}`)
        p.emit('JOIN_ROOM', { roomCode: code, playerName: `Ф${i}` })
        await wait(30)
    }
    const extra = await connect(url, 't159', 'full-tab-9')
    const attempt = once(host, 'ROOM_FULL_ATTEMPT')
    const err = once(extra, 'JOIN_ERROR')
    extra.emit('JOIN_ROOM', { roomCode: code, playerName: 'Зайвий' })
    assert.match((await err)?.message || '', /преміум/)
    assert.equal((await attempt)?.name, 'Зайвий')

    host.emit('GOING_TO_PAY', { roomCode: code })
    await wait(50)
    assert.ok(room.payingUntil > Date.now(), 'хоста чекатимуть довше, поки він платить')

    const info = once(host, 'ROOM_INFO')
    host.emit('REFRESH_VIP', { roomCode: code })
    const i = await info
    assert.equal(i?.isVip, true)
    assert.equal(i.maxPlayers, 30)
})

test('«Грати знову» в тій самій кімнаті: катастрофа щоразу інша', async () => {
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${170 + i}`, `again-tab-${i}`))
    const code = await createRoom(ps[0], 'Х')
    for (let i = 1; i < 4; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `З${i}` }); await wait(30) }
    const seen = []
    for (let game = 0; game < 6; game++) {
        const started = once(ps[1], 'START_GAME')
        ps[0].emit('START_GAME', { roomCode: code })
        seen.push((await started).disaster)
        const restarted = once(ps[1], 'GAME_RESTARTED')
        ps[0].emit('RESTART_GAME', { roomCode: code })
        await restarted
    }
    assert.equal(new Set(seen).size, seen.length, `катастрофи повторились: ${seen.join(' / ')}`)
})
