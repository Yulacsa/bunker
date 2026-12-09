// Скріни для інструкції в Telegram-боті: справжня партія, один гравець у Chrome, ще п'ятеро — сокети.
// Запуск: node server/guide/make-shots.cjs [uk|en]
const path = require('path')
const { startStage } = require('./stage.cjs')
const NAMES = { uk: ['Оля', 'Максим', 'Іра', 'Тарас', 'Соня', 'Денис'], en: ['Julia', 'Max', 'Emma', 'Leo', 'Sophie', 'Daniel'] }
const W = 400

async function shoot(lang) {
    const { url, rooms, cmd, run, q, until, click, type, open, capture, signIn, hidePrice, close, connect, wait } = await startStage()
    const names = NAMES[lang]

    // marks: [вираз елемента, номер]. Обводимо потрібне місце рамкою з номером — його ж пояснює підпис у боті
    let n = 0
    async function shot(marks = [], scrollTo = null) {
        await run(`(() => { const e = ${scrollTo ?? 'null'}; if (e) scrollTo(0, e.getBoundingClientRect().top + scrollY - 90); else if (${scrollTo === null}) scrollTo(0, 0) })()`)
        await wait(400)
        await run(`(() => { document.querySelectorAll('.guide-mark').forEach(e => e.remove()); for (const [el, num] of [${marks.map(([e, k]) => `[${e}, ${k}]`).join(',')}]) {
            if (!el) throw new Error('немає елемента ' + num)
            const r = el.getBoundingClientRect(), p = 5, box = document.createElement('div')
            box.className = 'guide-mark'
            box.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;border:3px solid #ff5a3c;border-radius:10px;left:' + Math.max(3, r.left - p) + 'px;top:' + (r.top - p) + 'px;width:' + Math.min(${W} - 12, r.width + p * 2) + 'px;height:' + (r.height + p * 2) + 'px'
            box.innerHTML = '<b style="position:absolute;right:-4px;top:-17px;width:30px;height:30px;border-radius:50%;background:#ff5a3c;color:#fff;font:700 18px/30px Arial;text-align:center">' + num + '</b>'
            document.body.append(box)
        } })()`)
        await capture(path.join(__dirname, `${lang}-${++n}.jpg`))
        await run(`document.querySelectorAll('.guide-mark').forEach(e => e.remove())`)
    }

    try {
        await open('/')
        await until(q('.lang-switch'))
        await click(`document.querySelectorAll('.lang-switch button')[${lang === 'uk' ? 0 : 1}]`)
        await wait(800)
        // 1. Вхід
        await shot([[`{ getBoundingClientRect() { const b = document.querySelectorAll('.lang-switch button'), a = b[0].getBoundingClientRect(), z = b[1].getBoundingClientRect(); return { left: a.left, top: a.top, width: z.right - a.left, height: a.height } } }`, 1], [q('.card > .btn.full'), 2], [q('.auth-tabs'), 3]])
        // 2. Вхід за кодом, без реєстрації
        await click(q('.card > .btn.full'))
        await type(q('#join-name'), names[1])
        await type(q('#join-code'), 'K7MPX')
        await shot([[q('#join-name'), 1], [q('#join-code'), 2], [q('.card .btn.full'), 3]])
        // 3. Головна (з акаунтом)
        await signIn()
        await open('/home')
        await until(q('.create_room'))
        await type(q('.playName'), names[0])
        await wait(500)
        await hidePrice()
        await shot([[q('.playName'), 1], [q('.join'), 2], [q('.create_room'), 3]])
        await click(q('.create_room'))
        // 4. Лобі
        await until(`/^[A-Z0-9]{5}$/.test(${q('.lobby-code-value')}?.textContent)`)
        const code = await run(`${q('.lobby-code-value')}.textContent`)
        const bots = []
        for (let i = 1; i < 6; i++) {
            const b = await connect(url, `t${700 + i}`, `guide-tab-${i}`)
            b.emit('JOIN_ROOM', { roomCode: code, playerName: names[i], gender: i % 2 ? 'm' : 'f' })
            bots.push(b)
            await wait(80)
        }
        await until(`document.querySelectorAll('.player-slot.filled').length === 6`)
        await shot([[q('.lobby-code .btn'), 1], [q('.players-grid'), 2]])
        // 5. Налаштування й старт
        await shot([[q('.lobby-settings'), 1], [q('.lobby-start .btn'), 2]], q('.lobby-settings'))
        // «Без болючих тем» — щоб у картинках не було важких карток
        await run(`[...document.querySelectorAll('.lobby-settings button, .lobby-settings input')].at(-1).click()`)
        await click(q('.lobby-start .btn'))
        // 6. Катастрофа й бункер
        await until(q('.my-card-item:not([disabled])'))
        const room = rooms.get(code)
        await wait(1200)
        await shot([])
        // 7. Мої картки
        await shot([[`document.querySelectorAll('.my-card-item:not([disabled])')[0]`, 1], [q('.mobile-bar .ready-main'), 2]], q('#my-actions'))
        const reveal = async (i) => {
            await click(`document.querySelectorAll('.my-card-item:not([disabled])')[${i}]`)
            await click(q('#my-actions .btn.green'))
        }
        await reveal(0)
        const cats = ['Хобі', 'Багаж', 'Вік', 'Знання', 'Здоровя', 'Факт', 'Фобія']
        let at = 0
        const alive = () => bots.filter(b => room.players[b.playerId]?.alive)
        const botsReveal = async () => { for (const b of alive()) b.emit('REVEAL_CARD', { roomCode: code, category: cats[at] }); at++; await wait(900) }
        await botsReveal()
        // 8. Стіл: чужі картки й позначки
        await shot([[`document.querySelectorAll('.player-card:not(.me)')[0]`, 1], [`document.querySelectorAll('.player-card:not(.me)')[1].querySelector('button[aria-pressed]').parentElement`, 2]], `document.querySelectorAll('.player-card:not(.me)')[0]`)
        // 9. Голосування
        const everyoneReady = async () => { for (const b of alive()) b.emit('TOGGLE_READY', { roomCode: code }); await wait(700) }
        await everyoneReady()
        await until(q('.player-card.vote-target'))
        await click(`document.querySelectorAll('.player-card.vote-target')[1]`)
        await shot([[q('.player-card.vote-selected'), 1], [q('.mobile-bar .btn.red'), 2]], q('.player-card.vote-selected'))
        const voteRound = async () => {
            const victim = alive().at(-1)
            for (const b of alive()) b.emit('VOTE', { roomCode: code, targetId: (b === victim ? alive()[0] : victim).playerId })
            await run(`[...document.querySelectorAll('.player-card.vote-target')].at(-1)?.click()`)
            await wait(250)
            await run(`${q('.mobile-bar .btn.red')}?.click()`)
            await wait(1200)
        }
        await voteRound()
        // Дограємо до фіналу
        for (let i = 0; i < 8 && !(await run(`!!${q('.winner-title')}`)); i++) {
            await run(`document.querySelector('.overlay.show .btn')?.click()`)
            await wait(400)
            await botsReveal()
            await run(`document.querySelectorAll('.my-card-item:not([disabled])')[0]?.click()`)
            await wait(300)
            await run(`document.querySelector('#my-actions .btn.green')?.click()`)
            await wait(400)
            await everyoneReady()
            await voteRound()
        }
        await until(q('.winner-title'))
        await wait(1500)
        // 10. Фінал
        await run(`document.querySelectorAll('.notif button, [class*=notif] button').forEach(b => b.click())`)
        await shot([])
        console.log(lang, 'готово,', n, 'скрінів')
    } finally {
        await close()
    }
}

shoot(process.argv[2] === 'en' ? 'en' : 'uk').then(() => process.exit(0), err => { console.error(err); process.exit(1) })
