import { Link } from 'react-router-dom'
import { LEGAL_TITLES } from '../legal/documents'
import type { LegalDocId } from '../legal/documents'
import { useT } from '../i18n'

export default function LegalLinks() {
    const t = useT()
    return (
        <nav className="legal-links" aria-label={t('Документи')}>
            {(Object.keys(LEGAL_TITLES) as LegalDocId[]).map(d => <Link key={d} to={`/legal/${d}`}>{t(LEGAL_TITLES[d])}</Link>)}
        </nav>
    )
}

export function PaymentTerms() {
    const t = useT()
    return (
        <div className="payment-terms">
            {t('Оплачуючи, ти погоджуєшся з')} <Link to="/legal/offer">{t('умовами оферти')}</Link> {t('і')} <Link to="/legal/refund">{t('правилами повернення')}</Link>.
        </div>
    )
}
