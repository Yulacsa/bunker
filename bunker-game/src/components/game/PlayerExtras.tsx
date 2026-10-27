import { useState } from 'react'
import type { MouseEvent, KeyboardEvent } from 'react'
import { MARKS, REACTIONS } from '../../game/notes'
import type { PlayerNote, Reaction } from '../../game/notes'

type Props = {
    isMe: boolean
    canReact: boolean
    note: PlayerNote | undefined
    reactions: Reaction[]
    onNoteChange: (change: Partial<PlayerNote>) => void
    onReact: (emoji: string) => void
}

// Не даємо кліку по кнопках «провалитись» у картку (там вибір для голосування)
const stop = (e: MouseEvent | KeyboardEvent) => e.stopPropagation()

const smallBtn = {
    background: 'none', border: '1px solid var(--border2)', borderRadius: '4px', cursor: 'pointer',
    minWidth: '32px', minHeight: '32px', fontSize: '14px', color: 'var(--text2)', padding: '0 6px',
} as const

// Під іменем гравця: реакції інших і мої особисті нотатки про нього
export default function PlayerExtras({ isMe, canReact, note, reactions, onNoteChange, onReact }: Props) {
    const [editing, setEditing] = useState(false)
    const [picking, setPicking] = useState(false)

    return (
        <div onClick={stop} onKeyDown={stop}>
            {/* Реакції, що прилетіли цьому гравцю (зникають за кілька секунд) */}
            {reactions.length > 0 && (
                <div aria-live="polite" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
                    {reactions.map(r => (
                        <span key={r.id} className="reaction-bubble" title={`від ${r.fromName}`}>
                            {r.emoji} <span style={{ fontSize: '12px', color: 'var(--text3)' }}>{r.fromName}</span>
                        </span>
                    ))}
                </div>
            )}

            {!isMe && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px', alignItems: 'center' }}>
                    {/* Моя позначка — бачу лише я */}
                    {MARKS.map(m => (
                        <button
                            key={m.value}
                            type="button"
                            style={{ ...smallBtn, borderColor: note?.mark === m.value ? 'var(--accent)' : 'var(--border2)', opacity: note?.mark && note.mark !== m.value ? 0.45 : 1 }}
                            aria-pressed={note?.mark === m.value}
                            aria-label={`Позначка: ${m.label}`}
                            title={`${m.label} (бачиш лише ти)`}
                            onClick={() => onNoteChange({ mark: note?.mark === m.value ? null : m.value })}
                        >
                            {m.icon}
                        </button>
                    ))}
                    <button type="button" style={smallBtn} aria-label="Моя нотатка" title="Нотатка (бачиш лише ти)" aria-expanded={editing} onClick={() => setEditing(v => !v)}>
                        ✎
                    </button>
                    {canReact && (
                        <button type="button" style={smallBtn} aria-label="Реакція" title="Реакція (бачать усі)" aria-expanded={picking} onClick={() => setPicking(v => !v)}>
                            ☺
                        </button>
                    )}
                </div>
            )}

            {picking && (
                <div role="group" aria-label="Обери реакцію" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
                    {REACTIONS.map(emoji => (
                        <button key={emoji} type="button" style={smallBtn} aria-label={`Реакція ${emoji}`} onClick={() => { onReact(emoji); setPicking(false) }}>
                            {emoji}
                        </button>
                    ))}
                </div>
            )}

            {editing ? (
                <textarea
                    value={note?.text ?? ''}
                    onChange={(e) => onNoteChange({ text: e.target.value.slice(0, 300) })}
                    placeholder="Що він(вона) казав(-ла)? Бачиш лише ти"
                    aria-label="Моя нотатка про гравця"
                    rows={2}
                    autoFocus
                    style={{ width: '100%', boxSizing: 'border-box', background: 'var(--surface2)', border: '1px solid var(--border2)', borderRadius: '4px', color: 'var(--text)', fontFamily: 'var(--font-mono)', fontSize: '12px', padding: '6px', marginBottom: '6px', resize: 'vertical' }}
                />
            ) : note?.text ? (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', fontStyle: 'italic', marginBottom: '6px', whiteSpace: 'pre-wrap' }}>
                    ✎ {note.text}
                </div>
            ) : null}
        </div>
    )
}
