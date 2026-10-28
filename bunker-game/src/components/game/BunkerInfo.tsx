import type { Bunker } from '../../types'

// Що є в бункері — від цього залежить, чиї навички потрібні
export default function BunkerInfo({ bunker }: { bunker: Bunker }) {
    const item = (label: string, value: string) => (
        <span style={{ whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--text3)' }}>{label}: </span>{value}
        </span>
    )
    return (
        <div style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px 16px', justifyContent: 'center' }}>
            <span style={{ color: 'var(--accent)' }}>🏚 БУНКЕР</span>
            {item('Площа', bunker.area)}
            {item('Сидіти', bunker.stay)}
            {item('Запаси', bunker.supplies)}
            {item('Є', bunker.rooms.join(', '))}
            {bunker.trait && item('Особливість', bunker.trait)}
            <span style={{ flexBasis: '100%', textAlign: 'center', color: 'var(--text3)' }}>
                Доводь, чим ти корисний(-на) саме для цього бункера
            </span>
        </div>
    )
}
