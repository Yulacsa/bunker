// Скріни для технічного опису (PDF): справжня партія на окремому сервері. Запуск: node docs/tech/shots.cjs
const fs = require('fs'), path = require('path')
const { startStage } = require('../../server/guide/stage.cjs')
const NAMES = ['Оля', 'Максим', 'Іра', 'Тарас', 'Соня', 'Денис']

async function main() {
    const { url, rooms, cmd, run, q, until, click, type, open, capture, signIn, hidePrice, close, connect, wait } = await startStage()
    const { ABILITY_POOL } = require('../../server/index.js')
    const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.includes(${JSON.stringify(text)}))`
    const shot = async (name, scrollTo = null, offset = 20) => {
        await run(`(() => { const e = ${scrollTo}; scrollTo(0, e ? e.getBoundingClientRect().top + scrollY - ${offset} : 0) })()`)
        await wait(500)
        await capture(path.join(__dirname, 'shots', `${name}.jpg`))
        console.log('✓', name)
    }
    try {
        await open('/')
        await click(`document.querySelectorAll('.lang-switch button')[0]`)
        await wait(600)
        await shot('auth')
        await click(byText('.auth-tab', 'Реєстрація'))
        await type(q('input[type=email]'), 'player@example.com')
        await type(q('.card input[autocomplete=new-password]'), 'example')
        await shot('register')
        await click(byText('.auth-tab', 'Вхід'))
        await click(byText('button', 'Забули пароль'))
        await shot('forgot')
        // Публічні кімнати інших гравців
        const others = []
        for (const [i, name] of ['Андрій', 'Марта'].entries()) {
            const s = await connect(url, `t${800 + i}`, `doc-public-${i}`)
            s.on('ROOM_CREATED', ({ roomCode }) => s.emit('SET_ROOM_PUBLIC', { roomCode, isPublic: true }))
            s.emit('CREATE_ROOM', { playerName: name })
            others.push(s)
        }
        await wait(400)
        const [code0] = rooms.keys()
        // Гість: імʼя + код → справді потрапляє в кімнату
        await click(q('.card > .btn.full'))
        await type(q('#join-name'), NAMES[1])
        await type(q('#join-code'), code0.toLowerCase())
        await shot('join')
        await click(q('.card .btn.full'))
        await until(`${q('.lobby-code-value')}?.textContent === '${code0}'`)
        if (Object.keys(rooms.get(code0).players).length !== 2) throw new Error('гість не зайшов')
        await open('/home')
        await until(q('#join-code')) // головна гостю недоступна — веде на вхід за кодом
        console.log('гість: вхід за кодом працює, головна закрита')
        await open(`/join/${code0}`)
        await until(q('#join-name'))
        await shot('invite')
        // Далі — акаунт
        await signIn()
        await open('/home')
        await type(q('.playName'), NAMES[0])
        await click(`document.querySelectorAll('[role=radio]')[1]`)
        await hidePrice()
        await shot('home')
        await shot('home2', q('.create_room'), 170)
        await click(byText('button', 'Як грати'))
        await shot('rules')
        await click(byText('.overlay.show button', 'Зрозуміло'))
        await open('/reset-password')
        await until(q('input[autocomplete=new-password]'))
        await shot('newpass')
        await open('/home')
        await type(q('.playName'), NAMES[0])
        await hidePrice()
        await click(q('.public-find'))
        await wait(1200)
        await shot('public', q('.create_room'), 120)
        others.forEach(s => s.close())
        await click(q('.create_room'))
        await until(`/^[A-Z0-9]{5}$/.test(${q('.lobby-code-value')}?.textContent)`)
        const code = await run(`${q('.lobby-code-value')}.textContent`)
        const room = rooms.get(code)
        const say = (b, text) => b.emit('CHAT_SEND', { roomCode: code, text })
        const bots = []
        for (let i = 1; i < 6; i++) {
            const b = await connect(url, `t${700 + i}`, `doc-tab-${i}`)
            b.emit('JOIN_ROOM', { roomCode: code, playerName: NAMES[i], gender: i % 2 ? 'm' : 'f' })
            bots.push(b)
            await wait(80)
        }
        await until(`document.querySelectorAll('.player-slot.filled').length === 6`)
        await shot('lobby')
        await click(q('.slot-kick'))
        await shot('kick-lobby')
        await click(byText('.overlay.show button', 'Скасувати'))
        // Публічна кімната: чат у лобі
        await click(byText('.lobby-settings button, .lobby-settings label', 'Публічна'))
        await wait(400)
        say(bots[0], 'Привіт! Хто тут уперше?')
        say(bots[1], 'Я. Правила вже прочитала, можна починати')
        await until(`document.querySelectorAll('.chat-msg').length === 2`)
        await shot('chat-lobby', q('.chat'), 330)
        await click(byText('.lobby-settings button, .lobby-settings label', 'Публічна'))
        // Преміум-кімната — щоб показати режим здібностей
        room.isVip = true
        await cmd('Page.reload')
        await until(byText('.lobby-settings *', 'Режим здібностей'))
        await wait(600)
        await run(`[...document.querySelectorAll('.lobby-settings button, .lobby-settings input')].at(-1).click()`)
        await run(`[...document.querySelectorAll('.lobby-settings button, .lobby-settings input')][0].click()`)
        await shot('settings', q('.lobby-settings'), 60)
        await click(q('.lobby-start .btn'))
        await until(q('.my-card-item:not([disabled])'))
        const meId = room.hostId
        const spy = ABILITY_POOL['Підглядання'].find(a => a.id === 'spy_all')
        room.abilities = { [meId]: { ...spy, used: false }, [bots[0].playerId]: { ...ABILITY_POOL['Захист'][0], used: false } }
        await cmd('Page.reload')
        await until(q('.my-card-item:not([disabled])'))
        await wait(1200)
        await shot('game')
        await shot('cards', q('#my-actions'), 70)
        await shot('ability', q('#my-actions'), -330)
        const revealMine = async () => {
            await run(`document.querySelectorAll('.my-card-item:not([disabled])')[0]?.click()`); await wait(350)
            await run(`document.querySelector('#my-actions .btn.green')?.click()`); await wait(400)
        }
        const cats = ['Хобі', 'Багаж', 'Вік', 'Знання', 'Здоровя', 'Факт', 'Фобія']
        let at = 0
        const alive = () => bots.filter(b => room.players[b.playerId]?.alive)
        const botsReveal = async () => { for (const b of alive()) b.emit('REVEAL_CARD', { roomCode: code, category: cats[at] }); at++; await wait(900) }
        const ready = async () => { for (const b of alive()) b.emit('TOGGLE_READY', { roomCode: code }); await wait(700); await until(q('.player-card.vote-target')) }
        const myVote = async (id) => {
            const name = room.players[id].name
            await run(`[...document.querySelectorAll('.player-card.vote-target')].find(e => e.querySelector('.pc-name').textContent.includes(${JSON.stringify(name)}))?.click()`); await wait(300)
        }
        const confirm = async () => { await run(`${q('.mobile-bar .btn.red')}?.click()`); await wait(1200) }
        const closeOverlay = async () => { await run(`document.querySelector('.overlay.show .btn')?.click()`); await wait(500) }
        const kick = async (shotName) => {
            const victim = alive().at(-1)
            await myVote(victim.playerId)
            if (shotName) await shot(shotName, q('.player-card.vote-selected'), 140)
            for (const b of alive()) b.emit('VOTE', { roomCode: code, targetId: (b === victim ? alive()[0] : victim).playerId })
            await confirm()
        }
        // Відкриття картки: вибір і підтвердження
        await click(`document.querySelectorAll('.my-card-item:not([disabled])')[0]`)
        await shot('confirm', q('#my-actions'), 250)
        await click(q('#my-actions .btn.green'))
        // Двоє ще не відкрили картку: «Готовий» чекає, а хост може прибрати того, хто зник
        for (const b of bots.slice(0, 3)) b.emit('REVEAL_CARD', { roomCode: code, category: cats[0] })
        await wait(700)
        await shot('waiting', `document.querySelectorAll('.player-card')[2]`, 130)
        await click(q('.more-menu > button'))
        await shot('menu')
        await click(byText('[role=menuitem]', 'Прибрати'))
        await shot('kick-game')
        await click(byText('.overlay.show button', 'Скасувати'))
        await click(q('.more-menu > button'))
        await click(byText('[role=menuitem]', 'Здатись'))
        await shot('surrender')
        await click(byText('.overlay.show button', 'Скасувати'))
        await click(q('.more-menu > button'))
        await click(byText('[role=menuitem]', 'Вийти'))
        await shot('leave')
        await click(byText('.overlay.show button', 'Залишитись'))
        // Здібність «Підглядання: Дві»
        await click(byText('#my-actions button', 'ЗДІБНІСТЬ'))
        await shot('ability2', byText('#my-actions button', 'Застосувати'), 520)
        await click(byText('#my-actions button', 'Застосувати'))
        await click(byText('#my-actions button', NAMES[2]))
        await click(byText('#my-actions button', 'Підтвердити'))
        await until(q('.overlay.show'))
        await shot('peek')
        await click(q('.overlay.show .btn'))
        await shot('peeked', `${q('.trait.peeked')}.closest('.player-card')`, 60)
        // Чат під час гри буває лише в публічній кімнаті — показуємо й повертаємо приватну
        room.isPublic = true
        say(bots[0], 'Я інженер, полагоджу генератор')
        say(bots[2], 'А хто вміє лікувати?')
        await wait(300)
        await cmd('Page.reload')
        await click(q('.chat-open'))
        await shot('chat')
        room.isPublic = false
        await cmd('Page.reload')
        await until(q('.my-card-item'))
        for (const b of bots.slice(3)) b.emit('REVEAL_CARD', { roomCode: code, category: cats[0] })
        at++
        await wait(900)
        await shot('table', `document.querySelectorAll('.player-card')[0]`, 90)
        await ready()
        await kick('vote')
        await shot('result')
        await closeOverlay()
        // Раунд 2 — нічия: троє проти двох останніх
        await revealMine(); await botsReveal(); await ready()
        const [a, b, c, d] = alive()
        a.emit('VOTE', { roomCode: code, targetId: c.playerId }); b.emit('VOTE', { roomCode: code, targetId: c.playerId })
        c.emit('VOTE', { roomCode: code, targetId: d.playerId }); d.emit('VOTE', { roomCode: code, targetId: a.playerId })
        await myVote(d.playerId); await confirm()
        await closeOverlay()
        if (!room.tieDecision) throw new Error('нічия не вийшла')
        a.emit('TIE_CHOICE', { roomCode: code, choice: 'revote' })
        await wait(400)
        await shot('tie', `[...document.querySelectorAll('button')].find(e => /жереб/i.test(e.textContent))`, 420)
        for (const x of [b, c, d]) x.emit('TIE_CHOICE', { roomCode: code, choice: 'revote' })
        await wait(600)
        let threatShown = false, outShown = false
        for (let i = 0; i < 8 && !(await run(`!!${q('.winner-title')}`)); i++) {
            await closeOverlay()
            if (room.threatRevealed && !threatShown) { threatShown = true; await wait(600); await shot('threat') }
            if (threatShown && !outShown) {
                outShown = true
                await run(`document.querySelector('.out-players details').open = true`)
                await shot('out', q('.out-players'), 260)
            }
            await revealMine(); await botsReveal(); await ready()
            // Голосування лише між кандидатами нічиєї
            if (room.tiedCandidates.length) {
                for (const x of alive()) x.emit('VOTE', { roomCode: code, targetId: (x === d ? c : d).playerId })
                await myVote(d.playerId); await confirm()
            } else await kick()
        }
        await until(q('.winner-title'))
        await wait(1500)
        await shot('final')
        await run(`(() => { const o = document.querySelector('.overlay.show'); const e = [...o.querySelectorAll('div')].filter(x => x.textContent.startsWith('📻')).at(-1); o.scrollTop += e.getBoundingClientRect().top - 110 })()`)
        await shot('final2')
        fs.writeFileSync(path.join(__dirname, 'shots', 'room.json'), JSON.stringify({ disaster: room.disaster, pack: room.pack, threat: room.threat, outside: room.outside, final: room.finalResult, cards: Object.fromEntries(Object.values(room.players).map(p => [p.name, room.cards[p.id]])) }, null, 2))
        // Творець кімнати виходить — решта бачить пояснення на головній
        const creator = await connect(url, 't820', 'doc-creator')
        const made = new Promise(done => creator.once('ROOM_CREATED', done))
        creator.emit('CREATE_ROOM', { playerName: 'Марко' })
        const { roomCode: second } = await made
        await open('/join/' + second)
        await type(q('#join-name'), NAMES[0])
        await click(q('.card .btn.full'))
        await until(`document.querySelectorAll('.player-slot.filled').length === 2`)
        creator.emit('LEAVE_ROOM', { roomCode: second })
        await until(q('.room-notice'))
        await hidePrice()
        await shot('closed')
        // Англійський інтерфейс
        await open('/home')
        await until(q('.lang-switch'))
        await click(`document.querySelectorAll('.lang-switch button')[1]`)
        await wait(500)
        await hidePrice()
        await shot('home-en')
    } finally {
        await close()
    }
}
main().then(() => process.exit(0), err => { console.error(err); process.exit(1) })
