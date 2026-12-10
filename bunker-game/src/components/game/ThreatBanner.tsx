import type { Threat } from '../../game/data'
import { useT } from '../../i18n'

// Підказка про майбутню загрозу — зʼявляється посеред гри, підходить до кількох загроз
export function ThreatSignBanner({ text }: { text: string }) {
    const t = useT()
    return (
        <div role="status" className="story-event sign">
            <div className="story-event-label">{t('🔎 ПІДКАЗКА ПРО ЗАГРОЗУ')}</div>
            <div className="story-event-text">{text}</div>
            <div className="info-hint story-event-hint">{t('Що це може бути? Загроза відкриється ближче до кінця гри')}</div>
        </div>
    )
}

// Загроза в бункері — відкривається перед останнім раундом і вирішує, кого лишити
export default function ThreatBanner({ threat }: { threat: Threat }) {
    const t = useT()
    return (
        <div role="status" className="story-event threat">
            <div className="story-event-label">{t('⚠ ЗАГРОЗА В БУНКЕРІ')}</div>
            <div className="story-event-text">{threat.text}</div>
        </div>
    )
}
