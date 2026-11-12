import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { legalDoc, LEGAL_TITLES } from '../legal/documents'
import type { LegalDocId } from '../legal/documents'
import { formatPrice } from '../lib/api'
import type { Price } from '../lib/api'
import { SUPPORT_URL } from '../lib/links'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useT, useDocumentLang } from '../i18n'
import { useGameStore } from '../store/gameStore'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'
const IDS = Object.keys(LEGAL_TITLES) as LegalDocId[]

// Оферта, конфіденційність, повернення, контакти — відкриваються без входу в акаунт
export default function LegalPage() {
    const { doc = 'offer' } = useParams()
    const navigate = useNavigate()
    const t = useT()
    const lang = useGameStore(s => s.lang)
    useDocumentLang()
    const [price, setPrice] = useState<Price | null>(null)
    const id: LegalDocId = IDS.includes(doc as LegalDocId) ? (doc as LegalDocId) : 'offer'

    useEffect(() => {
        fetch(`${API_URL}/api/price`).then(r => r.json()).then(d => setPrice(d.price ?? null)).catch(() => {})
    }, [])

    const content = legalDoc(id, window.location.origin, price ? formatPrice(price) : null)

    return (
        <div className="screen legal-screen">
            <div className="legal-wrap">
                <header className="legal-top">
                    <button type="button" className="btn sm grey" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>{t('← Назад')}</button>
                    <LanguageSwitcher />
                </header>
                <nav className="legal-nav" aria-label={t('Документи')}>
                    {IDS.map(d => (
                        <Link key={d} to={`/legal/${d}`} className={d === id ? 'active' : ''} aria-current={d === id ? 'page' : undefined}>{t(LEGAL_TITLES[d])}</Link>
                    ))}
                </nav>
                {lang === 'en' && (
                    <p className="legal-note">{t('Юридично чинна версія документів — українською. Нижче — оригінальний текст.')}</p>
                )}
                <article className="legal-doc" lang="uk">
                    <h1>{content.title}</h1>
                    {content.sections.map((s, i) => (
                        <section key={i}>
                            {s.title && <h2>{s.title}</h2>}
                            {s.paragraphs.map((p, j) => <p key={j}>{p}</p>)}
                        </section>
                    ))}
                    {(id === 'contacts' || id === 'refund') && (
                        <p><a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">{t('🆘 Підтримка')} — t.me/bunker_game_online_ua_bot</a></p>
                    )}
                </article>
            </div>
        </div>
    )
}

