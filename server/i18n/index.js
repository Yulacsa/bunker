const { neutralOf, registerTexts } = require('../gender')

const LANGS = new Set(['uk', 'en'])
const cleanLang = (lang) => (LANGS.has(lang) ? lang : 'uk')

const EN = new Map(Object.entries({ ...require('./en-content.json'), ...require('./en-ui.json') }))
registerTexts([...EN.keys()])

const CATEGORY_IDS = new Set(['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія'])
const CYRILLIC = /[А-Яа-яЄєІіЇїҐґ]/

const years = (n) => `${n} ${Number(n) === 1 ? 'year' : 'years'}`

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

const NAME_KEYS = new Set([
    'name', 'playerName', 'eliminatedName', 'targetName', 'voterName', 'survivors', 'roomCode', 'id', 'playerId',
    'hostId', 'category', 'email', 'tabId',
])
const ABILITY_KEYS = new Set(['eliminatedAbility', 'myAbility', 'ability'])
const trWho = (who) => who.split(' і ').map(w => (w === 'Бункер' ? 'Bunker' : w)).join(' and ')
function trBy(by) {
    const m = /^(.*) \(([^()]*)\)$/.exec(by)
    return m ? `${tr(m[1])} (${trWho(m[2])})` : tr(by)
}

function trDeep(value, lang, key = '', isAbility = false) {
    if (lang !== 'en' || value == null) return value
    if (typeof value === 'string') {
        if (NAME_KEYS.has(key) && !isAbility) return value
        if (key === 'who') return trWho(value)
        if (key === 'by') return trBy(value)
        return tr(value)
    }
    if (Array.isArray(value)) return value.map(v => trDeep(v, lang, key))
    const ability = typeof value === 'object' && ('timing' in value || ABILITY_KEYS.has(key))
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
        const out = {}
        for (const [k, v] of Object.entries(value)) {
            out[key === 'hints' ? tr(k) : k] = trDeep(v, lang, k, ability && ['name', 'category'].includes(k))
        }
        return out
    }
    return value
}

module.exports = { tr, trDeep, cleanLang, LANGS, CATEGORY_IDS, EN, missing }
