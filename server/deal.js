// Роздача карток, вибір загрози й підрахунок вироку. Без сокетів — легко тестувати (test/content.test.js)
const {
    DECKS, ADULT_DECKS, PROFESSION_LEVELS, LEVEL_CHANCE, NO_LEVEL, DISASTER_KINDS, KIND_CARDS,
    OUTSIDE_NOBODY_CHANCE, OUTSIDE_SCENARIOS, OUTSIDE_HELPS, OUTSIDE_NEWS, OUTSIDE_NEWS_TRUE,
    AGE_BANDS, AGE_MINUS_FROM, CARD_AGE, LEGENDARY, LEGENDARY_CHANCE, LEGENDARY_MAX,
    COMPENSATES, CONFLICTS, PAIRS, KIND_FLIP, EPILOGUE, SENSITIVE_CARDS, SENSITIVE_THREATS,
} = require('./cards')
const { THREATS, THREAT_SIGNS } = require('./content')
const { registerTexts, neutralOf, genderize } = require('./gender')
const { PACKS, packCards } = require('./packs')

// Катастрофи з тематичних наборів — до своїх «видів» (епідемія, техніка…): так працюють доречні картки й «пощастило»
for (const pack of Object.values(PACKS)) {
    for (const kind of pack.kinds || []) for (const d of Object.keys(pack.disasters)) if (!DISASTER_KINDS[kind].includes(d)) DISASTER_KINDS[kind].push(d)
}

const AGES = AGE_BANDS.flatMap(b => b.ages)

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

// Тег кожної картки (і з 18+). Легендарні — двосічні, тож у чесній роздачі нейтральні
const TAG_OF = new Map()
for (const decks of [DECKS, ADULT_DECKS]) {
    for (const byTag of Object.values(decks)) {
        for (const [tag, cards] of Object.entries(byTag)) for (const c of cards) TAG_OF.set(c, tag)
    }
}
for (const list of Object.values(LEGENDARY)) for (const c of list) TAG_OF.set(c, '0')
// Тематичні картки — зі своїми тегами, як звичайні
for (const pack of Object.values(PACKS)) {
    for (const byTag of Object.values(pack.cards)) for (const [tag, cards] of Object.entries(byTag)) for (const c of cards) TAG_OF.set(c, tag)
}
const LEVEL_TAG = new Map(PROFESSION_LEVELS.map(l => [l.text, l.tag || '0']))
// Рід: «Пережила» → «Пережив(-ла)» — щоб теги й звʼязки працювали для будь-якого роду
registerTexts([...TAG_OF.keys(), ...LEVEL_TAG.keys(), ...Object.values(EPILOGUE).flat()])

const baseCard = (text) => neutralOf(String(text).split(' · ')[0])
const cardTag = (text) => TAG_OF.get(baseCard(text)) ?? '0'

// Сила професії зі стажем: «Хірург · диплом купив(-ла)» слабша за просто «Хірург»
const STEP = { '!': -2, '-': -1, '0': 0, '+': 1 }
function professionTag(text) {
    const base = STEP[cardTag(text)]
    const level = STEP[LEVEL_TAG.get(neutralOf(String(text).split(' · ')[1] || '')) || '0']
    const sum = Math.max(-1, Math.min(1, base + level))
    return sum > 0 ? '+' : sum < 0 ? (base === -2 ? '!' : '-') : '0'
}
const ageTag = (age) => (age >= AGE_MINUS_FROM ? '-' : '0')

// Картка пасує до віку (деменція — не в 20 років, вундеркінд — не в 70)
const fitsAge = (card, age) => {
    const range = CARD_AGE[card]
    return !range || (age >= range[0] && age <= range[1])
}

// Колода категорії з урахуванням режимів кімнати: 18+ додає картки, «Без болючих тем» — прибирає
function deckFor(cat, adult, gentle = false, pack = null) {
    const out = []
    for (const decks of adult ? [DECKS, ADULT_DECKS] : [DECKS]) {
        for (const cards of Object.values(decks[cat] || {})) out.push(...cards)
    }
    for (const cards of Object.values(packCards(pack)[cat] || {})) out.push(...cards)
    return gentle ? out.filter(c => !SENSITIVE_CARDS.has(c)) : out
}

