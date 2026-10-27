// Блок голосування: обрати картку гравця вгорі → підтвердити
type Props = {
    voteBlocked: boolean
    hasVoted: boolean
    selectedName: string | null
    onConfirm: () => void
    onCancel: () => void
}

export default function VotePanel({ voteBlocked, hasVoted, selectedName, onConfirm, onCancel }: Props) {
    return (
        <>
            <h3>ГОЛОСУВАННЯ</h3>
            {voteBlocked ? (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--red2)', border: '1px solid var(--red2)', borderRadius: '4px', padding: '10px' }}>
                    ✗ Тебе заблоковано — цього раунду ти не голосуєш
                </div>
            ) : hasVoted ? (
                <div className="voted-badge">✓ Голос зараховано — чекаємо інших...</div>
            ) : selectedName ? (
                <div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>
                        Вигнати: <span style={{ color: 'var(--red2)' }}>{selectedName}</span>?
                    </div>
                    <div className="vote-confirm">
                        <button className="btn red" onClick={onConfirm} autoFocus>Підтвердити</button>
                        <button className="btn" onClick={onCancel}>Назад</button>
                    </div>
                </div>
            ) : (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                    Натисни на картку гравця вгорі, щоб проголосувати
                </div>
            )}
        </>
    )
}
