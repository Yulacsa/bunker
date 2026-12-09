import type { Threat } from '../../game/data'
import { useT } from '../../i18n'

// Підказка про майбутню загрозу — зʼявляється посеред гри, підходить до кількох загроз
export function ThreatSignBanner({ text }: { text: string }) {
    const t = useT()
    return (
        <div role="status" style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border2)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', textAlign: 'center', lineHeight: 1.5 }}>
            <span style={{ color: 'var(--red2)' }}>{t('🔎 ПІДКАЗКА ПРО ЗАГРОЗУ:')} </span>
            <span style={{ color: 'var(--text)' }}>{text}</span>
            <div className="info-hint" style={{ color: 'var(--text3)' }}>{t('Що це може бути? Загроза відкриється перед останнім раундом')}</div>
        </div>
    )
}

// Загроза в бункері — відкривається перед останнім раундом і вирішує, кого лишити
export default function ThreatBanner({ threat }: { threat: Threat }) {
    const t = useT()
    return (
        <div role="status" style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--red2)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', textAlign: 'center' }}>
            <span style={{ color: 'var(--red2)' }}>{t('⚠ ЗАГРОЗА В БУНКЕРІ:')} </span>
            <span style={{ color: 'var(--text)' }}>{threat.text}</span>
        </div>
    )
}
