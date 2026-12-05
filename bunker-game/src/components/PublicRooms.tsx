import { useCallback, useEffect, useState } from 'react'
import { getPublicRooms } from '../lib/api'
import type { PublicRoom } from '../lib/api'
import { useT } from '../i18n'

// «Знайти гру»: відкриті кімнати незнайомих людей. Вхід — як за кодом (сервер перевіряє місця)
export default function PublicRooms({ onJoin, onClose }: { onJoin: (code: string) => void; onClose: () => void }) {
    const t = useT()
    const [rooms, setRooms] = useState<PublicRoom[] | null>(null)
    const [error, setError] = useState('')

    const load = useCallback(() => {
        getPublicRooms().then(list => { setRooms(list); setError('') }).catch(err => setError(err.message))
    }, [])

    useEffect(() => {
        const first = setTimeout(load, 0)
        const timer = setInterval(load, 10000) // список сам оновлюється, поки відкритий
        return () => { clearTimeout(first); clearInterval(timer) }
    }, [load])

    return (
        <section className="public-rooms" aria-label={t('Відкриті кімнати')}>
            <div className="public-rooms-head">
                <span className="lobby-label">{t('🌍 Відкриті кімнати')}</span>
                <span style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn sm grey" onClick={load} aria-label={t('Оновити список')}>↻</button>
                    <button type="button" className="btn sm grey" onClick={onClose} aria-label={t('Закрити')}>✕</button>
                </span>
            </div>
            {error && <p role="alert" className="public-rooms-note" style={{ color: 'var(--red2)' }}>{error}</p>}
            {!rooms && !error && <p className="public-rooms-note">{t('Завантаження…')}</p>}
            {rooms && rooms.length === 0 && (
                <p className="public-rooms-note">{t('Зараз відкритих кімнат немає. Створи свою й увімкни в лобі «Публічна кімната» — інші зможуть зайти.')}</p>
            )}
            {rooms && rooms.length > 0 && (
                <ul className="public-rooms-list">
                    {rooms.map(r => (
                        <li key={r.code}>
                            <span className="pr-host">{r.lang === 'en' ? '🇬🇧' : '🇺🇦'} {r.host}</span>
                            <span className="pr-count">{r.players}/{r.max}</span>
                            <button type="button" className="btn sm" onClick={() => onJoin(r.code)}>{t('Увійти')}</button>
                        </li>
                    ))}
                </ul>
            )}
            <p className="public-rooms-note">{t('Тут грають з незнайомими: будь чемним(-ою). Картки 18+ у відкритих кімнатах вимкнено.')}</p>
        </section>
    )
}
