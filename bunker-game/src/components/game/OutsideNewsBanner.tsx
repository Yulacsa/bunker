import { useT } from '../../i18n'

// Звістки ззовні: чи там справді хтось є — гравці дізнаються лише в кінці гри
export default function OutsideNewsBanner({ news }: { news: string[] }) {
    const t = useT()
    return (
        <div role="status" className="story-event news">
            <div className="story-event-label">{t('📻 ЗВІСТКА ЗЗОВНІ')}</div>
            {news.map((text, i) => <div key={i} className="story-event-text">{text}</div>)}
            <div className="info-hint story-event-hint">{t('Правда це чи пастка — зʼясується в кінці. Кого варто взяти, щоб шукати інших людей?')}</div>
        </div>
    )
}
