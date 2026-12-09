// Контент і роздача: назви в загрозах існують, дублів немає, роздача чесна (тисячі прогонів)
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
    DECKS, ADULT_DECKS, HINTS, KIND_CARDS, DISASTER_KINDS, BUNKER_TRAITS, OUTSIDE_HELPS, OUTSIDE_SCENARIOS,
    CARD_AGE, COMPENSATES, CONFLICTS, PAIRS, KIND_FLIP, LEGENDARY,
} = require('../cards')
const { THREATS, THREAT_SIGNS, DISASTER_DESCRIPTIONS } = require('../content')
const { DECK_CATEGORIES, TAG_OF, cardTag, dealHands, handIsFair, pickThreat, threatVerdict, setupOutside, outsideVerdict } = require('../deal')

const ROOMS = ['Медпункт', 'Майстерня з інструментами', 'Теплиця', 'Радіорубка', 'Збройова кімната', 'Бібліотека', 'Хімічна лабораторія',
    'Спортзал', 'Генераторна', 'Система фільтрації води', 'Кухня з запасом спецій', 'Дитяча кімната', 'Тир', 'Склад одягу', 'Кінозал']
const known = new Set([...TAG_OF.keys(), ...ROOMS, ...BUNKER_TRAITS])

// Детермінований генератор — тест не «моргає»
function seeded(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
}

test('кожна картка — лише в одній колоді й з одним тегом', () => {
    const seen = new Map()
    for (const decks of [DECKS, ADULT_DECKS]) {
        for (const [cat, byTag] of Object.entries(decks)) {
            for (const cards of Object.values(byTag)) {
                for (const c of cards) {
                    assert.ok(!seen.has(c), `дубль: «${c}» у ${seen.get(c)} і ${cat}`)
                    seen.set(c, cat)
                }
            }
        }
    }
    for (const cat of DECK_CATEGORIES) assert.ok(DECKS[cat], `є колода ${cat}`)
})

test('назви в загрозах, звʼязку з зовнішнім світом, підказках і катастрофах існують', () => {
    for (const t of THREATS) {
        for (const h of [...t.helps, ...(t.hurts || [])]) assert.ok(known.has(h), `загроза «${t.text}»: невідома картка «${h}»`)
    }
    for (const h of OUTSIDE_HELPS) assert.ok(known.has(h), `зовнішній світ: невідома картка «${h}»`)
    for (const s of OUTSIDE_SCENARIOS) for (const h of s.extraHelps) assert.ok(known.has(h), `сценарій ${s.id}: «${h}»`)
    for (const k of Object.keys(HINTS)) assert.ok(known.has(k), `підказка до невідомої картки «${k}»`)
    for (const list of Object.values(KIND_CARDS)) for (const c of list) assert.ok(known.has(c), `KIND_CARDS: «${c}»`)
    for (const [k, v] of Object.entries(COMPENSATES)) for (const c of [k, ...v]) assert.ok(known.has(c), `COMPENSATES: «${c}»`)
    for (const pair of [...CONFLICTS, ...PAIRS]) for (const c of pair) assert.ok(known.has(c), `CONFLICTS/PAIRS: «${c}»`)
    for (const f of Object.values(KIND_FLIP)) for (const c of [...f.plus, ...f.minus]) assert.ok(known.has(c), `KIND_FLIP: «${c}»`)
    for (const c of Object.keys(CARD_AGE)) assert.ok(known.has(c), `CARD_AGE: «${c}»`)
    for (const list of Object.values(DISASTER_KINDS)) {
        for (const d of list) assert.ok(DISASTER_DESCRIPTIONS[d] || require('../packs').PACK_DISASTER_DESCRIPTIONS[d], `DISASTER_KINDS: невідома катастрофа «${d}»`)
    }
})

