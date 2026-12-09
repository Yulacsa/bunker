// Перевірка вигляду на різних екранах: одна партія, кожен екран — у 6 розмірах. Запуск: node server/guide/sizes.cjs <тека>
// Також пише, де щось вилазить за ширину екрана
const fs = require('fs'), path = require('path')
const { startStage } = require('./stage.cjs')
const OUT = process.argv[2] || path.join(require('os').tmpdir(), 'bunker-sizes')
const SIZES = { phone: [360, 740], land: [740, 360], tablet: [768, 1024], tabletL: [1024, 768], laptop: [1366, 680], desktop: [1920, 960] }
const NAMES = ['Оля', 'Максим', 'Іра', 'Тарас', 'Соня', 'Олександра', 'Богдан', 'Ліна']

async function main() {
    fs.mkdirSync(OUT, { recursive: true })
    const { url, rooms, cmd, run, q, until, click, type, open, capture, signIn, close, connect, wait } = await startStage()
    const size = (w, h) => cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 || h < 500 })
    const shots = async (name, scrollTo = 'null', box = 'document.documentElement') => {
        for (const [key, [w, h]] of Object.entries(SIZES)) {
            await size(w, h); await wait(250)
            await run(`(() => { const e = ${scrollTo}; scrollTo(0, e ? e.getBoundingClientRect().top + scrollY - 12 : 0) })()`)
            await wait(150)
            const wide = await run(`(() => { const r = ${box}; return [...r.querySelectorAll('*')].filter(e => !e.closest('details:not([open])')).filter(e => { const b = e.getBoundingClientRect(); return b.width > 2 && b.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 20 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline' }).slice(0, 4).map(e => e.tagName + '.' + e.className + ' «' + e.textContent.slice(0, 40) + '»') })()`)
            if (wide.length) console.log('✗ не влазить', name, key, wide)
            await capture(path.join(OUT, `${name}-${key}.jpg`))
        }
        await size(1366, 680); await wait(200)
        console.log('✓', name)
    }
    try {
        await open('/')
        await click(`document.querySelectorAll('.lang-switch button')[0]`)
        await shots('auth')
        await open('/join'); await until(q('#join-code')); await shots('join')
        await signIn()
        await open('/home')
        await type(q('.playName'), NAMES[0])
        await shots('home')
        await click(q('.create_room'))
        await until(`/^[A-Z0-9]{5}$/.test(${q('.lobby-code-value')}?.textContent)`)
        const code = await run(`${q('.lobby-code-value')}.textContent`)
        const room = rooms.get(code), bots = []
        for (let i = 1; i < NAMES.length; i++) {
            const b = await connect(url, `t${700 + i}`, `size-tab-${i}`)
            b.emit('JOIN_ROOM', { roomCode: code, playerName: NAMES[i], gender: i % 2 ? 'm' : 'f' })
            bots.push(b); await wait(80)
        }
        room.isVip = true
        await cmd('Page.reload')
        await until(`document.querySelectorAll('.player-slot.filled').length === ${NAMES.length}`)
        await wait(500)
        // Публічна кімната — щоб перевірити й чат
        await click(`[...document.querySelectorAll('.lobby-settings button')].find(b => b.textContent.includes('🌍'))`)
        bots[0].emit('CHAT_SEND', { roomCode: code, text: 'Привіт! Хто перший розповідає про себе?' })
        bots[4].emit('CHAT_SEND', { roomCode: code, text: 'Я інженер, полагоджу генератор. А хто вміє лікувати, бо без лікаря ми довго не протягнемо?' })
        await until(`document.querySelectorAll('.chat-msg').length === 2`)
        await shots('lobby')
        await run(`document.querySelectorAll('.lobby-settings button')[0].click()`)
        await click(q('.lobby-start .btn'))
        await until(q('.my-card-item:not([disabled])'))
        await wait(800)
        await shots('game')
        await shots('cards', q('#my-actions'))
        await run(`document.querySelector('.chat-open')?.click()`)
        await shots('chat')
        await run(`document.querySelector('.chat-close')?.click()`)
        const cats = ['Хобі', 'Багаж', 'Вік', 'Знання', 'Здоровя', 'Факт', 'Фобія']
        const alive = () => bots.filter(b => room.players[b.playerId]?.alive)
        for (let r = 0; r < 12 && !(await run(`!!${q('.winner-title')}`)); r++) {
            // «Перевибори» виключеного: чекаємо його рішення (до 30 с)
            while (room.pendingEliminatedId || room.pendingRedirectData) await wait(300)
            await run(`document.querySelector('.overlay.show .btn')?.click()`); await wait(400)
            await run(`document.querySelectorAll('.my-card-item:not([disabled])')[0]?.click()`); await wait(300)
            await run(`document.querySelector('#my-actions .btn.green')?.click()`); await wait(300)
            for (const b of alive()) b.emit('REVEAL_CARD', { roomCode: code, category: cats[r % 7] })
            await wait(700)
            if (r === 2) {
                const heights = await run(`[...document.querySelectorAll('.player-card')].map(e => Math.round(e.getBoundingClientRect().height))`)
                console.log('висота карток за столом:', heights.join(', '))
                await shots('table', `document.querySelectorAll('.player-card')[2]`)
            }
            for (const b of alive()) b.emit('TOGGLE_READY', { roomCode: code })
            await until(q('.player-card.vote-target'))
            const victim = alive().at(-1), name = room.players[victim.playerId].name
            await run(`[...document.querySelectorAll('.player-card.vote-target')].find(e => e.querySelector('.pc-name').textContent.includes(${JSON.stringify(name)}))?.click()`); await wait(300)
            if (r === 3) {
                await run(`document.querySelector('.out-players details').open = true`)
                await shots('out', q('.out-players'))
                await shots('vote')
            }
            for (const b of alive()) b.emit('VOTE', { roomCode: code, targetId: (b === victim ? alive()[0] : victim).playerId })
            await run(`[...document.querySelectorAll('.vote-confirm .btn, .mobile-bar .btn.red, #my-actions .btn.red')].find(e => e.offsetParent)?.click()`); await wait(1200)
            if (r === 0) await shots('result', 'null', q('.overlay.show'))
        }
        await until(q('.winner-title'))
        await wait(800)
        await shots('final', 'null', q('.overlay.show'))
        console.log(JSON.stringify(room.finalResult?.threatVerdict))
        // Творець виходить — решта опиняється на головній із поясненням
        const creator = await connect(url, 't720', 'size-tab-c')
        const made = new Promise(done => creator.once('ROOM_CREATED', done))
        creator.emit('CREATE_ROOM', { playerName: 'Марко' })
        const { roomCode: second } = await made
        await open('/join/' + second)
        await type(q('#join-name'), '2')
        await click(q('.card .btn'))
        await until(`document.querySelectorAll('.player-slot.filled').length === 2`)
        creator.emit('LEAVE_ROOM', { roomCode: second })
        await until(q('.room-notice'))
        await shots('closed')
    } finally { await close() }
}
main().then(() => process.exit(0), err => { console.error(err); process.exit(1) })
