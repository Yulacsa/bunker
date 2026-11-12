// Блок голосування: обрати картку гравця вгорі → підтвердити
import { useT } from '../../i18n'
type Props = {
    voteBlocked: boolean
    hasVoted: boolean
    selectedName: string | null
    onConfirm: () => void
    onCancel: () => void
}

export default function VotePanel({ voteBlocked, hasVoted, selectedName, onConfirm, onCancel }: Props) {
    const t = useT()
    return (
        <>
            <h3>{t('ГОЛОСУВАННЯ')}</h3>
            {voteBlocked ? (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--red2)', border: '1px solid var(--red2)', borderRadius: '4px', padding: '10px' }}>
                    {t('✗ Тебе заблоковано — цього раунду ти не голосуєш')}
                </div>
            ) : hasVoted ? (
                <div className="voted-badge">{t('✓ Голос зараховано — чекаємо інших...')}</div>
            ) : selectedName ? (
                <div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>
                        {t('Вигнати:')} <span style={{ color: 'var(--red2)' }}>{selectedName}</span>?
                    </div>
                    <div className="vote-confirm">
                        <button className="btn red" onClick={onConfirm} autoFocus>{t('Підтвердити')}</button>
                        <button className="btn" onClick={onCancel}>{t('Назад')}</button>
                    </div>
                </div>
            ) : (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                    {t('Натисни на картку гравця вгорі, щоб проголосувати')}
                </div>
            )}
        </>
    )
}
