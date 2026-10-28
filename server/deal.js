// Роздача карток, вибір загрози й підрахунок вироку. Без сокетів — легко тестувати (test/content.test.js)
const {
    DECKS, ADULT_DECKS, PROFESSION_LEVELS, LEVEL_CHANCE, NO_LEVEL, DISASTER_KINDS, KIND_CARDS,
    OUTSIDE_NOBODY_CHANCE, OUTSIDE_SCENARIOS, OUTSIDE_HELPS, OUTSIDE_NEWS,
} = require('./cards')
const { THREATS } = require('./content')

const AGES = [18, 19, 20, 21, 22, 23, 24, 25, 27, 29, 30, 32, 34, 35, 37, 39, 40, 42, 44, 45, 47, 49,
    50, 52, 55, 57, 60, 63, 65, 68, 70, 73, 75, 78, 80, 83, 85, 88, 90, 93, 95, 98, 100]

// 21 рік, 22 роки, 25 років
function formatAge(n) {
    const lastTwo = n % 100, last = n % 10
    if (last === 1 && lastTwo !== 11) return `${n} рік`
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${n} роки`
    return `${n} років`
}

// Категорії з колод (Вік роздається окремо). Порядок = порядок на картці гравця
const DECK_CATEGORIES = ['Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія']
const CATEGORIES = ['Вік', ...DECK_CATEGORIES]

// Тег кожної картки (і з 18+). Професія зі стажем («Хірург · стаж 5 років») — тег базової назви
const TAG_OF = new Map()
for (const decks of [DECKS, ADULT_DECKS]) {
    for (const byTag of Object.values(decks)) {
        for (const [tag, cards] of Object.entries(byTag)) for (const c of cards) TAG_OF.set(c, tag)
    }
}
const baseCard = (text) => String(text).split(' · ')[0]
const cardTag = (text) => TAG_OF.get(baseCard(text)) ?? '0'

function deckFor(cat, adult) {
    const out = []
    for (const decks of adult ? [DECKS, ADULT_DECKS] : [DECKS]) {
        for (const cards of Object.values(decks[cat] || {})) out.push(...cards)
    }
    return out
}

// Рука чесна: хоч один плюс, від 1 до 3 мінусів, тяжкий мінус — не більше одного
function handIsFair(hand) {
    const tags = DECK_CATEGORIES.map(cat => cardTag(hand[cat]))
    const plus = tags.filter(t => t === '+').length
    const minus = tags.filter(t => t === '-' || t === '!').length
    const heavy = tags.filter(t => t === '!').length
    return plus >= 1 && minus >= 1 && minus <= 3 && heavy <= 1
}

function pickWeighted(items, weightOf, random) {
    let total = 0
    for (const it of items) total += weightOf(it)
    let r = random() * total
    for (const it of items) { r -= weightOf(it); if (r < 0) return it }
    return items[items.length - 1]
}

// Стаж дописуємо лише деяким професіям і лише такий, що пасує до віку
function withLevel(profession, ageText, random) {
    if (NO_LEVEL.has(profession) || random() >= LEVEL_CHANCE) return profession
    const age = parseInt(ageText, 10)
    const fits = PROFESSION_LEVELS.filter(l => age >= l.minAge && (!l.maxAge || age <= l.maxAge))
    if (fits.length === 0) return profession
    return `${profession} · ${fits[Math.floor(random() * fits.length)].text}`
}

/**
 * Роздає картки всім гравцям.
 * seen — картки, що вже були в попередніх партіях цієї кімнати ({cat: [..]}): їх даємо, лише коли нових не лишилось.
 * Повертає { hands: {playerId: {cat: text}}, dealt: {cat: [базові назви]} }
 */
function dealHands(playerIds, { adult = false, disaster = '', seen = {}, random = Math.random } = {}) {
    const kinds = Object.keys(DISASTER_KINDS).filter(k => DISASTER_KINDS[k].includes(disaster))
    const favoured = new Set(kinds.flatMap(k => KIND_CARDS[k]))
    const weightOf = (card) => (favoured.has(card) ? 2 : 1)

    const usedNow = {}
    for (const cat of DECK_CATEGORIES) usedNow[cat] = new Set()
    const usedAges = new Set()
    const hands = {}

    for (const pid of playerIds) {
        let hand = null
        for (let attempt = 0; attempt < 80; attempt++) {
            const h = {}
            for (const cat of DECK_CATEGORIES) {
                const free = deckFor(cat, adult).filter(c => !usedNow[cat].has(c))
                const fresh = free.filter(c => !(seen[cat] || []).includes(c))
                const pool = fresh.length > 0 ? fresh : (free.length > 0 ? free : deckFor(cat, adult))
                h[cat] = pickWeighted(pool, weightOf, random)
            }
            hand = h
            if (handIsFair(h)) break
        }
        for (const cat of DECK_CATEGORIES) usedNow[cat].add(hand[cat])

        const freeAges = AGES.filter(a => !usedAges.has(a))
        const age = (freeAges.length > 0 ? freeAges : AGES)[Math.floor(random() * (freeAges.length || AGES.length))]
        usedAges.add(age)
        const ageText = formatAge(age)
        hands[pid] = { 'Вік': ageText, ...hand, 'Професія': withLevel(hand['Професія'], ageText, random) }
    }
    const dealt = {}
    for (const cat of DECK_CATEGORIES) dealt[cat] = [...usedNow[cat]]
    return { hands, dealt }
}

// Скільки гравців мають хоч одну картку зі списку
function playersHolding(hands, list) {
    const set = new Set(list)
    return Object.values(hands).filter(h => DECK_CATEGORIES.some(cat => set.has(baseCard(h[cat])))).length
}

// Загроза під склад: здебільшого така, з якою 1–3 гравці можуть допомогти, — тоді є про що сперечатись.
// Невелика частка — зовсім випадкова, щоб загрозу не можна було вгадати за картками
function pickThreat(hands, random = Math.random) {
    if (random() >= 0.15) {
        const fitting = THREATS.filter(t => {
            const n = playersHolding(hands, t.helps)
            return n >= 1 && n <= 3
        })
        if (fitting.length > 0) return fitting[Math.floor(random() * fitting.length)]
    }
    return THREATS[Math.floor(random() * THREATS.length)]
}

// Хто з тих, хто вижив (і що в бункері), допоможе із загрозою, а хто заважатиме
function threatVerdict(threat, survivors, bunker) {
    const helps = new Set(threat?.helps || [])
    const hurts = new Set(threat?.hurts || [])
    const matches = [], troubles = []
    for (const { name, cards } of survivors) {
        for (const cat of DECK_CATEGORIES) {
            const card = baseCard(cards?.[cat] ?? '')
            if (helps.has(card)) matches.push({ who: name, what: cards[cat] })
            if (hurts.has(card)) troubles.push({ who: name, what: cards[cat] })
        }
    }
    for (const r of bunker?.rooms || []) if (helps.has(r)) matches.push({ who: 'Бункер', what: r })
    if (bunker?.trait && helps.has(bunker.trait)) matches.push({ who: 'Бункер', what: bunker.trait })
    if (bunker?.trait && hurts.has(bunker.trait)) troubles.push({ who: 'Бункер', what: bunker.trait })
    const score = matches.length - troubles.length
    // Пороги підібрані моделюванням: «високі» досяжні, коли гравці свідомо лишають корисних (≈25% партій)
    const chance = score >= 2 ? 'high' : score >= 1 ? 'medium' : 'low'
    return { matches, troubles, chance }
}

// Зовнішній світ: таємний сценарій і дві звістки
function setupOutside(random = Math.random) {
    const nobody = random() < OUTSIDE_NOBODY_CHANCE
    const scenario = nobody ? null : OUTSIDE_SCENARIOS[Math.floor(random() * OUTSIDE_SCENARIOS.length)]
    const pool = [...OUTSIDE_NEWS]
    const news = []
    while (news.length < 2 && pool.length > 0) news.push(pool.splice(Math.floor(random() * pool.length), 1)[0])
    return { scenarioId: scenario?.id ?? null, news }
}

// Епілог: чи знайшли інших — і чи варто було шукати
function outsideVerdict(outside, survivors, bunker) {
    const scenario = OUTSIDE_SCENARIOS.find(s => s.id === outside?.scenarioId) || null
    const useful = new Set([...OUTSIDE_HELPS, ...(scenario?.extraHelps || [])])
    const helpers = []
    for (const { name, cards } of survivors) {
        for (const cat of DECK_CATEGORIES) {
            const card = baseCard(cards?.[cat] ?? '')
            if (useful.has(card)) helpers.push({ who: name, what: cards[cat] })
        }
    }
    for (const r of bunker?.rooms || []) if (useful.has(r)) helpers.push({ who: 'Бункер', what: r })
    const searched = helpers.length >= 2
    let ending
    if (scenario && searched) ending = 'Ви знайшли інших людей — бункер не останній'
    else if (scenario) ending = 'Сигнал згас: вони були зовсім поруч, але шукати не було кому'
    else if (searched) ending = 'Там нікого не було — звістки виявились луною, а сили пішли на пошуки'
    else ending = 'Там нікого не було — ви не шукали і не помилились'
    return {
        peopleExist: !!scenario,
        truth: scenario ? scenario.text : 'Поблизу нікого не лишилось — звістки були луною й старими записами',
        ending,
        helpers,
    }
}

module.exports = {
    AGES, formatAge, CATEGORIES, DECK_CATEGORIES, TAG_OF, cardTag, baseCard, deckFor, handIsFair,
    dealHands, pickThreat, threatVerdict, setupOutside, outsideVerdict,
}
