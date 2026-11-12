import { useEffect, useState } from 'react'
import CardsDirectory from './CardsDirectory'
import { useT } from '../i18n'
import { SUPPORT_URL } from '../lib/links'

// Короткі правила гри (переклад кожного рядка — у i18n/en.json). Тексти — масивом, щоб легко правити разом зі змінами правил на сервері
const SECTIONS: { title: string; lines: string[] }[] = [
    {
        title: '🎯 Мета',
        lines: [
            'Сталася катастрофа. Місць у бункері вистачить лише третині гравців.',
            'Переконай інших, що саме ти потрібен(-на) для виживання, — і голосуйте, кого не брати.',
        ],
    },
    {
        title: '🃏 Твої картки',
        lines: [
            'У кожного 8 карток: Вік, Професія, Здоровʼя, Хобі, Багаж, Знання, Характер, Фобія. Професію видно одразу, решта — таємниця.',
            'У кожного є і сильні, і слабкі картки. Незрозуміле слово? Натисни ⓘ біля картки або відкрий «Довідник карток».',
            'Як писати картки про тебе — «Пережив», «Пережила» чи «Пережив(-ла)» — обираєш на головній або в лобі.',
            'Іноді трапляється легендарна картка ★ — рідкісна й двосічна: сильний плюс разом із помітним мінусом.',
            'Карти можна прикрашати словами, але не можна показувати чужим те, що ти ще не відкрив(-ла).',
        ],
    },
    {
        title: '🔁 Раунд',
        lines: [
            'Кожен відкриває 1–2 картки (у маленьких іграх — 2, у великих — 1).',
            'Обговорюйте скільки завгодно — часу ніхто не обмежує.',
            'Відкрив(-ла) картку → натисни «Готовий». Коли готова більшість живих, починається голосування.',
        ],
    },
    {
        title: '🗳 Голосування',
        lines: [
            'Натисни на картку гравця, якого хочеш вигнати, і підтверди. Хто набрав найбільше голосів — вибуває, його картки відкриваються всім.',
            'Нічия → усі разом обирають: переголосувати між кандидатами, пропустити раунд (лише раз за гру) або кинути жереб. Вирішує більшість, а якщо порівну — переголосування.',
        ],
    },
    {
        title: '🏚 Бункер і загроза',
        lines: [
            'Картка бункера (площа, запаси, приміщення) — головний аргумент: лікар цінніший, якщо немає медпункту.',
            'У бункера є особливість — вона теж може стати аргументом «за» чи «проти».',
            'На середині гри відкривається загроза в бункері — новий привід для суперечок.',
            'Наприкінці гра порахує, хто з тих, хто вижив, допоможе із загрозою, а хто завадить (фобії теж рахуються), і оцінить шанси.',
        ],
    },
    {
        title: '📻 Зовнішній світ',
        lines: [
            'Посеред гри приходять звістки ззовні. Може, там є інші люди, а може, це луна чи пастка — правду покаже фінал.',
            'Радист, рація, карта, знання мов раптом стають важливими: кого брати, щоб шукати інших?',
        ],
    },
    {
        title: '🃏 Як грати слабкою карткою',
        lines: [
            'Шукай, де мінус стає плюсом: «Нічний спосіб життя» — хтось має чергувати вночі.',
            'Обʼєднуйся: твій «Генератор без пального» оживе з чужою «Каністрою пального».',
            'Атакуй чужі слабкості — але памʼятай, що в кожного вони є. Обговорюєте персонажів, а не гравців.',
        ],
    },
    {
        title: '★ Здібності (режим преміум-кімнати)',
        lines: [
            'Кільком гравцям дістається таємна спецкарта: підглянути, відкрити чужу картку, обміняти, захиститись від голосів тощо.',
            'Деякі здібності видно всім одразу, таємні — розкриваються після раунду.',
            'Застосувати здібність можна лише під час обговорення — коли почалось голосування, вже пізно (крім «Вето: Перевибори», що спрацьовує саме).',
        ],
    },
    {
        title: '🟢 Позначки',
        lines: [
            'На картці гравця можна поставити позначку: 🟢 потрібен у бункері, 🟡 сумнів, 🔴 не потрібен. Її бачиш лише ти.',
        ],
    },
]

export default function RulesModal({ onClose }: { onClose: () => void }) {
    const [showDirectory, setShowDirectory] = useState(false)
    const t = useT()
    // Escape закриває вікно (але спершу — довідник, якщо він відкритий)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !showDirectory) onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose, showDirectory])

    if (showDirectory) return <CardsDirectory onClose={() => setShowDirectory(false)} />

    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={onClose}>
            <div className="overlay-inner" style={{ maxWidth: '560px', textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
                <h2 id="rules-title" style={{ fontFamily: 'var(--font-title)', fontSize: '32px', color: 'var(--accent)', marginBottom: '14px' }}>{t('ЯК ГРАТИ')}</h2>
                {SECTIONS.map(section => (
                    <section key={section.title} style={{ marginBottom: '14px', width: '100%' }}>
                        <h3 style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '6px' }}>{t(section.title)}</h3>
                        {section.lines.map((text, i) => (
                            <p key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', lineHeight: 1.55, marginBottom: '4px' }}>{t(text)}</p>
                        ))}
                    </section>
                ))}
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', width: '100%' }}>
                    <button className="btn grey" onClick={() => setShowDirectory(true)}>{t('📖 Довідник карток')}</button>
                    <a className="btn grey" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>{t('🆘 Підтримка')}</a>
                    <button className="btn" onClick={onClose}>{t('Зрозуміло')}</button>
                </div>
            </div>
        </div>
    )
}

// Кнопка «?» — відкриває правила будь-де
export function RulesButton({ onClick }: { onClick: () => void }) {
    const t = useT()
    return (
        <button type="button" className="btn sm grey" onClick={onClick} aria-label={t('Як грати — правила')} title={t('Як грати')}>
            ?
        </button>
    )
}
