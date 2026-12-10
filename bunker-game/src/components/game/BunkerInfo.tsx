import type { Bunker } from '../../types'
import { useT } from '../../i18n'

// Що є в бункері — від цього залежить, чиї навички потрібні. Кожен факт — окрема плитка
export default function BunkerInfo({ bunker }: { bunker: Bunker }) {
    const t = useT()
    const tile = (label: string, value: string, wide = false) => (
        <div className={`bunker-tile${wide ? ' wide' : ''}`}>
            <div className="bunker-tile-label">{label}</div>
            <div className="bunker-tile-value">{value}</div>
        </div>
    )
    return (
        <section className="bunker-panel" aria-label={t('Ваш бункер')}>
            <div className="bunker-panel-title">{t('🏚 ВАШ БУНКЕР')}</div>
            <div className="bunker-tiles">
                {tile(t('Площа'), bunker.area)}
                {tile(t('Сидіти'), bunker.stay)}
                {tile(t('Запаси'), bunker.supplies)}
                {tile(t('Є всередині'), bunker.rooms.join(' · '), true)}
                {bunker.trait && tile(t('Особливість'), bunker.trait, true)}
            </div>
            <div className="info-hint bunker-panel-hint">{t('Доводь, чим ти корисний(-на) саме для цього бункера')}</div>
        </section>
    )
}
