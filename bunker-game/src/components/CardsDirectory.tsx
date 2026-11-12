import { useEffect, useMemo, useState } from 'react'
import { getCardsDirectory } from '../lib/api'
import type { CardsDirectory as Directory } from '../lib/api'
import { CAT_ICON, CAT_LABEL } from '../game/data'
import { useT } from '../i18n'
import { useGameStore } from '../store/gameStore'

// Довідник карток: що взагалі буває в грі і що означають незрозумілі слова. Пошук по всіх категоріях
export default function CardsDirectory({ onClose }: { onClose: () => void }) {
    const [data, setData] = useState<Directory | null>(null)
    const [error, setError] = useState('')
    const [query, setQuery] = useState('')
    const [cat, setCat] = useState('Професія')
    const t = useT()
    const lang = useGameStore(s => s.lang)

    // Довідник — мовою інтерфейсу (сервер перекладає назви й пояснення)
    useEffect(() => {
        getCardsDirectory().then(setData).catch(err => setError(err.message))
    }, [lang])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose])

    const q = query.trim().toLowerCase()
    const list = useMemo(() => {
        if (!data) return []
        const cats = q ? Object.keys(data.categories) : [cat]
        return cats.flatMap(c => data.categories[c].filter(card => !q || card.toLowerCase().includes(q)).map(card => ({ cat: c, card })))
    }, [data, cat, q])

    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="dir-title" onClick={onClose} style={{ zIndex: 210 }}>
            <div className="overlay-inner" style={{ maxWidth: '620px', textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
                <h2 id="dir-title" style={{ fontFamily: 'var(--font-title)', fontSize: '30px', color: 'var(--accent)', marginBottom: '10px' }}>{t('ДОВІДНИК КАРТОК')}</h2>
                <div className="field" style={{ width: '100%' }}>
                <input
                    placeholder={t('Пошук: наприклад, «страх» чи «лікар»')}
                    aria-label={t('Пошук картки')}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    style={{ width: '100%', marginBottom: '10px' }}
                />
                </div>
                {!q && data && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }} role="tablist">
                        {Object.keys(data.categories).map(c => (
                            <button key={c} type="button" role="tab" aria-selected={c === cat} className={`btn sm${c === cat ? '' : ' grey'}`} style={{ width: 'auto' }} onClick={() => setCat(c)}>
                                {CAT_ICON[c]} {t(CAT_LABEL[c])} · {data.categories[c].length}
                            </button>
                        ))}
                    </div>
                )}
                {error && <div style={{ color: 'var(--red2)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{error}</div>}
                {!data && !error && <div style={{ color: 'var(--text3)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{t('Завантаження…')}</div>}
                <div style={{ maxHeight: '50vh', overflowY: 'auto', width: '100%', marginBottom: '12px' }}>
                    {list.map(({ cat: c, card }) => (
                        <div key={c + card} style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                            {q && <span style={{ color: 'var(--text3)' }}>{CAT_ICON[c]} </span>}
                            <span style={{ color: 'var(--text)' }}>{card}</span>
                            {data?.hints[card] && <div style={{ color: 'var(--text3)', fontSize: '12px', marginTop: '2px' }}>ⓘ {data.hints[card]}</div>}
                        </div>
                    ))}
                    {data && list.length === 0 && <div style={{ color: 'var(--text3)', fontFamily: 'var(--font-mono)', fontSize: '13px' }}>{t('Нічого не знайдено')}</div>}
                </div>
                <button className="btn" onClick={onClose}>{t('Закрити')}</button>
            </div>
        </div>
    )
}
