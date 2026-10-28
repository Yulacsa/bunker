import { useState } from 'react'
import type { MouseEvent } from 'react'
import { useCardHint } from '../../game/data'

// Кнопка ⓘ біля незрозумілої картки: по тапу показує одне речення пояснення.
// Клік не «провалюється» в картку гравця (там вибір для голосування)
export default function CardHint({ value }: { value: string | undefined }) {
    const hint = useCardHint(value)
    const [open, setOpen] = useState(false)
    if (!hint) return null

    const toggle = (e: MouseEvent) => {
        e.stopPropagation()
        setOpen(v => !v)
    }
    return (
        <>
            <button type="button" className="card-hint-btn" onClick={toggle} aria-expanded={open} aria-label={`Що таке «${value}»?`} title="Пояснення">
                ⓘ
            </button>
            {open && <span className="card-hint" role="note">{hint}</span>}
        </>
    )
}