test('роздача: у кожного плюс, 1–3 мінуси, не більше одного тяжкого; без повторів у грі', () => {
    const random = seeded(42)
    let hands = 0, fair = 0, factPlus = 0
    for (let game = 0; game < 300; game++) {
        const ids = Array.from({ length: 4 + (game % 27) }, (_, i) => `p${i}`)
        const { hands: dealt } = dealHands(ids, { random, disaster: 'Чума' })
        for (const cat of DECK_CATEGORIES) {
            const values = Object.values(dealt).map(h => h[cat].split(' · ')[0])
            assert.equal(new Set(values).size, values.length, `повтор у ${cat}`)
        }
        for (const h of Object.values(dealt)) {
            hands++
            if (handIsFair(h)) fair++
            if (cardTag(h['Факт']) === '+') factPlus++
            assert.equal(Object.keys(h).length, 8, 'вісім карток')
        }
    }
    assert.ok(fair / hands > 0.99, `чесних рук ${(100 * fair / hands).toFixed(1)}%`)
    // Раніше гарантія робила Факт плюсом у ~93% роздач — мінусові факти майже не випадали
    assert.ok(factPlus / hands < 0.5, `Факт-плюс у ${(100 * factPlus / hands).toFixed(1)}% рук`)
})

test('роздача: без 18+ дорослих карток немає; стаж не більший за вік', () => {
    const adult = new Set(Object.values(ADULT_DECKS).flatMap(byTag => Object.values(byTag).flat()))
    const random = seeded(7)
    for (let game = 0; game < 200; game++) {
        const { hands } = dealHands(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], { random })
        for (const h of Object.values(hands)) {
            for (const cat of DECK_CATEGORIES) assert.ok(!adult.has(h[cat]), `18+ без режиму: ${h[cat]}`)
            const age = parseInt(h['Вік'], 10)
            if (h['Професія'].includes('стаж 30 років')) assert.ok(age >= 48)
            if (h['Професія'].includes('на пенсії')) assert.ok(age >= 60)
        }
    }
})

test('картки з попередніх партій кімнати не повторюються, поки є нові', () => {
    const random = seeded(3)
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const first = dealHands(ids, { random })
    const second = dealHands(ids, { random, seen: first.dealt })
    for (const cat of DECK_CATEGORIES) {
        for (const c of second.dealt[cat]) assert.ok(!first.dealt[cat].includes(c), `повтор ${cat}: ${c}`)
    }
})

test('загроза під склад; вирок рахує і допомогу, і те, що заважає', () => {
    const random = seeded(11)
    const { hands } = dealHands(['a', 'b', 'c', 'd', 'e', 'f'], { random })
    assert.ok(THREATS.includes(pickThreat(hands, random)))

    // Завжди хоч один гравець має картку, що допоможе із загрозою (класика й тематичні набори)
    const { PACKS } = require('../packs')
    for (let g = 0; g < 400; g++) {
        const pack = [null, ...Object.keys(PACKS)][g % 4]
        const ids = Array.from({ length: 4 + (g % 12) }, (_, i) => `p${i}`)
        const { hands: h } = dealHands(ids, { random, pack })
        const t = pickThreat(h, random, false, pack)
        const helped = Object.values(h).some(hand => DECK_CATEGORIES.some(cat => t.helps.includes(hand[cat].split(' · ')[0])))
        assert.ok(helped, `ніхто не допоможе із загрозою «${t.text}»`)
    }

    const threat = THREATS.find(t => t.text.startsWith('Пожежа на складі'))
    const survivors = [
        { name: 'Оля', cards: { 'Професія': 'Пожежник · стаж 5 років', 'Фобія': 'Страх вогню (пірофобія)' } },
        { name: 'Ігор', cards: { 'Багаж': 'Костюм пожежника' } },
    ]
    const v = threatVerdict(threat, survivors, { rooms: ['Система фільтрації води'], trait: '' })
    assert.equal(v.matches.length, 3, 'стаж не заважає впізнати професію')
    assert.deepEqual(v.matches[0].cat, 'Професія', 'видно, що саме допомагає')
    assert.equal(v.troubles.length, 1)
    assert.equal(v.chance, 'high', 'допомагають 3, заважає 1')
})

test('підказки про загрозу: кожна підходить до кількох, у кожної загрози їх хоча б дві', () => {
    const all = [...THREATS, ...Object.values(require('../packs').PACKS).flatMap(p => p.threats)].map(t => t.text)
    for (const s of THREAT_SIGNS) {
        for (const t of s.threats) assert.ok(all.includes(t), `немає такої загрози: ${t}`)
        // Без тематичних теж: у звичайній партії підказка не має видавати загрозу
        assert.ok(s.threats.filter(t => THREATS.some(x => x.text === t)).length >= 3, s.text)
    }
    for (const t of all) assert.ok(THREAT_SIGNS.filter(s => s.threats.includes(t)).length >= 2, t)
})

