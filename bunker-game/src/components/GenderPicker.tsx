import type { Gender } from '../store/gameStore'
import { useT } from '../i18n'

const OPTIONS: { value: Gender; label: string; example: string }[] = [
    { value: 'm', label: 'Він', example: 'Пережив катастрофу' },
    { value: 'f', label: 'Вона', example: 'Пережила катастрофу' },
    { value: 'n', label: 'Нейтрально', example: 'Пережив(-ла) катастрофу' },
]

// Як писати картки про гравця: «Пережив» / «Пережила» / «Пережив(-ла)»
export default function GenderPicker({ value, onChange }: { value: Gender; onChange: (g: Gender) => void }) {
    const current = OPTIONS.find(o => o.value === value) ?? OPTIONS[2]
    const t = useT()
    return (
        <div style={{ width: '100%', marginBottom: '10px' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', marginBottom: '6px' }}>{t('У картках пиши про мене:')}</div>
            <div role="radiogroup" aria-label={t('Рід у картках')} style={{ display: 'flex', gap: '6px' }}>
                {OPTIONS.map(o => (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={value === o.value}
                        className={`btn sm${value === o.value ? '' : ' grey'}`}
                        style={{ flex: 1, width: 'auto' }}
                        onClick={() => onChange(o.value)}
                    >
                        {t(o.label)}
                    </button>
                ))}
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', marginTop: '4px' }}>{t('Наприклад:')} «{current.example}»</div>
        </div>
    )
}
