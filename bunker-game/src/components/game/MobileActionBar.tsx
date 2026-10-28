import type { ScreenPhase, ReadyStatus } from '../../game/data'

type Props = {
    phase: ScreenPhase
    amReady: boolean
    mustRevealFirst: boolean
    ready: ReadyStatus | null
    hasVoted: boolean
    voteBlocked: boolean
    selectedName: string | null
    onToggleReady: () => void
    onConfirmVote: () => void
}

// Прокрутка до «Мої картки» / блоку голосування
function scrollToActions() {
    document.getElementById('my-actions')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Нижня панель на телефоні: головна дія завжди під пальцем, без гортання сторінки.
// На компʼютері прихована (див. .mobile-bar в index.css)
export default function MobileActionBar(props: Props) {
    const { phase, amReady, mustRevealFirst, ready, hasVoted, voteBlocked, selectedName } = props

    return (
        <nav className="mobile-bar" aria-label="Головні дії">
            <button type="button" className="btn sm grey" onClick={scrollToActions}>
                {phase === 'vote' ? '🗳 Голосування' : '🃏 Мої картки'}
            </button>

            {phase === 'game' && (
                <button
                    type="button"
                    className={`btn ready-main${amReady ? ' on' : ''}`}
                    onClick={mustRevealFirst ? scrollToActions : props.onToggleReady}
                    aria-pressed={amReady}
                >
                    {amReady ? '✓ Готовий' : mustRevealFirst ? 'Відкрий картку' : 'Готовий'}
                    {ready && ` ${ready.readyIds.length}/${ready.needed}`}
                </button>
            )}

            {phase === 'tie' && <span className="mobile-bar-note">Нічия — обери, що далі</span>}

            {phase === 'vote' && (
                voteBlocked || hasVoted ? (
                    <span className="mobile-bar-note">{voteBlocked ? 'Цього раунду ти не голосуєш' : '✓ Голос прийнято'}</span>
                ) : selectedName ? (
                    <button type="button" className="btn red" onClick={props.onConfirmVote}>Вигнати: {selectedName}</button>
                ) : (
                    <span className="mobile-bar-note">Торкнись картки гравця</span>
                )
            )}
        </nav>
    )
}
