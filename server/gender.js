// Рід у текстах карток: гравець обирає «він / вона / нейтрально».
// Колоди пишемо нейтрально з дужками («Пережив(-ла)», «Сліпий(-а)»), а гравцеві показуємо природно:
// «Пережив» / «Пережила». 'n' (нейтрально) лишає дужки як є.
// Назад до нейтральної форми (для тегів, загроз, пояснень) — neutralOf()

const GENDERS = new Set(['m', 'f', 'n'])
const cleanGender = (g) => (GENDERS.has(g) ? g : 'n')

// Жіноча форма слова з дужками: основа + суфікс у дужках
function feminine(stem, suffix) {
    switch (suffix) {
        case '-ла':
            if (/шов$/.test(stem)) return stem.replace(/шов$/, 'шла') // вийшов → вийшла
            if (/вів$/.test(stem)) return stem.replace(/вів$/, 'вела') // провів → провела
            if (/тік$/.test(stem)) return stem.replace(/тік$/, 'текла') // утік → утекла
            if (/в$/.test(stem)) return stem.slice(0, -1) + 'ла' //      пережив → пережила
            return stem + 'ла' //                                          спас → спасла
        case '-лась': return stem.replace(/вся$/, 'лась') //            вчився → вчилась
        case '-а':
            if (stem === 'самоук') return 'самоучка'
            if (stem === 'Самоук') return 'Самоучка'
            if (/ий$/.test(stem)) return stem.slice(0, -2) + 'а' //      сліпий → сліпа
            return stem + 'а' //                                            сам → сама
        case 'а': return stem + 'а' //                                      кум → кума
        case '-я': return stem.replace(/ній$/, 'ня') //                    колишній → колишня
        case '-на': return stem.replace(/ен$/, 'на') //                    винен → винна
        case '-ка': return stem + 'ка' //                                   інженер → інженерка
        case '-ця': return /к$/.test(stem) ? stem.slice(0, -1) + 'ця' : stem + 'ця' // провідник → провідниця
        case '-чка': return stem.slice(0, -1) + 'чка' //                   маніяк → маніячка
        case '-чиня': return stem.replace(/ець$/, 'чиня') //               продавець → продавчиня
        case '-иня': return stem + 'иня' //                                 хірург → хірургиня
        case '-ою': return stem.replace(/им$/, 'ою') //                     обраним → обраною
        default: return null
    }
}
// Займенники: «його(її)» → він: «його», вона: «її»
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

// Зворотна таблиця: «Пережила катастрофу» → «Пережив(-ла) катастрофу». Будується з усіх текстів гри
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
// Нейтральна форма тексту картки (і частини зі стажем «Хірургиня · стажувалась за кордоном»)
function neutralOf(text) {
    if (typeof text !== 'string') return text
    return text.split(' · ').map(part => NEUTRAL.get(part) ?? part).join(' · ')
}
// Картка переходить до іншого гравця (обмін) — переписуємо під його рід
const regender = (text, gender) => genderize(neutralOf(text), gender)

module.exports = { GENDERS, cleanGender, genderize, registerTexts, neutralOf, regender }
