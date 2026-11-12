import type { TieChoice, TieDecision } from '../../game/data'
import { useT } from '../../i18n'

const OPTIONS: Record<TieChoice, { label: string; hint: string }> = {
    revote: { label: '🔁 Переголосувати', hint: 'Ще раз голосуємо, але лише між кандидатами' },
    skip: { label: '⏭ Пропустити раунд', hint: 'Ніхто не вибуває, відкриваємо далі. Можна лише раз за гру' },
    lottery: { label: '🎲 Жереб', hint: 'Випадково вибуває один із кандидатів' },
}

type Props = {
    decision: TieDecision
    canChoose: boolean
    onChoose: (choice: TieChoice) => void
}

// Нічия: всі живі обирають, що робити далі. Вирішує більшість (або найпопулярніше, коли обрали всі)
export default function TieDecisionPanel({ decision, canChoose, onChoose }: Props) {
    const chosen = Object.values(decision.counts).reduce((a, b) => a + b, 0)
    const t = useT()
    return (
        <section aria-label={t('Що робимо з нічиєю')} style={{ border: '1px solid var(--accent)', borderRadius: '6px', padding: '14px 16px', marginBottom: '16px', background: 'var(--surface)' }}>
            <div style={{ fontFamily: 'var(--font-title)', fontSize: '22px', color: 'var(--accent)', letterSpacing: '0.05em', marginBottom: '4px' }}>{t('НІЧИЯ — ЩО РОБИМО?')}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>
                {t('Кандидати:')} <span style={{ color: 'var(--accent)' }}>{decision.candidates.map(c => c.name).join(', ')}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
                {decision.options.map(option => {
                    const mine = decision.myChoice === option
                    return (
                        <button
                            key={option}
                            type="button"
                            className={`tie-option${mine ? ' mine' : ''}`}
                            disabled={!canChoose}
                            aria-pressed={mine}
                            onClick={() => onChoose(option)}
                        >
                            <span className="tie-option-title">
                                {t(OPTIONS[option].label)}
                                <span className="tie-option-count">{decision.counts[option] ?? 0}</span>
                            </span>
                            <span className="tie-option-hint">{t(OPTIONS[option].hint)}</span>
                        </button>
                    )
                })}
            </div>
            <div role="status" style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', marginTop: '10px' }}>
                {t('Обрали {n} з {total}. Вирішує більшість; якщо порівну — переголосування.', { n: chosen, total: decision.total })}
                {canChoose && decision.myChoice && ' ' + t('Можна передумати, поки рішення не ухвалене.')}
            </div>
        </section>
    )
}
