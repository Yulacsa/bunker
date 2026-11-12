import type { MouseEvent, KeyboardEvent } from 'react'
import { MARKS } from '../../game/notes'
import type { NoteMark } from '../../game/notes'
import { useT } from '../../i18n'

type Props = {
    mark: NoteMark
    onMarkChange: (mark: NoteMark) => void
}

// Не даємо кліку по кнопках «провалитись» у картку (там вибір для голосування)
const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation()

const smallBtn = {
    background: 'none', border: '1px solid var(--border2)', borderRadius: '4px', cursor: 'pointer',
    minWidth: '32px', minHeight: '32px', fontSize: '14px', color: 'var(--text2)', padding: '0 6px',
} as const

// Під іменем гравця: моя позначка, наскільки він(вона) потрібен(-на) у бункері — бачу лише я
export default function PlayerExtras({ mark, onMarkChange }: Props) {
    const t = useT()
    return (
        <div onClick={stop} onKeyDown={stop} style={{ display: 'flex', gap: '4px', marginBottom: '6px' }}>
            {MARKS.map(m => (
                <button
                    key={m.value}
                    type="button"
                    style={{ ...smallBtn, borderColor: mark === m.value ? 'var(--accent)' : 'var(--border2)', opacity: mark && mark !== m.value ? 0.45 : 1 }}
                    aria-pressed={mark === m.value}
                    aria-label={t('Позначка: {label}', { label: t(m.label) })}
                    title={t('{label} (бачиш лише ти)', { label: t(m.label) })}
                    onClick={() => onMarkChange(mark === m.value ? null : m.value)}
                >
                    {m.icon}
                </button>
            ))}
        </div>
    )
}
