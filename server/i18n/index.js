// Переклад того, що бачать гравці. Усередині гра «думає» українською (теги, звʼязки карток, загрози),
// а англійською стає лише те, що сервер надсилає клієнту. Так логіка гри одна для обох мов.
//   en-content.json — картки, катастрофи, загрози, звістки, пояснення ⓘ (ключ — нейтральна форма «Пережив(-ла)»)
//   en-ui.json      — повідомлення сервера, здібності, бункер
// Додаєш нову картку чи повідомлення — додай переклад сюди: test/i18n.test.js підкаже, чого бракує
const { neutralOf, registerTexts } = require('../gender')

const LANGS = new Set(['uk', 'en'])
const cleanLang = (lang) => (LANGS.has(lang) ? lang : 'uk')

const EN = new Map(Object.entries({ ...require('./en-content.json'), ...require('./en-ui.json') }))
// «Сама не хворіє…» → «Сам(-а) не хворіє…»: переклад знаходиться для будь-якої форми роду
registerTexts([...EN.keys()])

// Назви категорій — це ключі, за якими клієнт розкладає картки: їх не перекладаємо ніколи
const CATEGORY_IDS = new Set(['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія'])
const CYRILLIC = /[А-Яа-яЄєІіЇїҐґ]/

const years = (n) => `${n} ${Number(n) === 1 ? 'year' : 'years'}`

// Складені рядки (з числами, іменами)
const PATTERNS = [
    [/^(\d+) (рік|роки|років)$/, (m) => years(m[1])],
    [/^(\d+) м²$/, (m) => `${m[1]} m²`],
    [/^Кімната заповнена \(максимум (\d+)\)\. Хост може розширити її до (\d+) з преміумом$/, (m) => `The room is full (max ${m[1]}). The host can expand it to ${m[2]} with premium`],
    [/^Кімната заповнена \(максимум (\d+)\)$/, (m) => `The room is full (max ${m[1]})`],
    [/^Потрібно мінімум (\d+) гравці$/, (m) => `At least ${m[1]} players are needed`],
    [/^вийшов (.+) замість (.+)$/, (m) => `${m[1]} left instead of ${m[2]}`],
]

const missing = new Set()

function tr(text) {
    if (typeof text !== 'string' || !CYRILLIC.test(text) || CATEGORY_IDS.has(text)) return text
    const hit = EN.get(text) ?? EN.get(neutralOf(text))
    if (hit !== undefined) return hit
    // «Хірург · стаж 5 років», «Кіт ↔ Страх котів»
    for (const sep of [' · ', ' ↔ ']) if (text.includes(sep)) return text.split(sep).map(tr).join(sep)
    for (const [re, fn] of PATTERNS) {
        const m = re.exec(text)
        if (m) return fn(m)
    }
    if (!missing.has(text) && missing.size < 500) {
        missing.add(text)
        if (process.env.NODE_ENV !== 'production') console.warn('i18n: немає перекладу —', text.slice(0, 120))
    }
    return text
}

// Імена гравців не перекладаємо (хтось може назватись «Лікар»)
const NAME_KEYS = new Set([
    'name', 'playerName', 'eliminatedName', 'targetName', 'voterName', 'survivors', 'roomCode', 'id', 'playerId',
    'hostId', 'category', 'email', 'tabId',
])
const ABILITY_KEYS = new Set(['eliminatedAbility', 'myAbility', 'ability'])
// «Хто»: імʼя гравця або «Бункер», або «Оля і Петро» (конфлікт двох карток)
const trWho = (who) => who.split(' і ').map(w => (w === 'Бункер' ? 'Bunker' : w)).join(' and ')
// «Інгалятор (Оля)» — картка й імʼя того, в кого вона
function trBy(by) {
    const m = /^(.*) \(([^()]*)\)$/.exec(by)
    return m ? `${tr(m[1])} (${trWho(m[2])})` : tr(by)
}

/** Перекладає всі тексти в даних, що йдуть клієнту. Ключі обʼєктів лишаються (крім пояснень hints). */
function trDeep(value, lang, key = '', isAbility = false) {
    if (lang !== 'en' || value == null) return value
    if (typeof value === 'string') {
        if (NAME_KEYS.has(key) && !isAbility) return value
        if (key === 'who') return trWho(value)
        if (key === 'by') return trBy(value)
        return tr(value)
    }
    if (Array.isArray(value)) return value.map(v => trDeep(v, lang, key))
    // Здібність (name/desc/category) — це текст гри, а не імʼя гравця
    const ability = typeof value === 'object' && ('timing' in value || ABILITY_KEYS.has(key))
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
        const out = {}
        for (const [k, v] of Object.entries(value)) {
            // Пояснення ⓘ шукаються за текстом картки — перекладаємо й ключі
            out[key === 'hints' ? tr(k) : k] = trDeep(v, lang, k, ability && ['name', 'category'].includes(k))
        }
        return out
    }
    return value
}

module.exports = { tr, trDeep, cleanLang, LANGS, CATEGORY_IDS, EN, missing }