test('зовнішній світ: звістки здебільшого правдиві, але не завжди; без людей — жодної правди', () => {
    const { OUTSIDE_NEWS } = require('../cards')
    const random = seeded(5)
    let people = 0, nobody = 0, trueNews = 0
    for (let i = 0; i < 3000; i++) {
        const o = setupOutside(random)
        assert.equal(new Set(o.news).size, 2, 'дві різні звістки')
        o.news.forEach((text, k) => {
            const fits = OUTSIDE_NEWS.find(n => n.text === text).fits
            if (o.scenarioId) assert.equal(fits.includes(o.scenarioId), o.newsTrue[k], text)
            else assert.equal(o.newsTrue[k], false)
            if (o.newsTrue[k]) trueNews++
        })
        if (o.scenarioId) people++
        else nobody++
    }
    const share = trueNews / (2 * people)
    assert.ok(share > 0.8 && share < 0.9, `правдивих звісток ${share}`)
    assert.ok(nobody / 3000 > 0.15 && nobody / 3000 < 0.25)
})

test('зовнішній світ у фіналі: хто допоміг знайти людей; знайдені люди додають шансів, вороги — ні', () => {
    const team = [{ name: 'Оля', cards: { 'Професія': 'Радист', 'Багаж': 'Рація' } }]
    const v = outsideVerdict({ scenarioId: 'friends', news: [], newsTrue: [true, false] }, team, { rooms: [] })
    assert.equal(v.allies, true)
    assert.deepEqual(v.helpers.map(h => h.what), ['Радист', 'Рація'])
    assert.match(v.ending, /завдяки/)
    assert.match(v.newsTruth, /лише одна/)
    const alone = outsideVerdict({ scenarioId: 'friends', news: [] }, [{ name: 'Оля', cards: { 'Багаж': 'Рація' } }], { rooms: [] })
    assert.equal(alone.allies, false, 'однієї картки замало')
    assert.deepEqual(alone.helpers, [])
    assert.equal(outsideVerdict({ scenarioId: 'hostile', news: [] }, team, { rooms: [] }).allies, false)
    const none = outsideVerdict({ scenarioId: null, news: [], newsTrue: [false, false] }, team, { rooms: [] })
    assert.equal(none.peopleExist, false)
    assert.equal(none.allies, false)

    const threat = THREATS.find(t => t.text.startsWith('Пожежа на складі'))
    const helper = [{ name: 'Ігор', cards: { 'Багаж': 'Вогнегасник' } }]
    assert.equal(threatVerdict(threat, helper, { rooms: [] }).chance, 'medium')
    assert.equal(threatVerdict(threat, helper, { rooms: [] }, '', true).chance, 'high')
})

test('баланс колод: у кожній ≥35 карток, мінусів не більше 70%, є плюси', () => {
    for (const [cat, byTag] of Object.entries(DECKS)) {
        const n = (t) => (byTag[t] || []).length
        const total = Object.values(byTag).flat().length
        assert.ok(total >= 35, `${cat}: лише ${total} карток`)
        assert.ok((n('-') + n('!')) / total <= 0.7, `${cat}: забагато мінусів`)
        assert.ok(n('+') >= 3, `${cat}: замало плюсів`)
    }
})

// «Лінтер» тексту карток: без російських літер, парні дужки, без подвійних пробілів, не надто довгі
test('тексти карток охайні', () => {
    const all = [...TAG_OF.keys(), ...BUNKER_TRAITS, ...Object.values(LEGENDARY).flat()]
    for (const c of all) {
        assert.ok(!/[ыэъё]/i.test(c), `російська літера: «${c}»`)
        assert.equal((c.match(/\(/g) || []).length, (c.match(/\)/g) || []).length, `дужки: «${c}»`)
        assert.ok(!/  /.test(c) && c === c.trim(), `пробіли: «${c}»`)
        assert.ok(c.length <= (c.startsWith('★') ? 110 : 90), `задовга (${c.length}): «${c}»`)
    }
})

