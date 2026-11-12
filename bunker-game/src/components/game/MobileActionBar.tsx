import type { ScreenPhase, ReadyStatus } from '../../game/data'
import { useT } from '../../i18n'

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
    const t = useT()

    return (
        <nav className="mobile-bar" aria-label={t('Головні дії')}>
            <button type="button" className="btn sm grey" onClick={scrollToActions}>
                {phase === 'vote' ? t('🗳 Голосування') : t('🃏 Мої картки')}
            </button>

            {phase === 'game' && (
                <button
                    type="button"
                    className={`btn ready-main${amReady ? ' on' : ''}`}
                    onClick={mustRevealFirst ? scrollToActions : props.onToggleReady}
                    aria-pressed={amReady}
                >
                    {amReady ? t('✓ Готовий') : mustRevealFirst ? t('Відкрий картку') : t('Готовий')}
                    {ready && ` ${ready.readyIds.length}/${ready.needed}`}
                </button>
            )}

            {phase === 'tie' && <span className="mobile-bar-note">{t('Нічия — обери, що далі')}</span>}

            {phase === 'vote' && (
                voteBlocked || hasVoted ? (
                    <span className="mobile-bar-note">{voteBlocked ? t('Цього раунду ти не голосуєш') : t('✓ Голос прийнято')}</span>
                ) : selectedName ? (
                    <button type="button" className="btn red" onClick={props.onConfirmVote}>{t('Вигнати:')} {selectedName}</button>
                ) : (
                    <span className="mobile-bar-note">{t('Торкнись картки гравця')}</span>
                )
            )}
        </nav>
    )
}
