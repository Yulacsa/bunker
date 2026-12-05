// Англійська версія: у кожного тексту є переклад, а гравці англомовної кімнати
// за цілу гру не отримують жодного українського слова (крім імен, які вони ввели самі)
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const C = require('../cards')
const T = require('../content')
const { genderize } = require('../gender')
const { tr, trDeep, CATEGORY_IDS, EN, missing } = require('../i18n')
const { startServer, stopServer, connect, wait, readyUp, castVotes } = require('./helpers')

const CYRILLIC = /[А-Яа-яЄєІіЇїҐґ]/

let url, ioServer
before(async () => { ({ url, io: ioServer } = await startServer()) })
after(() => stopServer(ioServer))

// Усі тексти, що можуть потрапити до гравця
function allTexts() {
    const out = new Set()
    const walk = (v) => {
        if (typeof v === 'string') out.add(v)
        else if (Array.isArray(v)) v.forEach(walk)
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); walk(x) }
    }
    walk([C.DECKS, C.ADULT_DECKS, C.LEGENDARY, C.PROFESSION_LEVELS.map(l => l.text), C.BUNKER_TRAITS, C.EPILOGUE,
        C.OUTSIDE_SCENARIOS.map(s => s.text), C.OUTSIDE_NEWS, T.DISASTER_DESCRIPTIONS, T.THREATS.map(t => t.text), Object.values(C.HINTS)])
    const { DISASTERS, BUNKER_AREAS, BUNKER_STAY, BUNKER_SUPPLIES, BUNKER_ROOMS, ABILITY_POOL } = require('../index.js')
    walk([DISASTERS, BUNKER_AREAS, BUNKER_STAY, BUNKER_SUPPLIES, BUNKER_ROOMS])
    for (const list of Object.values(ABILITY_POOL)) for (const a of list) { out.add(a.name); out.add(a.desc); out.add(a.category) }
    // Тематичні набори
    for (const p of Object.values(require('../packs').PACKS)) walk([p.disasters, p.cards, p.traits, p.threats.map(x => x.text)])
    for (const t of [...out]) if (!CYRILLIC.test(t) || CATEGORY_IDS.has(t)) out.delete(t)
    return [...out]
}

test('у кожної картки, події, здібності й пояснення є англійський переклад — для всіх форм роду', () => {
    const untranslated = []
    for (const text of allTexts()) {
        for (const g of ['n', 'm', 'f']) {
            const form = genderize(text, g)
            if (CYRILLIC.test(tr(form))) untranslated.push(form)
        }
    }
    assert.deepEqual([...new Set(untranslated)], [], 'бракує перекладу')
})

test('переклади не порожні й не дублюють український текст; назви категорій — не перекладаються', () => {
    for (const [uk, en] of EN) {
        assert.ok(en && en.trim(), `порожній переклад: ${uk}`)
        assert.ok(!CYRILLIC.test(en), `у перекладі лишилась кирилиця: ${uk} → ${en}`)
    }
    for (const cat of CATEGORY_IDS) assert.equal(tr(cat), cat)
})

test('складені тексти: стаж, вік, конфлікти, «хто допоможе» — імена гравців лишаються', () => {
    assert.equal(tr('Хірург · стаж 5 років'), 'Surgeon · 5 years of experience')
    assert.equal(tr('Пережила катастрофу'), 'Survived a disaster')
    assert.equal(tr('34 роки'), '34 years')
    assert.equal(tr('1 рік'), '1 year')
    assert.equal(tr('Кіт ↔ Страх котів (айлурофобія)'), 'Cat ↔ Fear of cats (ailurophobia)')
    const verdict = trDeep({ covered: [{ who: 'Оля', what: 'Діабет (щодня інсулін)', by: 'Запас інсуліну (Бункер)' }], troubles: [{ who: 'Оля і Лікар', what: 'Кіт' }], name: 'Лікар' }, 'en')
    assert.equal(verdict.name, 'Лікар', 'імена не перекладаються')
    assert.equal(verdict.covered[0].who, 'Оля')
    assert.equal(verdict.covered[0].what, 'Diabetes (insulin every day)')
    assert.equal(verdict.covered[0].by, 'Insulin supply (Bunker)')
    assert.equal(verdict.troubles[0].who, 'Оля and Лікар')
    assert.equal(trDeep({ hints: { 'Сліпа': 'Не бачить зовсім, добре орієнтується на слух і дотик' } }, 'en').hints.Blind,
        "Can't see at all, gets around well by sound and touch")
    assert.deepEqual(trDeep({ text: 'Пожежа' }, 'uk'), { text: 'Пожежа' }, 'українська кімната — без змін')
})

