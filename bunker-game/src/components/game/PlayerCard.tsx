import type { KeyboardEvent, ReactNode } from 'react'
import type { Player, CardCategory } from '../../types'
import { CATEGORIES, CAT_LABEL } from '../../game/data'
import type { CardValues } from '../../game/data'

type Props = {
    player: Player
    isMe: boolean
    revealed: CardValues
    // Голосування: чи можна обрати цього гравця, чи він поза звуженим списком
    voteMode: 'target' | 'excluded' | 'none'
    // Обраний мною (ще не підтверджено) або мій підтверджений голос
    choice: 'selected' | 'voted' | null
    isReady: boolean
    justRevealedCategory: CardCategory | null
    onSelect: () => void
    // Додаткові елементи під іменем (нотатки, реакції)
    extra?: ReactNode
}

// Картка гравця за столом: відкриті картки, стан (готовий / офлайн / мій вибір)
export default function PlayerCard({ player, isMe, revealed, voteMode, choice, isReady, justRevealedCategory, onSelect, extra }: Props) {
    const clickable = voteMode === 'target'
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
            aria-label={clickable ? `Голосувати проти: ${player.name}` : undefined}
        >
            <div className="pc-name">
                <span>{player.name}{player.isHost ? ' 👑' : ''}</span>
                <span style={{ display: 'flex', gap: '4px' }}>
                    {isMe && <span className="pc-you">ТИ</span>}
                    {!player.alive && <span style={{ color: 'var(--red2)', fontSize: '12px' }}>✗ поза грою</span>}
                </span>
            </div>

            {/* Стан гравця — не лише кольором, а й текстом */}
            {player.alive && (isReady || player.connected === false || choice || voteMode === 'target') && (
                <div className="pc-badges">
                    {isReady && <span className="pc-badge ready">✓ готовий</span>}
                    {player.connected === false && <span className="pc-badge offline">офлайн</span>}
                    {choice && <span className="pc-badge choice">🎯 {choice === 'voted' ? 'твій голос' : 'твій вибір'}</span>}
                    {voteMode === 'target' && !choice && <span className="pc-badge">можна обрати</span>}
                </div>
            )}

            {extra}

            <div className="trait-list">
                {CATEGORIES.map(cat => {
                    const value = revealed[cat]
                    const fresh = justRevealedCategory === cat
                    return (
                        <div key={cat} className={`trait${fresh ? ' just-revealed' : ''}`}>
                            <span className="trait-cat">{CAT_LABEL[cat]}</span>
                            <span className={`trait-val ${value ? 'revealed' : ''}`}>
                                {value ?? '???'}
                            </span>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
