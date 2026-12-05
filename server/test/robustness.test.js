// Дрібниці безпеки й зручності: обробник помилок HTTP, /health, повтор результату раунду після оновлення сторінки
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { startServer, stopServer, connect, once, wait, makeGame, readyUp, castVotes } = require('./helpers')

let url, ioServer
before(async () => { ({ url, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

test('кривий JSON → коротка помилка без технічних деталей', async () => {
    const res = await fetch(`${url}/api/create-checkout-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t1' }, body: '{зламано',
    })
    assert.equal(res.status, 400)
    const text = await res.text()
    assert.deepEqual(JSON.parse(text), { error: 'Некоректний запит' })
    assert.doesNotMatch(text, /at .*\.js|SyntaxError/)
})

test('/health не показує, скільки кімнат', async () => {
    assert.deepEqual(await (await fetch(`${url}/health`)).json(), { ok: true })
})

test('оновили сторінку, поки висить результат раунду, — він приходить знову', async () => {
    const { ps, code } = await makeGame(url, 900)
    await readyUp(ps, code)
    await castVotes(code, ps.map(s => [s, s === ps[0] ? ps[1] : ps[0]]))
    await wait(200)
    // «Оновлення сторінки» другого гравця: новий сокет тієї ж вкладки просить стан гри
    const again = await connect(url, 't901', 'game-tab-900-1')
    const state = once(again, 'GAME_STARTED')
    again.emit('GET_GAME_STATE', { roomCode: code })
    const s = await state
    assert.ok(s.lastRoundResult, 'результат раунду є в стані гри')
    assert.equal(s.lastRoundResult.eliminatedId, ps[0].playerId)
})
