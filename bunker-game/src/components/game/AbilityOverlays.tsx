import { useState } from 'react'
import type { CardCategory } from '../../types'
import { CAT_LABEL } from '../../game/data'

// Результат «Підглядання» — бачиш лише ти
export function PeekOverlay({ targetName, values, onClose }: { targetName: string; values: Record<string, string>; onClose: () => void }) {
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label="Підглядання">
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)' }}>ПІДГЛЯДАННЯ</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '16px' }}>
                    Закриті карти гравця <span style={{ color: 'var(--accent)' }}>{targetName}</span> (бачиш лише ти):
                </div>
                <div className="elim-cards" style={{ marginBottom: '20px' }}>
                    {Object.entries(values).map(([cat, val]) => (
                        <div key={cat} className="elim-card">
                            <div className="ec-cat">{CAT_LABEL[cat] ?? cat}</div>
                            <div className="ec-val">{val}</div>
                        </div>
                    ))}
                </div>
                <button className="btn" onClick={onClose} autoFocus>Зрозуміло</button>
            </div>
        </div>
    )
}

// «Вето: Перенаправлення» — обрати, хто вийде замість тебе
export function RedirectOverlay({ choices, onChoose }: { choices: { id: string; name: string }[]; onChoose: (id: string) => void }) {
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label="Вето: перенаправлення">
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '32px', color: 'var(--accent)' }}>ВЕТО: ПЕРЕНАПРАВЛЕННЯ</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '16px', lineHeight: 1.5 }}>
                    Декілька людей голосували за тебе — кого виключити?<br />
                    Є 30 секунд, інакше вибір зробить випадок.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {choices.map(p => (
                        <button key={p.id} className="btn red" onClick={() => onChoose(p.id)}>{p.name ?? 'Гравець вийшов'}</button>
                    ))}
                </div>
            </div>
        </div>
    )
}

// «Вето: Перевибори» — тебе виключили, але можна вимагати повторного голосування
export function RevoteOverlay({ closedCategories, onUse, onDecline }: { closedCategories: CardCategory[]; onUse: (cat: CardCategory) => void; onDecline: () => void }) {
    const [choosing, setChoosing] = useState(false)
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label="Вето: перевибори">
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '36px', color: 'var(--accent)', marginBottom: '8px' }}>ВЕТО: ПЕРЕВИБОРИ</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '20px', lineHeight: 1.6 }}>
                    Тебе виключили, але в тебе є здібність.<br />
                    Відкрий одну закриту карту — і почнеться повторне голосування.<br />
                    Є 30 секунд, інакше виключення стане остаточним.
                </div>
                {!choosing ? (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button className="btn green" onClick={() => setChoosing(true)} autoFocus>Використати здібність</button>
                        <button className="btn grey" onClick={onDecline}>Прийняти виключення</button>
                    </div>
                ) : (
                    <>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '12px' }}>Яку карту відкрити?</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {closedCategories.map(cat => (
                                <button key={cat} className="btn sm" onClick={() => onUse(cat)}>{CAT_LABEL[cat]}</button>
                            ))}
                        </div>
                        <button className="btn sm grey" style={{ marginTop: '12px' }} onClick={() => setChoosing(false)}>Назад</button>
                    </>
                )}
            </div>
        </div>
    )
}
