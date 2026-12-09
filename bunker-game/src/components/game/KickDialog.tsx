import type { Player } from '../../types'
import { useT } from '../../i18n'

type Props = { players: Player[]; onKick: (id: string) => void; onClose: () => void }

// Хост прибирає того, на кого всі чекають (заснув, відійшов) — інакше партія стоятиме
export default function KickDialog({ players, onKick, onClose }: Props) {
    const t = useT()
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="kick-title">
            <div className="overlay-inner" style={{ maxWidth: '400px' }}>
                <h2 id="kick-title" style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--red2)', marginBottom: '12px' }}>{t('ПРИБРАТИ ГРАВЦЯ')}</h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '16px', lineHeight: 1.5 }}>
                    {players.length > 0
                        ? t('Гра чекає на цих гравців. Прибери того, хто не відповідає, і решта гратиме далі. Повернутися в цю партію вже не вийде.')
                        : t('Зараз гра ні на кого не чекає. Прибрати можна лише того, хто затримує всіх.')}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {players.map(p => <button key={p.id} className="btn red" onClick={() => onKick(p.id)}>✕ {p.name}</button>)}
                    <button className="btn grey" onClick={onClose} autoFocus>{t('Скасувати')}</button>
                </div>
            </div>
        </div>
    )
}
