const GENDERS = new Set(['m', 'f', 'n'])
const cleanGender = (g) => (GENDERS.has(g) ? g : 'n')

function feminine(stem, suffix) {
    switch (suffix) {
        case '-ла':
            if (/шов$/.test(stem)) return stem.replace(/шов$/, 'шла')
            if (/вів$/.test(stem)) return stem.replace(/вів$/, 'вела')
            if (/тік$/.test(stem)) return stem.replace(/тік$/, 'текла')
            if (/в$/.test(stem)) return stem.slice(0, -1) + 'ла'
            return stem + 'ла'
        case '-лась': return stem.replace(/вся$/, 'лась')
        case '-а':
            if (stem === 'самоук') return 'самоучка'
            if (stem === 'Самоук') return 'Самоучка'
            if (/ий$/.test(stem)) return stem.slice(0, -2) + 'а'
            return stem + 'а'
        case 'а': return stem + 'а'
        case '-я': return stem.replace(/ній$/, 'ня')
        case '-на': return stem.replace(/ен$/, 'на')
        case '-ка': return stem + 'ка'
        case '-ця': return /к$/.test(stem) ? stem.slice(0, -1) + 'ця' : stem + 'ця'
        case '-чка': return stem.slice(0, -1) + 'чка'
        case '-чиня': return stem.replace(/ець$/, 'чиня')
        case '-иня': return stem + 'иня'
        case '-ою': return stem.replace(/им$/, 'ою')
        default: return null
    }
}
const PRONOUNS = { 'його(її)': ['його', 'її'], 'йому(їй)': ['йому', 'їй'], 'нього(неї)': ['нього', 'неї'], 'ньому(-ній)': ['ньому', 'ній'] }

const WORD_WITH_SUFFIX = /([А-ЯІЇЄҐа-яіїєґʼ'-]+)\((-?[а-яіїєґʼ]+)\)/g

function genderize(text, gender) {
    const g = cleanGender(gender)
    if (g === 'n' || typeof text !== 'string') return text
    let out = text
    for (const [pair, [m, f]] of Object.entries(PRONOUNS)) out = out.split(pair).join(g === 'm' ? m : f)
    out = out.replace(/Медбрат \/ медсестра/g, g === 'm' ? 'Медбрат' : 'Медсестра')
    out = out.replace(WORD_WITH_SUFFIX, (whole, stem, suffix) => {
        if (g === 'm') return stem
        const fem = feminine(stem, suffix)
        return fem ?? whole
    })
    return out
}

const NEUTRAL = new Map()
function registerTexts(texts) {
    for (const t of texts) {
        if (typeof t !== 'string') continue
        for (const g of ['m', 'f']) {
            const form = genderize(t, g)
            if (form !== t) NEUTRAL.set(form, t)
        }
    }
}
function neutralOf(text) {
    if (typeof text !== 'string') return text
    return text.split(' · ').map(part => NEUTRAL.get(part) ?? part).join(' · ')
}
const regender = (text, gender) => genderize(neutralOf(text), gender)

module.exports = { GENDERS, cleanGender, genderize, registerTexts, neutralOf, regender }
