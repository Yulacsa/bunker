import { useEffect } from 'react'

// Короткі правила гри. Тексти — масивом, щоб легко правити разом зі змінами правил на сервері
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
            'У кожного 6 карток: Вік, Професія, Здоровʼя, Хобі, Багаж, Факт. Професію видно одразу, решта — таємниця.',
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
            'Нічия → повторне голосування лише між кандидатами. Друга нічия: залежно від налаштувань хоста — жереб або ніхто не вибуває.',
        ],
    },
    {
        title: '🏚 Бункер і загроза',
        lines: [
            'Картка бункера (площа, запаси, приміщення) — головний аргумент: лікар цінніший, якщо немає медпункту.',
            'На середині гри відкривається загроза в бункері і що з нею допоможе — це новий аргумент у суперечках.',
            'Наприкінці гра порахує, чи є в тих, хто вижив (і в самому бункері), те, що потрібно, і оцінить шанси.',
        ],
    },
    {
        title: '★ Здібності (режим преміум-кімнати)',
        lines: [
            'Кільком гравцям дістається таємна спецкарта: підглянути, відкрити чужу картку, обміняти, захиститись від голосів тощо.',
            'Деякі здібності видно всім одразу, таємні — розкриваються після раунду.',
        ],
    },
    {
        title: '✎ Нотатки й реакції',
        lines: [
            'На картці гравця можна поставити позначку 🟢 / 🟡 / 🔴 і записати нотатку — це бачиш лише ти.',
            '☺ — швидка реакція емодзі, її бачать усі.',
        ],
    },
]

export default function RulesModal({ onClose }: { onClose: () => void }) {
    // Escape закриває вікно
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose])

    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={onClose}>
            <div className="overlay-inner" style={{ maxWidth: '560px', textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
                <h2 id="rules-title" style={{ fontFamily: 'var(--font-title)', fontSize: '32px', color: 'var(--accent)', marginBottom: '14px' }}>ЯК ГРАТИ</h2>
                {SECTIONS.map(section => (
                    <section key={section.title} style={{ marginBottom: '14px', width: '100%' }}>
                        <h3 style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '6px' }}>{section.title}</h3>
                        {section.lines.map((text, i) => (
                            <p key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', lineHeight: 1.55, marginBottom: '4px' }}>{text}</p>
                        ))}
                    </section>
                ))}
                <button className="btn" onClick={onClose}>Зрозуміло</button>
            </div>
        </div>
    )
}

// Кнопка «?» — відкриває правила будь-де
export function RulesButton({ onClick }: { onClick: () => void }) {
    return (
        <button type="button" className="btn sm grey" onClick={onClick} aria-label="Як грати — правила" title="Як грати">
            ?
        </button>
    )
}