// Наскільки рука нечесна: 0 — чесна (хоч один плюс, від 1 до 3 мінусів, тяжкий мінус не більше одного)
function handProblems(hand, age) {
    const tags = DECK_CATEGORIES.map(cat => (cat === 'Професія' ? professionTag(hand[cat]) : cardTag(hand[cat])))
    if (age !== undefined) tags.push(ageTag(age))
    const plus = tags.filter(t => t === '+').length
    const minus = tags.filter(t => t === '-' || t === '!').length
    const heavy = tags.filter(t => t === '!').length
    return Math.max(0, 1 - plus) + Math.max(0, 1 - minus) + Math.max(0, minus - 3) + Math.max(0, heavy - 1)
}
const handIsFair = (hand) => handProblems(hand, parseInt(hand['Вік'], 10) || undefined) === 0

function pickWeighted(items, weightOf, random) {
    let total = 0
    for (const it of items) total += weightOf(it)
    let r = random() * total
    for (const it of items) { r -= weightOf(it); if (r < 0) return it }
    return items[items.length - 1]
}
const pickOne = (list, random) => list[Math.floor(random() * list.length)]

// Стаж дописуємо лише деяким професіям і лише такий, що пасує до віку
function withLevel(profession, age, random) {
    if (NO_LEVEL.has(profession) || random() >= LEVEL_CHANCE) return profession
    const fits = PROFESSION_LEVELS.filter(l => age >= l.minAge && (!l.maxAge || age <= l.maxAge))
    if (fits.length === 0) return profession
    return `${profession} · ${pickOne(fits, random).text}`
}

// Вікові групи для кімнати: частіше молодий і середній вік, але різний —
// не всі 18–40 і не всі 60+ (від 4 гравців — щонайменше 3 різні групи, жодна не більше половини)
function pickAgeBands(n, random) {
    let best = null
    for (let attempt = 0; attempt < 80; attempt++) {
        const bands = Array.from({ length: n }, () => pickWeighted(AGE_BANDS, b => b.weight, random))
        const counts = {}
        for (const b of bands) counts[b.id] = (counts[b.id] || 0) + 1
        const distinct = Object.keys(counts).length
        const most = Math.max(...Object.values(counts))
        const ok = n < 3 || ((distinct >= Math.min(3, n - 1)) && most <= Math.ceil(n / 2))
        best = bands
        if (ok) break
    }
    return best
}

/**
 * Роздає картки всім гравцям.
 * seen — картки, що вже були в попередніх партіях цієї кімнати ({cat: [..]}): їх даємо, лише коли нових не лишилось.
 * Повертає { hands: {playerId: {cat: text}}, dealt: {cat: [базові назви]} }
 */