// Рід: кожна картка в формі «він» і «вона» повертається до нейтральної назви (теги й загрози не ламаються)
test('рід у картках: форми «він/вона» впізнаються як та сама картка', () => {
    const { genderize, neutralOf } = require('../gender')
    for (const c of TAG_OF.keys()) {
        for (const g of ['m', 'f']) {
            const form = genderize(c, g)
            assert.ok(!form.includes('(-') && !form.includes('(а)'), `лишились дужки (${g}): «${form}»`)
            assert.equal(neutralOf(form), c, `не повертається: «${form}»`)
        }
    }
    assert.equal(genderize('Пережив(-ла) катастрофу', 'f'), 'Пережила катастрофу')
    assert.equal(genderize('Провів(-ла) 30 днів на самоті в лісі', 'f'), 'Провела 30 днів на самоті в лісі')
    assert.equal(genderize('Уже раз сидів(-ла) у бункері й вийшов(-ла) звідти сам(-а)', 'f'), 'Уже раз сиділа у бункері й вийшла звідти сама')
    assert.equal(genderize('Сліпий(-а)', 'm'), 'Сліпий')
})

// Тематичні набори: картки унікальні, назви в загрозах існують, теги правильні, роздача чесна й «тематична»
test('тематичні набори: унікальні картки, відомі назви, чесна роздача з помітною темою', () => {
    const { PACKS } = require('../packs')
    const { genderize, neutralOf } = require('../gender')
    const base = new Set()
    for (const decks of [DECKS, ADULT_DECKS]) for (const byTag of Object.values(decks)) for (const l of Object.values(byTag)) l.forEach(c => base.add(c))
    const all = new Set(), packCardsAll = new Set()
    for (const [id, pack] of Object.entries(PACKS)) {
        assert.ok(Object.keys(pack.disasters).length >= 2, `${id}: катастрофи`)
        for (const [cat, byTag] of Object.entries(pack.cards)) {
            assert.ok(DECK_CATEGORIES.includes(cat), `${id}: невідома категорія ${cat}`)
            for (const [tag, cards] of Object.entries(byTag)) {
                assert.ok(['+', '0', '-', '!'].includes(tag), `${id}: тег ${tag}`)
                for (const c of cards) {
                    assert.ok(!base.has(c) && !all.has(c), `${id}: дубль «${c}»`)
                    all.add(c); packCardsAll.add(c)
                    assert.equal(TAG_OF.get(c), tag, `${id}: тег не зареєстровано «${c}»`)
                    for (const g of ['m', 'f']) {
                        const form = genderize(c, g)
                        assert.ok(!form.includes('(-'), `${id}: лишились дужки «${form}»`)
                        assert.equal(neutralOf(form), c, `${id}: рід не повертається «${form}»`)
                    }
                    assert.ok(!/[ыэъё]/i.test(c) && c.length <= 90, `${id}: текст «${c}»`)
                }
            }
        }
        const knownHere = new Set([...known, ...pack.traits])
        for (const t of pack.threats) for (const h of [...t.helps, ...(t.hurts || [])]) assert.ok(knownHere.has(h), `${id}: загроза «${t.text}» — невідома «${h}»`)
    }
    // Роздача з набором: чесна, і в середньому кожен отримує хоча б одну тематичну картку
    const random = seeded(7)
    for (const id of Object.keys(PACKS)) {
        let themed = 0, players = 0
        for (let game = 0; game < 60; game++) {
            const ids = Array.from({ length: 4 + (game % 9) }, (_, i) => `p${i}`)
            const { hands } = dealHands(ids, { random, pack: id, disaster: Object.keys(PACKS[id].disasters)[0] })
            for (const h of Object.values(hands)) {
                players++
                assert.ok(handIsFair(h), `${id}: нечесна рука`)
                themed += DECK_CATEGORIES.filter(cat => packCardsAll.has(h[cat].split(' · ')[0])).length
            }
        }
        assert.ok(themed / players >= 1, `${id}: тематичних карток замало (${(themed / players).toFixed(2)} на гравця)`)
        // Рука, де є картка з першої загрози набору, — тоді загроза з набору
        const first = PACKS[id].threats[0]
        const threat = pickThreat({ p: { 'Багаж': first.helps[0], 'Професія': first.helps[0], 'Хобі': first.helps[0], 'Знання': first.helps[0], 'Здоровя': first.helps[0], 'Факт': first.helps[0], 'Фобія': first.helps[0] } }, () => 0.1, false, id)
        assert.ok(PACKS[id].threats.includes(threat), `${id}: загроза з набору`)
    }
})
