import { useState } from 'react'
import type { CardCategory } from '../../types'
import { CAT_LABEL, noBreak } from '../../game/data'
import CardHint from './CardHint'
import { useT } from '../../i18n'

// Результат «Підглядання» — бачиш лише ти
export function PeekOverlay({ targetName, values, onClose }: { targetName: string; values: Record<string, string>; onClose: () => void }) {
    const t = useT()
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label={t('Підглядання')}>
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)' }}>{t('ПІДГЛЯДАННЯ')}</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '16px' }}>
                    {t('Закриті карти гравця')} <span style={{ color: 'var(--accent)' }}>{targetName}</span> {t('(бачиш лише ти):')}
                </div>
                <div className="elim-cards" style={{ marginBottom: '20px' }}>
                    {Object.entries(values).map(([cat, val]) => (
                        <div key={cat} className="elim-card">
                            <div className="ec-cat">{t(CAT_LABEL[cat] ?? cat)}</div>
                            <div className="ec-val">{noBreak(val)}<CardHint value={val} /></div>
                        </div>
                    ))}
                </div>
                <button className="btn" onClick={onClose} autoFocus>{t('Зрозуміло')}</button>
            </div>
        </div>
    )
}

// «Вето: Перенаправлення» — обрати, хто вийде замість тебе
export function RedirectOverlay({ choices, onChoose }: { choices: { id: string; name: string }[]; onChoose: (id: string) => void }) {
    const t = useT()
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label={t('Вето: перенаправлення')}>
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '32px', color: 'var(--accent)' }}>{t('ВЕТО: ПЕРЕНАПРАВЛЕННЯ')}</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '16px', lineHeight: 1.5 }}>
                    {t('Декілька людей голосували за тебе — кого виключити?')}<br />
                    {t('Є 30 секунд, інакше вибір зробить випадок.')}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {choices.map(p => (
                        <button key={p.id} className="btn red" onClick={() => onChoose(p.id)}>{p.name ?? t('Гравець вийшов')}</button>
                    ))}
                </div>
            </div>
        </div>
    )
}

// «Вето: Перевибори» — тебе виключили, але можна вимагати повторного голосування
export function RevoteOverlay({ closedCategories, onUse, onDecline }: { closedCategories: CardCategory[]; onUse: (cat: CardCategory) => void; onDecline: () => void }) {
    const [choosing, setChoosing] = useState(false)
    const t = useT()
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label={t('Вето: перевибори')}>
            <div className="overlay-inner">
                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '36px', color: 'var(--accent)', marginBottom: '8px' }}>{t('ВЕТО: ПЕРЕВИБОРИ')}</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '20px', lineHeight: 1.6 }}>
                    {t('Тебе виключили, але в тебе є здібність.')}<br />
                    {t('Відкрий одну закриту картку — і почнеться повторне голосування.')}<br />
                    {t('Є 30 секунд, інакше виключення стане остаточним.')}
                </div>
                {!choosing ? (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button className="btn green" onClick={() => setChoosing(true)} autoFocus>{t('Використати здібність')}</button>
                        <button className="btn grey" onClick={onDecline}>{t('Прийняти виключення')}</button>
                    </div>
                ) : (
                    <>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '12px' }}>{t('Яку картку відкрити?')}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {closedCategories.map(cat => (
                                <button key={cat} className="btn sm" onClick={() => onUse(cat)}>{t(CAT_LABEL[cat])}</button>
                            ))}
                        </div>
                        <button className="btn sm grey" style={{ marginTop: '12px' }} onClick={() => setChoosing(false)}>{t('Назад')}</button>
                    </>
                )}
            </div>
        </div>
    )
}
