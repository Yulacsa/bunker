import type { KeyboardEvent, ReactNode } from 'react'
import type { Player, CardCategory } from '../../types'
import { CATEGORIES, CAT_ICON, CAT_LABEL, catStyle, noBreak } from '../../game/data'
import type { CardValues } from '../../game/data'
import CardHint from './CardHint'
import { useT } from '../../i18n'

type Props = {
    player: Player
    isMe: boolean
    revealed: CardValues
    // Підглянуте здібністю: для інших закрите, бачу лише я
    peeked: CardValues
    // Голосування: чи можна обрати цього гравця, чи він поза звуженим списком
    voteMode: 'target' | 'excluded' | 'none'
    // Обраний мною (ще не підтверджено) або мій підтверджений голос
    choice: 'selected' | 'voted' | null
    isReady: boolean
    // Гра чекає на цього гравця: ще не відкрив картку або не проголосував
    isWaiting: boolean
    justRevealedCategory: CardCategory | null
    onSelect: () => void
    // Додаткові елементи під іменем (мої позначки)
    extra?: ReactNode
}

// Картка гравця за столом: відкриті картки, стан (готовий / офлайн / мій вибір)
export default function PlayerCard({ player, isMe, revealed, peeked, voteMode, choice, isReady, isWaiting, justRevealedCategory, onSelect, extra }: Props) {
    const clickable = voteMode === 'target'
    const t = useT()
    const closedCats = CATEGORIES.filter(cat => !revealed[cat] && !peeked[cat])
    const peekedCats = CATEGORIES.filter(cat => !revealed[cat] && peeked[cat])
    const closedCount = closedCats.length
    const className = [
        'player-card',
        !player.alive ? 'eliminated' : '',
        isMe ? 'me' : '',
        clickable ? 'vote-target clickable' : '',
        voteMode === 'excluded' ? 'vote-excluded' : '',
        choice ? 'vote-selected' : '',
    ].join(' ')

    // З клавіатури: Tab до картки, Enter або пробіл — обрати
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (clickable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onSelect()
        }
    }

    return (
        <div
            className={className}
            onClick={clickable ? onSelect : undefined}
            onKeyDown={onKeyDown}
            role={clickable ? 'button' : undefined}
            tabIndex={clickable ? 0 : undefined}
            aria-pressed={clickable ? choice === 'selected' : undefined}
            aria-label={clickable ? t('Голосувати проти: {name}', { name: player.name }) : undefined}
        >
            <div className="pc-name">
                <span>{player.name}{player.isHost ? ' 👑' : ''}</span>
                <span style={{ display: 'flex', gap: '4px' }}>
                    {isMe && <span className="pc-you">{t('ТИ')}</span>}
                    {!player.alive && <span style={{ color: 'var(--red2)', fontSize: '12px' }}>{t('✗ поза грою')}</span>}
                </span>
            </div>

            {/* Стан гравця — не лише кольором, а й текстом. Рядок є завжди, щоб картки не стрибали в розмірі */}
            {player.alive && (
                <div className="pc-badges">
                    {isReady && <span className="pc-badge ready">{t('✓ готовий')}</span>}
                    {player.connected === false && <span className="pc-badge offline">{t('офлайн')}</span>}
                    {choice && <span className="pc-badge choice">🎯 {choice === 'voted' ? t('твій голос') : t('твій вибір')}</span>}
                    {voteMode === 'target' && !choice && <span className="pc-badge">{t('можна обрати')}</span>}
                    {isWaiting && voteMode === 'none' && player.connected !== false && <span className="pc-badge">{t('⏳ чекаємо')}</span>}
                </div>
            )}

            {extra}

            {/* Лише відкриті картки — закриті згортаємо в один рядок, щоб 7 категорій влізли на телефон */}
            <div className="trait-list">
                {CATEGORIES.filter(cat => revealed[cat]).map(cat => {
                    const value = revealed[cat]
                    const fresh = justRevealedCategory === cat
                    return (
                        <div key={cat} className={`trait cat-colored${fresh ? ' just-revealed' : ''}`} style={catStyle(cat)}>
                            <span className="trait-cat" title={t(CAT_LABEL[cat])}>
                                <span aria-hidden="true">{CAT_ICON[cat]}</span>
                                <span className="trait-cat-label"> {t(CAT_LABEL[cat])}</span>
                            </span>
                            <span className={`trait-val revealed${value?.startsWith('★') ? ' legendary' : ''}`}>
                                {noBreak(value)}
                                <CardHint value={value} />
                            </span>
                        </div>
                    )
                })}
                {peekedCats.map(cat => (
                    <div key={cat} className="trait peeked cat-colored" style={catStyle(cat)}>
                        <span className="trait-cat" title={t(CAT_LABEL[cat])}>
                            <span aria-hidden="true">{CAT_ICON[cat]}</span>
                            <span className="trait-cat-label"> {t(CAT_LABEL[cat])}</span>
                        </span>
                        <span className="trait-val">
                            {noBreak(peeked[cat])}
                            <CardHint value={peeked[cat]} />
                            <span className="peeked-note">{t('👁 бачиш лише ти')}</span>
                        </span>
                    </div>
                ))}
                {closedCount > 0 && (
                    <div className="trait trait-closed" title={closedCats.map(c => t(CAT_LABEL[c])).join(', ')}>
                        {t(closedCount === 1 ? '🔒 ще {n} закрита' : closedCount <= 4 ? '🔒 ще {n} закриті' : '🔒 ще {n} закритих', { n: closedCount })}
                    </div>
                )}
            </div>
        </div>
    )
}
