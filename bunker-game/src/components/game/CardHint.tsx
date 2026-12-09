import { useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { useCardHint } from '../../game/data'
import { useT } from '../../i18n'

// Сама кнопка ⓘ. Клік і Enter не «провалюються» в картку гравця (там вибір для голосування)
export function HintButton({ value, open, onToggle }: { value: string; open: boolean; onToggle: () => void }) {
    const t = useT()
    return (
        <button
            type="button"
            className="card-hint-btn"
            onClick={(e: MouseEvent) => { e.stopPropagation(); onToggle() }}
            onKeyDown={(e: KeyboardEvent) => e.stopPropagation()}
            aria-expanded={open}
            aria-label={t('Що таке «{value}»?', { value })}
            title={t('Пояснення')}
        >
            ⓘ
        </button>
    )
}

// ⓘ біля незрозумілої картки: по тапу показує одне речення пояснення. Немає пояснення — немає й кнопки
export default function CardHint({ value }: { value: string | undefined }) {
    const hint = useCardHint(value)
    const [open, setOpen] = useState(false)
    if (!hint || !value) return null
    return (
        <>
            <HintButton value={value} open={open} onToggle={() => setOpen(v => !v)} />
            {open && <span className="card-hint" role="note">{hint}</span>}
        </>
    )
}
