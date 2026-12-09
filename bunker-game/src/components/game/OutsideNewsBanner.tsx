import { useT } from '../../i18n'

// Звістки ззовні: чи там справді хтось є — гравці дізнаються лише в кінці гри
export default function OutsideNewsBanner({ news }: { news: string[] }) {
    const t = useT()
    return (
        <div role="status" style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border2)', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', padding: '6px 12px', textAlign: 'center', lineHeight: 1.5 }}>
            {news.map((text, i) => (
                <div key={i}>
                    <span style={{ color: 'var(--accent)' }}>{t('📻 ЗВІСТКА ЗЗОВНІ:')} </span>
                    <span style={{ color: 'var(--text)' }}>{text}</span>
                </div>
            ))}
            <div className="info-hint" style={{ color: 'var(--text3)' }}>{t('Правда це чи пастка — зʼясується в кінці. Кого варто взяти, щоб шукати інших людей?')}</div>
        </div>
    )
}
