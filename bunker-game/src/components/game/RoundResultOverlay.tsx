import type { ReactNode } from 'react'
import { CATEGORIES, CAT_ICON, CAT_LABEL, catStyle, noBreak } from '../../game/data'
import type { AbilityEvent, RoundResult, VerdictLine, VoteCountEntry } from '../../game/data'
import CardHint from './CardHint'
import { useT } from '../../i18n'

const sectionTitle = { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' } as const
const line = { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)' } as const
const CHANCE = {
    high: { label: 'високі', color: 'var(--accent)' },
    medium: { label: 'середні', color: 'var(--text)' },
    low: { label: 'низькі', color: 'var(--red2)' },
} as const

// Заголовок фіналу залежить від шансів команди
const FINAL = {
    high: { title: 'БУНКЕР ВРЯТОВАНО!', text: 'Команда має все, щоб упоратися із загрозою' },
    medium: { title: 'БУНКЕР ТРИМАЄТЬСЯ', text: 'Шанс є, але буде нелегко' },
    low: { title: 'БУНКЕР НА МЕЖІ', text: 'Проти цієї загрози команді бракує потрібного' },
} as const

// Кількість голосів видно лише за нічиєї. Хто за кого голосував — таємниця завжди
function VoteCounts({ items }: { items?: VoteCountEntry[] }) {
    const t = useT()
    if (!items || items.length === 0) return null
    return (
        <div style={{ width: '100%', marginBottom: '14px' }}>
            <div style={sectionTitle}>{t('— Скільки голосів проти —')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {items.map((v, i) => (
                    <div key={i} style={line}>
                        <span style={{ color: 'var(--accent)' }}>{v.name}</span>
                        <span style={{ color: 'var(--text3)' }}>: </span>{v.votes}
                    </div>
                ))}
            </div>
        </div>
    )
}

function AbilityEventsList({ items }: { items?: AbilityEvent[] }) {
    const t = useT()
    if (!items || items.length === 0) return null
    return (
        <div style={{ width: '100%', marginBottom: '14px' }}>
            <div style={sectionTitle}>{t('— Здібності раунду —')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {items.map((e, i) => (
                    <div key={i} style={line}>
                        <span style={{ color: 'var(--accent)' }}>★ {e.activatorName}</span>
                        <span style={{ color: 'var(--text3)' }}>: </span>
                        <span>{e.abilityName}</span>
                        {e.targetName && <span style={{ color: 'var(--text3)' }}> → <span style={{ color: 'var(--accent)' }}>{e.targetName}</span></span>}
                    </div>
                ))}
            </div>
        </div>
    )
}

// Шкала шансів: три поділки — низькі, середні, високі
function ChanceMeter({ chance }: { chance: keyof typeof CHANCE }) {
    const t = useT()
    const filled = chance === 'high' ? 3 : chance === 'medium' ? 2 : 1
    return (
        <div className="chance-meter" role="img" aria-label={t('Шанси впоратися: {chance}', { chance: t(CHANCE[chance].label) })}>
            <div className="chance-meter-bar">
                {[1, 2, 3].map(i => <i key={i} className={i <= filled ? `on ${chance}` : ''} />)}
            </div>
            <div className="chance-meter-labels">
                {(['low', 'medium', 'high'] as const).map(c => (
                    <span key={c} className={c === chance ? 'current' : ''}>{t(CHANCE[c].label)}</span>
                ))}
            </div>
        </div>
    )
}

// Картка у вироку — у кольорі своєї категорії (картки бункера — без кольору)
function VerdictPill({ line: l }: { line: VerdictLine }) {
    return (
        <span className={`verdict-pill${l.cat ? ' cat-colored' : ''}`} style={l.cat ? catStyle(l.cat) : undefined}>
            {l.cat ? CAT_ICON[l.cat] + ' ' : ''}{l.what}
        </span>
    )
}

type Props = {
    result: RoundResult
    revoteAvailable: boolean
    amHost: boolean
    // Чат публічної кімнати — щоб обговорити фінал
    chat?: ReactNode
    onClose: () => void
    onPlayAgain: () => void
    onHome: () => void
}

// Оверлей після голосування: кінець гри / нічия / хто вибуває
export default function RoundResultOverlay({ result, revoteAvailable, amHost, chat, onClose, onPlayAgain, onHome }: Props) {
    const t = useT()
    const chance = result.threatVerdict?.chance ?? 'medium'
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label={t('Результат раунду')}>
            <div className={`overlay-inner${result.gameOver ? ' wide' : ''}`}>
                {result.gameOver ? (
                    <>
                        <div className={`winner-title ${chance}`}>{t(FINAL[chance].title)}</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '14px', textAlign: 'center' }}>{t(FINAL[chance].text)}</div>
                        {result.threatVerdict && <ChanceMeter chance={result.threatVerdict.chance} />}
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '8px', textAlign: 'center' }}>{t('Вижили:')}</div>
                        <div className="final-survivors">
                            {result.survivors.map(name => {
                                // Під іменем — професія й здоровʼя: одразу видно, хто ця людина
                                const player = Object.values(result.allPlayers ?? {}).find(p => p.name === name)
                                const cards = player ? result.allRevealedCards?.[player.id] : undefined
                                const shown = (['Професія', 'Здоровя'] as const).filter(cat => cards?.[cat])
                                return (
                                    <div key={name} className="final-survivor">
                                        <div className="final-survivor-name">🏆 {name}</div>
                                        {shown.map(cat => (
                                            <div key={cat} className="final-survivor-card" style={catStyle(cat)}>{CAT_ICON[cat]} {noBreak(cards?.[cat])}</div>
                                        ))}
                                    </div>
                                )
                            })}
                        </div>
                        {result.threat && (
                            <div style={{ width: '100%', border: '1px solid var(--red2)', borderRadius: '4px', padding: '12px 14px', marginBottom: '16px', background: 'rgba(0,0,0,0.25)' }}>
                                <div style={{ ...sectionTitle, color: 'var(--red2)' }}>{t('⚠ Загроза в бункері')}</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '8px' }}>{result.threat}</div>
                                {result.threatVerdict ? (
                                    <>
                                        {result.threatVerdict.matches.length > 0 ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                <div style={{ ...line, color: 'var(--text3)' }}>{t('Хто і що допоможе:')}</div>
                                                {result.threatVerdict.matches.map((m, i) => (
                                                    <div key={i} className="verdict-row">
                                                        <span style={{ color: 'var(--accent)' }}>✓ {m.who}</span> {t('допоможе')} <VerdictPill line={m} />
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div style={{ ...line, marginBottom: '6px' }}>{t('Ні в кого з тих, хто вижив, немає того, що допомогло б')}</div>
                                        )}
                                        {result.threatVerdict.allies && (
                                            <div style={{ ...line, marginBottom: '6px' }}><span style={{ color: 'var(--accent)' }}>✓ {t('Люди ззовні')}</span> {t('— знайшлися й допоможуть')}</div>
                                        )}
                                        {result.threatVerdict.troubles && result.threatVerdict.troubles.length > 0 && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.troubles.map((m, i) => (
                                                    <div key={i} className="verdict-row">
                                                        <span style={{ color: 'var(--red2)' }}>✗ {m.who}</span> {t('заважатиме')} <VerdictPill line={m} />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {result.threatVerdict.covered && result.threatVerdict.covered.length > 0 && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.covered.map((m, i) => (
                                                    <div key={i} style={line}>
                                                        <span style={{ color: 'var(--accent)' }}>✓ {m.who}</span>
                                                        <span style={{ color: 'var(--text3)' }}>: </span>{m.what}
                                                        <span style={{ color: 'var(--text3)' }}> {t('— виручить')} </span>{m.by}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {result.threatVerdict.luck && (result.threatVerdict.luck.lucky.length > 0 || result.threatVerdict.luck.unlucky.length > 0) && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.luck.lucky.map((m, i) => (
                                                    <div key={'l' + i} style={line}>🍀 <span style={{ color: 'var(--accent)' }}>{m.who}</span>: {m.what} {t('— саме для цієї катастрофи')}</div>
                                                ))}
                                                {result.threatVerdict.luck.unlucky.map((m, i) => (
                                                    <div key={'u' + i} style={line}>🌧 <span style={{ color: 'var(--red2)' }}>{m.who}</span>: {m.what} {t('— саме зараз не пощастило')}</div>
                                                ))}
                                            </div>
                                        )}
                                        <div style={{ ...line, color: 'var(--text3)', lineHeight: 1.5 }}>{t('Гра перевірила картки тих, хто вижив, і сам бункер. Що більше корисного проти цієї загрози, то вищі шанси.')} {t('Не згодні з вироком? Доведіть одне одному, хто б іще впорався!')}</div>
                                    </>
                                ) : (
                                    <div style={{ ...line, color: 'var(--text3)', lineHeight: 1.5 }}>
                                        {t('Подивіться на карти тих, хто вижив, і на бункер. Чи впорається така команда? Обговоріть разом!')}
                                    </div>
                                )}
                            </div>
                        )}
                        {result.epilogue && result.epilogue.length > 0 && (
                            <div style={{ width: '100%', marginBottom: '16px' }}>
                                <div style={sectionTitle}>{t('— Що було далі —')}</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    {result.epilogue.map((e, i) => (
                                        <div key={i} style={line}><span style={{ color: 'var(--accent)' }}>{e.who}</span> {e.text}</div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {result.outside && (
                            <div style={{ width: '100%', border: '1px solid var(--border2)', borderRadius: '4px', padding: '12px 14px', marginBottom: '16px', background: 'rgba(0,0,0,0.25)' }}>
                                <div style={{ ...sectionTitle, color: 'var(--accent)' }}>{t('📻 Зовнішній світ')}</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)' }}>{result.outside.truth}</div>
                                {result.outside.ending && (
                                    <div style={{ ...line, marginTop: '6px', lineHeight: 1.5 }}>
                                        {result.outside.ending}
                                        {result.outside.helpers.slice(0, 3).map((h, i) => (
                                            <span key={i}>{i > 0 ? ';' : ''} <span style={{ color: 'var(--accent)' }}>{h.who}</span> — {noBreak(h.what)}</span>
                                        ))}
                                    </div>
                                )}
                                {result.outside.newsTruth && <div style={{ ...line, color: 'var(--text3)', marginTop: '4px' }}>{result.outside.newsTruth}</div>}
                            </div>
                        )}
                        {result.roundLog && result.roundLog.length > 0 && (
                            <div style={{ width: '100%', marginBottom: '16px' }}>
                                <div style={sectionTitle}>{t('— Хроніка раундів —')}</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    {result.roundLog.map((entry, i) => (
                                        <div key={i} style={line}>
                                            <span style={{ color: 'var(--text3)' }}>{t('Раунд {n}:', { n: entry.round })} </span>
                                            <span style={{ color: 'var(--red2)' }}>{t('вибув(-ла) {name}', { name: entry.eliminatedName })}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div style={sectionTitle}>{t('Картки всіх гравців')}</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', width: '100%' }}>
                            {Object.values(result.allPlayers ?? {}).map(player => (
                                <div key={player.id} style={{ background: 'var(--surface)', border: `1px solid ${player.alive ? 'var(--accent)' : 'var(--border)'}`, borderRadius: '4px', padding: '10px 12px' }}>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: player.alive ? 'var(--accent)' : 'var(--text3)', marginBottom: '8px' }}>
                                        {player.name}{player.alive ? ' ' + t('🏆 у бункері') : ' ' + t('✗ поза грою')}
                                    </div>
                                    <div className="elim-cards" style={{ marginBottom: 0 }}>
                                        {CATEGORIES.map(cat => (
                                            <div key={cat} className="elim-card cat-colored" style={{ ...catStyle(cat), borderColor: player.alive ? 'var(--accent)' : 'var(--border)', borderLeftColor: 'var(--c)' }}>
                                                <div className="ec-cat">{CAT_ICON[cat]} {t(CAT_LABEL[cat])}</div>
                                                <div className="ec-val">{noBreak(result.allRevealedCards?.[player.id]?.[cat]) ?? '—'}<CardHint value={result.allRevealedCards?.[player.id]?.[cat]} /></div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {chat && <div style={{ width: '100%', marginBottom: '16px', textAlign: 'left' }}>{chat}</div>}
                        {!amHost && (
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>
                                {t('Чекаємо, поки хост почне нову гру — склад той самий')}
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            {amHost && <button className="btn green" onClick={onPlayAgain}>{t('Грати знову')}</button>}
                            <button className="btn grey" onClick={onHome}>{t('На головну')}</button>
                        </div>
                    </>
                ) : result.tie ? (
                    <>
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '40px', color: 'var(--accent)', letterSpacing: '0.1em' }}>{t('НІЧИЯ!')}</h2>
                        {result.tieDecision ? (
                            <>
                                <div className="elim-name" style={{ fontSize: '14px' }}>{t('Голоси розділились')}</div>
                                {result.tiedNames && result.tiedNames.length > 0 && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--accent)', marginBottom: '8px' }}>
                                        {t('На волоску: {names}', { names: result.tiedNames.join(', ') })}
                                    </div>
                                )}
                                <div style={{ ...line, color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                    {t('Тепер усі разом вирішують: переголосувати між ними, пропустити раунд чи кинути жереб')}
                                </div>
                            </>
                        ) : (
                            <div style={{ ...line, color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                {t('Жоден голос не зарахувався — голосуємо знову, коли більшість буде готова')}
                            </div>
                        )}
                        <VoteCounts items={result.voteCounts} />
                        <AbilityEventsList items={result.abilityEvents} />
                        <button className="btn" onClick={onClose} autoFocus>{result.tieDecision ? t('До вибору') : t('Зрозуміло')}</button>
                    </>
                ) : (
                    <>
                        <div className="out-head">
                            <div className="out-head-label">{t('ВИБУВАЄ')}</div>
                            <div className="out-head-name">{result.eliminatedName}</div>
                            {result.players && (
                                <div className="out-head-sub">
                                    {t('У грі лишається {alive} з {total}', {
                                        alive: Object.values(result.players).filter(p => p.alive).length,
                                        total: Object.keys(result.players).length,
                                    })}
                                </div>
                            )}
                        </div>
                        {result.eliminatedCards ? (
                            <div className="elim-cards out-cards">
                                {CATEGORIES.map(cat => (
                                    <div key={cat} className="elim-card cat-colored" style={catStyle(cat)}>
                                        <div className="ec-cat">{CAT_ICON[cat]} {t(CAT_LABEL[cat])}</div>
                                        <div className="ec-val">{noBreak(result.eliminatedCards?.[cat]) ?? '—'}<CardHint value={result.eliminatedCards?.[cat]} /></div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            // Гравець може повернутися через «Перевибори» — його карти поки таємні
                            <div style={{ ...line, marginBottom: '12px' }}>{t('Карти відкриються, коли виключення стане остаточним')}</div>
                        )}
                        {result.eliminatedAbility && (
                            <div style={{ ...line, color: 'var(--accent)', marginBottom: '12px' }}>
                                {t('★ Мав(-ла) здібність: {name}', { name: result.eliminatedAbility.name })}{result.eliminatedAbility.used ? ' ' + t('(використана)') : ' ' + t('— так і не використана')}
                            </div>
                        )}
                        {revoteAvailable && (
                            <div style={{ ...line, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 12px', marginBottom: '12px' }}>
                                {t('★ У виключеного гравця є здібність — перевибори можливі')}
                            </div>
                        )}
                        <AbilityEventsList items={result.abilityEvents} />
                        <button className="btn" onClick={onClose} autoFocus>{t('Продовжити')}</button>
                    </>
                )}
            </div>
        </div>
    )
}
