import { useGameStore, type Lang } from '../store/gameStore'
import socket from '../lib/socket'

// Перемикач мови інтерфейсу: UA / EN. Сервер дізнається одразу — помилки прийдуть цією мовою
const OPTIONS: { lang: Lang; label: string; title: string }[] = [
    { lang: 'uk', label: 'UA', title: 'Українська' },
    { lang: 'en', label: 'EN', title: 'English' },
]

export default function LanguageSwitcher() {
    const lang = useGameStore(s => s.lang)
    const setLang = useGameStore(s => s.setLang)

    const choose = (next: Lang) => {
        if (next === lang) return
        setLang(next)
        if (socket.connected) socket.emit('SET_LANG', { lang: next })
    }

    return (
        <div className="lang-switch" role="group" aria-label="Мова / Language">
            {OPTIONS.map(o => (
                <button
                    key={o.lang}
                    type="button"
                    className={`lang-btn${o.lang === lang ? ' active' : ''}`}
                    aria-pressed={o.lang === lang}
                    title={o.title}
                    onClick={() => choose(o.lang)}
                >
                    {o.label}
                </button>
            ))}
        </div>
    )
}
