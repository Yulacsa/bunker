import type { Player } from '../../types'
import { CATEGORIES, CAT_ICON, CAT_LABEL, catStyle, noBreak } from '../../game/data'
import type { RevealedCards } from '../../game/data'
import CardHint from './CardHint'
import { useT } from '../../i18n'

type Props = { players: Player[]; revealedCards: RevealedCards; myId: string }

// Хто вже поза грою — окремо від столу: у них відкрито всі 8 карток,
// і в спільній сітці картки живих розтягувались би до такої ж висоти
export default function EliminatedPlayers({ players, revealedCards, myId }: Props) {
    const t = useT()
    if (players.length === 0) return null
    return (
        <section className="out-players">
            <div className="lobby-label">{t('Поза грою')}</div>
            {players.map(p => (
                <details key={p.id}>
                    <summary>✗ {p.name}{p.isHost ? ' 👑' : ''}{p.id === myId ? ` (${t('це ти')})` : ''} <span>· {t('показати картки')}</span></summary>
                    <div className="elim-cards">
                        {CATEGORIES.filter(cat => revealedCards[p.id]?.[cat]).map(cat => (
                            <div key={cat} className="elim-card cat-colored" style={catStyle(cat)}>
                                <div className="ec-cat">{CAT_ICON[cat]} {t(CAT_LABEL[cat])}</div>
                                <div className="ec-val">{noBreak(revealedCards[p.id]?.[cat])}<CardHint value={revealedCards[p.id]?.[cat]} /></div>
                            </div>
                        ))}
                    </div>
                </details>
            ))}
        </section>
    )
}