function dealHands(playerIds, { adult = false, gentle = false, disaster = '', seen = {}, random = Math.random, pack = null } = {}) {
    const kinds = Object.keys(DISASTER_KINDS).filter(k => DISASTER_KINDS[k].includes(disaster))
    const favoured = new Set(kinds.flatMap(k => KIND_CARDS[k]))
    // Тематичний набір: його картки трапляються у 8 разів частіше за звичайні (у середньому 1–2 на руку)
    const themed = new Set(Object.values(packCards(pack)).flatMap(byTag => Object.values(byTag).flat()))
    const weightOf = (card) => (themed.has(card) ? 8 : favoured.has(card) ? 2 : 1)

    const usedNow = {}
    for (const cat of DECK_CATEGORIES) usedNow[cat] = new Set()
    const usedAges = new Set()
    const hands = {}
    const ages = {}
    let legendaryLeft = LEGENDARY_MAX
    const bands = pickAgeBands(playerIds.length, random)

    playerIds.forEach((pid, idx) => {
        const freeInBand = bands[idx].ages.filter(a => !usedAges.has(a))
        const freeAny = AGES.filter(a => !usedAges.has(a))
        const age = pickOne(freeInBand.length ? freeInBand : (freeAny.length ? freeAny : AGES), random)
        usedAges.add(age)
        ages[pid] = age

        let best = null, bestProblems = Infinity
        for (let attempt = 0; attempt < 300 && bestProblems > 0; attempt++) {
            const h = {}
            for (const cat of DECK_CATEGORIES) {
                const all = deckFor(cat, adult, gentle, pack).filter(c => fitsAge(c, age))
                const free = all.filter(c => !usedNow[cat].has(c))
                const fresh = free.filter(c => !(seen[cat] || []).includes(c))
                const pool = fresh.length > 0 ? fresh : (free.length > 0 ? free : all)
                h[cat] = pickWeighted(pool, weightOf, random)
            }
            h['Професія'] = withLevel(h['Професія'], age, random)
            // Рідкісна легендарна картка — замість звичайної в одній категорії
            if (legendaryLeft > 0 && random() < LEGENDARY_CHANCE) {
                const cat = pickOne(Object.keys(LEGENDARY), random)
                const options = LEGENDARY[cat].filter(c => !usedNow[cat].has(c) && !(gentle && SENSITIVE_CARDS.has(c)))
                if (options.length) h[cat] = pickOne(options, random)
            }
            const problems = handProblems(h, age)
            if (problems < bestProblems) { best = h; bestProblems = problems }
        }
        for (const cat of DECK_CATEGORIES) usedNow[cat].add(baseCard(best[cat]))
        if (DECK_CATEGORIES.some(cat => String(best[cat]).startsWith('★'))) legendaryLeft--
        hands[pid] = { 'Вік': formatAge(age), ...best }
    })

    // Пари предметів: якщо в когось половинка — пробуємо віддати другу половину іншому гравцеві
    for (const [a, b] of PAIRS) {
        const holderOf = (card) => playerIds.find(pid => hands[pid]['Багаж'] === card)
        for (const [have, want] of [[a, b], [b, a]]) {
            const holder = holderOf(have)
            if (!holder || holderOf(want) || usedNow['Багаж'].has(want) || random() >= 0.6) continue
            const others = playerIds.filter(pid => pid !== holder && !String(hands[pid]['Багаж']).startsWith('★'))
            for (const pid of others.sort(() => random() - 0.5)) {
                const trial = { ...hands[pid], 'Багаж': want }
                if (handProblems(trial, ages[pid]) === 0) {
                    usedNow['Багаж'].delete(hands[pid]['Багаж'])
                    usedNow['Багаж'].add(want)
                    hands[pid] = trial
                    break
                }
            }
        }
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
function pickThreat(hands, random = Math.random, gentle = false, pack = null) {
    const pick = (list) => list[Math.floor(random() * list.length)]
    const helpers = (t) => playersHolding(hands, t.helps)
    // Загроза завжди така, щоб хоч в одного гравця була картка, яка допоможе, — інакше рятуватися нема як.
    // Найкраще — коли допомогти можуть 1–3 гравці: тоді є про що сперечатися, кого лишити
    const choose = (list) => {
        const good = list.filter(t => { const n = helpers(t); return n >= 1 && n <= 3 })
        if (good.length) return pick(good)
        const any = list.filter(t => helpers(t) >= 1)
        return any.length ? pick(any) : null
    }
    const own = PACKS[pack]?.threats || []
    // Тематичний набір: загроза здебільшого з нього
    if (own.length && random() < 0.6) {
        const t = choose(own)
        if (t) return t
    }
    const threats = gentle ? THREATS.filter(t => !SENSITIVE_THREATS.has(t.text)) : THREATS
    return choose([...threats, ...own]) || pick(threats)
}

// Непряма підказка про загрозу — її видно з початку гри
function pickThreatSign(threat, random = Math.random) {
    const fits = THREAT_SIGNS.filter(s => s.threats.includes(threat.text))
    return fits.length ? fits[Math.floor(random() * fits.length)].text : null
}

// Усі картки тих, хто вижив (з іменами), і що є в бункері
function survivorCards(survivors, bunker) {
    const list = []
    for (const { name, cards } of survivors) {
        for (const cat of DECK_CATEGORIES) {
            if (cards?.[cat]) list.push({ who: name, what: cards[cat], cat, base: baseCard(cards[cat]) })
        }
    }
    for (const r of bunker?.rooms || []) list.push({ who: 'Бункер', what: r, base: r })
    if (bunker?.trait) list.push({ who: 'Бункер', what: bunker.trait, base: bunker.trait })
    return list
}

/**
 * Вирок загрози: хто допоможе, хто завадить.
 * allies — знайшли людей ззовні, які допоможуть: +1 до суми.
 * Хворобу може «закрити» чужа картка (інгалятор, інсулін…), а поруч можуть опинитись картки-конфлікти (страх котів ↔ кіт)
 */
function threatVerdict(threat, survivors, bunker, disaster = '', allies = false) {
    const helps = new Set(threat?.helps || [])
    const hurts = new Set(threat?.hurts || [])
    const all = survivorCards(survivors, bunker)
    const has = (card) => all.find(c => c.base === card)

    const matches = all.filter(c => helps.has(c.base)).map(({ who, what, cat }) => ({ who, what, cat }))
    const troubles = [], covered = []
    for (const c of all) {
        if (!hurts.has(c.base) || c.who === 'Бункер' && !bunker?.trait) continue
        const cure = (COMPENSATES[c.base] || []).map(has).find(Boolean)
        if (cure) covered.push({ who: c.who, what: c.what, by: `${cure.what} (${cure.who})` })
        else troubles.push({ who: c.who, what: c.what })
    }
    for (const [a, b] of CONFLICTS) {
        const x = has(a), y = has(b)
        if (x && y) troubles.push({ who: x.who === y.who ? x.who : `${x.who} і ${y.who}`, what: `${x.what} ↔ ${y.what}` })
    }
    const score = matches.length - troubles.length + (allies ? 1 : 0)
    // Пороги підібрані моделюванням: «високі» досяжні, коли гравці свідомо лишають корисних (≈25% партій)
    const chance = score >= 2 ? 'high' : score >= 1 ? 'medium' : 'low'
    return { matches, troubles, covered, allies, chance, luck: disasterLuck(disaster, survivors) }
}

// Катастрофа міняє знак деяких карток: кому з тих, хто вижив, пощастило, а кому ні
function disasterLuck(disaster, survivors) {
    const kinds = Object.keys(DISASTER_KINDS).filter(k => DISASTER_KINDS[k].includes(disaster))
    const lucky = [], unlucky = []
    for (const kind of kinds) {
        const flip = KIND_FLIP[kind]
        if (!flip) continue
        for (const c of survivorCards(survivors, null)) {
            if (flip.plus.includes(c.base)) lucky.push({ who: c.who, what: c.what })
            if (flip.minus.includes(c.base)) unlucky.push({ who: c.who, what: c.what })
        }
    }
    return { lucky, unlucky }
}

// Епілог: рядок долі для кожного, хто вижив, — за перевагою плюсів чи мінусів у його картках
function epilogue(survivors, random = Math.random) {
    return survivors.map(({ name, cards, gender }) => {
        const tags = DECK_CATEGORIES.map(cat => (cat === 'Професія' ? professionTag(cards?.[cat]) : cardTag(cards?.[cat])))
        const plus = tags.filter(t => t === '+').length
        const minus = tags.filter(t => t === '-' || t === '!').length
        const mood = plus > minus ? '+' : minus > plus ? '-' : '0'
        return { who: name, text: genderize(pickOne(EPILOGUE[mood], random), gender) }
    })
}

// Зовнішній світ: таємний сценарій і дві звістки. newsTrue — чи правдива кожна (гравцям — лише у фіналі)
function setupOutside(random = Math.random) {
    const nobody = random() < OUTSIDE_NOBODY_CHANCE
    const scenario = nobody ? null : pickOne(OUTSIDE_SCENARIOS, random)
    const news = [], newsTrue = []
    while (news.length < 2) {
        const isTrue = !!scenario && random() < OUTSIDE_NEWS_TRUE
        const pool = OUTSIDE_NEWS.filter(n => !news.includes(n.text) && (!scenario || n.fits.includes(scenario.id) === isTrue))
        news.push(pickOne(pool, random).text)
        newsTrue.push(isTrue)
    }
    return { scenarioId: scenario?.id ?? null, news, newsTrue }
}

/**
 * Коли що приходить, щоб не сипалося все одразу. Числа — скільки гравців уже вибуло (toEliminate — скільки має вибути).
 * Підказка й загроза — на початку раунду, звістки — посеред раунду, коли картки відкрили всі.
 * Вибуває лише двоє (4 гравці) — раундів два: підказка після карток першого раунду, звістка — посеред другого,
 * а сама загроза (threat: null) — лише у фіналі, щоб усе не сипалося разом.
 */
function storySchedule(toEliminate) {
    if (toEliminate <= 2) return { sign: 0, signAfterCards: true, news: [1], threat: null }
    return { sign: Math.floor(toEliminate / 2), signAfterCards: false, news: [toEliminate === 3 ? 0 : 1, toEliminate - 2], threat: toEliminate - 1 }
}

// Скільки карток для звʼязку й дороги треба, щоб знайти інших
const SEARCH_NEEDED = 2

// Що було ззовні: правда, чи знайшли інших і завдяки кому. allies — знайшли тих, хто допоможе (+1 до шансів)
// newsShown — скільки звісток гравці встигли почути: про інші у фіналі не згадуємо
function outsideVerdict(outside, survivors, bunker, newsShown = 2) {
    const scenario = OUTSIDE_SCENARIOS.find(s => s.id === outside?.scenarioId) || null
    const useful = new Set([...OUTSIDE_HELPS, ...(scenario?.extraHelps || [])])
    const helpers = survivorCards(survivors, { rooms: bunker?.rooms || [] })
        .filter(c => useful.has(c.base)).map(({ who, what }) => ({ who, what }))
    const found = !!scenario && helpers.length >= SEARCH_NEEDED
    const hostile = scenario?.id === 'hostile'
    let ending = null
    if (scenario && hostile) ending = found ? 'Ворогів помітили вчасно завдяки:' : 'Ворогів ніхто не помітив завчасно'
    else if (scenario) ending = found ? 'Ви знайшли одне одного завдяки:' : 'Знайти їх не вдалося: забракло звʼязку, карт чи знань'
    const trueCount = outside?.newsTrue?.slice(0, newsShown).filter(Boolean).length
    let newsTruth = null
    // Коли нікого немає, про звістки вже каже truth
    if (scenario && trueCount !== undefined && newsShown > 0) {
        newsTruth = newsShown === 1
            ? ['Звістка була неправдою', 'Звістка була правдою'][trueCount]
            : ['Обидві звістки були неправдою', 'Правдивою була лише одна звістка', 'Обидві звістки були правдою'][trueCount]
    }
    const nobody = ['Поблизу нікого не лишилось', 'Поблизу нікого не лишилось — звістка була старим записом', 'Поблизу нікого не лишилось — звістки були луною й старими записами'][newsShown]
    return {
        peopleExist: !!scenario,
        truth: scenario ? scenario.text : nobody,
        newsTruth,
        ending,
        helpers: found ? helpers : [],
        allies: found && !hostile,
    }
}

module.exports = {
    AGES, formatAge, CATEGORIES, DECK_CATEGORIES, TAG_OF, cardTag, professionTag, baseCard, deckFor, handIsFair, handProblems,
    dealHands, pickThreat, pickThreatSign, threatVerdict, epilogue, setupOutside, outsideVerdict, storySchedule, pickAgeBands,
}