test('ціла гра в англомовній кімнаті: жодного українського слова гравцям', async () => {
    const got = []
    const ps = []
    // Хост — з преміумом (є здібності), гравці з різними мовами інтерфейсу
    ps.push(await connect(url, 'tVip', 'i18n-host-tab', { lang: 'en' }))
    for (let i = 1; i < 6; i++) ps.push(await connect(url, `t${700 + i}`, `i18n-tab-${i}`, { lang: i % 2 ? 'en' : 'uk' }))
    for (const s of ps) s.onAny((event, data) => got.push({ event, data }))

    const created = new Promise(r => ps[0].once('ROOM_CREATED', r))
    ps[0].emit('CREATE_ROOM', { playerName: 'Host', lang: 'en' })
    const code = (await created).roomCode
    for (let i = 1; i < 6; i++) { ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `Player${i}` }); await wait(30) }
    ps[0].emit('START_GAME', { roomCode: code, abilitiesEnabled: true, adultContent: true })
    await wait(200)
    for (const s of ps) s.emit('GET_GAME_STATE', { roomCode: code })
    await wait(150)

    // Здібності можуть зупинити гру на рішення гравця (вето, перенаправлення, нічия) — відповідаємо одразу
    let players = null
    for (const s of ps) {
        s.on('REVOTE_AVAILABLE', () => s.emit('DECLINE_REVOTE', { roomCode: code }))
        s.on('REDIRECT_CHOICE', ({ voters }) => s.emit('REDIRECT_CONFIRM', { roomCode: code, targetId: voters[0]?.id }))
        s.on('TIE_DECISION', () => s.emit('TIE_CHOICE', { roomCode: code, choice: 'lottery' }))
        s.on('ROUND_RESULT', (r) => { players = r.players })
    }

    // Грамо, поки гра не закінчиться: щораунду всі голосують проти першого живого (він — проти другого)
    const cats = ['Вік', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія', 'Здоровя']
    const gameOver = () => got.some(g => g.event === 'ROUND_RESULT' && g.data?.gameOver)
    for (let round = 0; round < 12 && !gameOver(); round++) {
        const alive = ps.filter(s => !players || players[s.playerId]?.alive)
        await readyUp(alive, code, cats[round % cats.length])
        const target = alive[round % alive.length]
        const other = alive.find(s => s !== target)
        await castVotes(code, alive.map(s => [s, s === target ? other : target]))
        await wait(400)
    }
    ps[0].emit('GET_GAME_STATE', { roomCode: code })
    await wait(150)

    assert.ok(got.some(g => g.event === 'ROUND_RESULT' && g.data?.gameOver), 'гра дійшла до фіналу')
    const leaks = []
    const scan = (v, key, event) => {
        if (typeof v === 'string') { if (CYRILLIC.test(v) && !CATEGORY_IDS.has(v)) leaks.push(`${event}.${key}: ${v}`) }
        else if (Array.isArray(v)) v.forEach(x => scan(x, key, event))
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
            if (CYRILLIC.test(k) && !CATEGORY_IDS.has(k)) leaks.push(`${event} key: ${k}`)
            scan(x, k, event)
        }
    }
    for (const { event, data } of got) scan(data, '', event)
    assert.deepEqual([...new Set(leaks)].slice(0, 20), [])
    const final = got.filter(g => g.event === 'ROUND_RESULT' && g.data?.gameOver).at(-1).data
    assert.ok(final.threat && !CYRILLIC.test(final.threat), 'загроза в фіналі — англійською')
    assert.ok(final.epilogue?.length, 'є епілог')
    assert.deepEqual([...missing], [], 'перекладач не натрапив на невідомі тексти')
})

test('помилки — мовою гравця, а не кімнати', async () => {
    const en = await connect(url, 't801', 'i18n-err-en', { lang: 'en' })
    const uk = await connect(url, 't802', 'i18n-err-uk', { lang: 'uk' })
    const e1 = new Promise(r => en.once('JOIN_ERROR', r))
    const e2 = new Promise(r => uk.once('JOIN_ERROR', r))
    en.emit('JOIN_ROOM', { roomCode: 'ZZZZ', playerName: 'A' })
    uk.emit('JOIN_ROOM', { roomCode: 'ZZZZ', playerName: 'B' })
    assert.equal((await e1).message, 'Room not found')
    assert.equal((await e2).message, 'Кімнату не знайдено')
})

test('довідник карток англійською', async () => {
    const res = await fetch(`${url}/api/cards?lang=en`)
    const body = await res.json()
    assert.ok(body.categories['Професія'].includes('Surgeon'), 'ключі категорій лишаються, назви — англійською')
    assert.ok(body.hints.Vitiligo)
    assert.ok(!CYRILLIC.test(JSON.stringify(Object.values(body.categories))))
})

// Сайт: кожен t('…') має переклад у bunker-game/src/i18n/en.json
test('сайт: у кожного тексту інтерфейсу є англійський переклад', () => {
    const fs = require('fs'), path = require('path')
    const src = path.join(__dirname, '..', '..', 'bunker-game', 'src')
    if (!fs.existsSync(src)) return // сервер без клієнта (на хостингу) — пропускаємо
    const dict = JSON.parse(fs.readFileSync(path.join(src, 'i18n', 'en.json'), 'utf8'))
    const files = []
    ;(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p) } })(src)
    const missingKeys = new Set()
    // Юридичні тексти (src/legal) — свідомо лише українською: чинна версія одна
    for (const f of files.filter(p => !p.includes(path.join('src', 'legal')))) {
        const code = fs.readFileSync(f, 'utf8')
        let m
        // t('…') / tNow('…') і рядки в даних, що показуються через t(): label/hint/title/example, рядки правил
        const patterns = [/\bt(?:Now)?\(\s*'((?:[^'\\]|\\.)*)'/g, /\b(?:label|hint|title|example):\s*'((?:[^'\\]|\\.)*)'/g]
        for (const re of patterns) while ((m = re.exec(code))) if (CYRILLIC.test(m[1]) && dict[m[1]] === undefined) missingKeys.add(m[1])
        const sections = /lines:\s*\[([\s\S]*?)\]/g
        while ((m = sections.exec(code))) { const q = /'((?:[^'\\]|\\.)*)'/g; let k; while ((k = q.exec(m[1]))) if (dict[k[1]] === undefined) missingKeys.add(k[1]) }
    }
    assert.deepEqual([...missingKeys], [], 'додай переклад у bunker-game/src/i18n/en.json')
    // Плейсхолдери {n} у перекладі ті самі, що в оригіналі
    for (const [uk, en] of Object.entries(dict)) {
        const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join()
        assert.equal(vars(en), vars(uk), `інші {змінні} у перекладі: ${uk}`)
    }
})
