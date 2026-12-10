import { useState } from 'react'
import type { CardCategory } from '../../types'
import { CATEGORIES, CAT_ICON, CAT_LABEL, catStyle, noBreak, useCardHint } from '../../game/data'
import type { CardValues } from '../../game/data'
import CardHint, { HintButton } from './CardHint'
import { useT } from '../../i18n'

type Props = {
    myCards: CardValues
    myRevealed: CardValues
    canRevealMore: boolean
    isBlockedReveal: boolean
    revealsThisRound: number
    maxRevealsThisRound: number
    onReveal: (category: CardCategory) => void
}

type MyCardProps = {
    category: CardCategory
    value: string | undefined
    isOpen: boolean
    canRevealMore: boolean
    isBlockedReveal: boolean
    onSelect: () => void
}

// Одна моя картка. ⓘ лежить поруч із кнопкою картки, а не в ній: кнопка в кнопці не працює
function MyCard({ category, value, isOpen, canRevealMore, isBlockedReveal, onSelect }: MyCardProps) {
    const [hintOpen, setHintOpen] = useState(false)
    const hint = useCardHint(value)
    const t = useT()
    const canClick = !isOpen && canRevealMore
    return (
        <div className="my-card-wrap">
            {/* Справжня кнопка: працює з клавіатури й екранним читачем */}
            <button
                type="button"
                className={`my-card-item cat-colored ${isOpen ? 'open' : ''}`}
                onClick={onSelect}
                disabled={!canClick}
                aria-label={`${t(CAT_LABEL[category])}: ${value ?? '?'}${isOpen ? ' ' + t('(відкрита)') : ''}`}
                style={{ ...catStyle(category), cursor: canClick ? 'pointer' : 'default', opacity: !canRevealMore && !isOpen ? 0.6 : 1 }}
            >
                <div className="mci-cat">{CAT_ICON[category]} {t(CAT_LABEL[category])}</div>
                <div className={`mci-val${value?.startsWith('★') ? ' legendary' : ''}`}>{noBreak(value) ?? '?'}</div>
                {hint && hintOpen && <div className="card-hint" role="note">{hint}</div>}
                <div className={`mci-status ${isOpen ? 'open' : ''}`}>
                    {isOpen ? t('✓ відкрита') : isBlockedReveal ? t('відкриття заблоковано') : !canRevealMore ? t('ліміт цього раунду') : t('натисни, щоб відкрити')}
                </div>
            </button>
            {hint && value && <HintButton value={value} open={hintOpen} onToggle={() => setHintOpen(v => !v)} />}
        </div>
    )
}

// «Мої картки»: обрати закриту картку → підтвердити → вона відкривається всім
export default function MyCardsPanel({ myCards, myRevealed, canRevealMore, isBlockedReveal, revealsThisRound, maxRevealsThisRound, onReveal }: Props) {
    const [selected, setSelected] = useState<CardCategory | null>(null)
    const t = useT()

    return (
        <>
            <h3>{t('МОЇ КАРТКИ')}</h3>

            {isBlockedReveal && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--red2)', marginBottom: '8px' }}>
                    {t('✗ Цього раунду ти не можеш відкривати картки (заблоковано)')}
                </div>
            )}

            {canRevealMore && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', marginBottom: '8px' }}>
                    {revealsThisRound === 0
                        ? (maxRevealsThisRound === 2 ? t('★ Цього раунду відкрий 1–2 картки — після цього можна натиснути «Готовий»') : t('★ Цього раунду відкрий 1 картку — після цього можна натиснути «Готовий»'))
                        : t('★ Можна відкрити ще одну картку')}
                </div>
            )}

            {selected ? (
                <div>
                    <div style={{ background: 'var(--surface2)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '16px', maxWidth: '280px', marginBottom: '16px' }}>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase', marginBottom: '4px' }}>
                            {CAT_ICON[selected]} {t(CAT_LABEL[selected])}
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--accent)' }}>
                            {noBreak(myCards[selected])}
                            <CardHint value={myCards[selected]} />
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginTop: '8px' }}>
                            {t('Показати всім гравцям?')}
                        </div>
                    </div>
                    <div className="action-row">
                        <button className="btn green" onClick={() => { onReveal(selected); setSelected(null) }} autoFocus>
                            {t('OK — Відкрити')}
                        </button>
                        <button className="btn" onClick={() => setSelected(null)}>{t('Назад')}</button>
                    </div>
                </div>
            ) : (
                <div className="my-cards">
                    {CATEGORIES.map(cat => (
                        <MyCard
                            key={cat}
                            category={cat}
                            value={myCards[cat]}
                            isOpen={!!myRevealed[cat]}
                            canRevealMore={canRevealMore}
                            isBlockedReveal={isBlockedReveal}
                            onSelect={() => setSelected(cat)}
                        />
                    ))}
                </div>
            )}
        </>
    )
}
