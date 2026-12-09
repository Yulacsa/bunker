import type { Bunker } from '../../types'
import { useT } from '../../i18n'

// Що є в бункері — від цього залежить, чиї навички потрібні
export default function BunkerInfo({ bunker }: { bunker: Bunker }) {
    const t = useT()
    const item = (label: string, value: string) => (
        <span style={{ textAlign: 'center' }}>
            <span style={{ color: 'var(--text3)' }}>{label}: </span>{value}
        </span>
    )
    return (
        <div style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px 16px', justifyContent: 'center' }}>
            <span style={{ color: 'var(--accent)' }}>{t('🏚 БУНКЕР')}</span>
            {item(t('Площа'), bunker.area)}
            {item(t('Сидіти'), bunker.stay)}
            {item(t('Запаси'), bunker.supplies)}
            {item(t('Є'), bunker.rooms.join(', '))}
            {bunker.trait && item(t('Особливість'), bunker.trait)}
            <span className="info-hint" style={{ flexBasis: '100%', textAlign: 'center', color: 'var(--text3)' }}>
                {t('Доводь, чим ти корисний(-на) саме для цього бункера')}
            </span>
        </div>
    )
}
