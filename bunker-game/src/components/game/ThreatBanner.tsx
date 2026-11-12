import type { Threat } from '../../game/data'
import { useT } from '../../i18n'

// Загроза в бункері — відкривається на середині гри і стає новим аргументом у суперечках
export default function ThreatBanner({ threat }: { threat: Threat }) {
    const t = useT()
    return (
        <div role="status" style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--red2)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', textAlign: 'center' }}>
            <span style={{ color: 'var(--red2)' }}>{t('⚠ ЗАГРОЗА В БУНКЕРІ:')} </span>
            <span style={{ color: 'var(--text)' }}>{threat.text}</span>
        </div>
    )
}
