import { CATEGORIES, CAT_LABEL } from '../../game/data'
import type { AbilityEvent, RoundResult, VoteBreakdownEntry } from '../../game/data'

const sectionTitle = { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' } as const
const line = { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)' } as const
const CHANCE = {
    high: { label: 'високі', color: 'var(--accent)' },
    medium: { label: 'середні', color: 'var(--text)' },
    low: { label: 'низькі', color: 'var(--red2)' },
} as const

function VoteBreakdown({ items }: { items?: VoteBreakdownEntry[] }) {
    if (!items || items.length === 0) return null
    return (
        <div style={{ width: '100%', marginBottom: '14px' }}>
            <div style={sectionTitle}>— Хто за кого голосував —</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {items.map((v, i) => (
                    <div key={i} style={line}>
                        <span style={{ color: 'var(--accent)' }}>{v.voterName}</span>
                        <span style={{ color: 'var(--text3)' }}> → </span>
                        <span style={{ color: 'var(--red2)' }}>{v.targetName}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}

function AbilityEventsList({ items }: { items?: AbilityEvent[] }) {
    if (!items || items.length === 0) return null
    return (
        <div style={{ width: '100%', marginBottom: '14px' }}>
            <div style={sectionTitle}>— Здібності раунду —</div>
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

type Props = {
    result: RoundResult
    revoteAvailable: boolean
    amHost: boolean
    shareStatus: string
    onClose: () => void
    onPlayAgain: () => void
    onShare: () => void
    onHome: () => void
}

// Оверлей після голосування: кінець гри / нічия / хто вибуває
export default function RoundResultOverlay({ result, revoteAvailable, amHost, shareStatus, onClose, onPlayAgain, onShare, onHome }: Props) {
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-label="Результат раунду">
            <div className="overlay-inner">
                {result.gameOver ? (
                    <>
                        <div className="winner-title">БУНКЕР ВРЯТОВАНИЙ!</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>Вижили:</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
                            {result.survivors.map(name => (
                                <div key={name} style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 16px', fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--accent)' }}>{name}</div>
                            ))}
                        </div>
                        {result.threat && (
                            <div style={{ width: '100%', border: '1px solid var(--red2)', borderRadius: '4px', padding: '12px 14px', marginBottom: '16px', background: 'rgba(0,0,0,0.25)' }}>
                                <div style={{ ...sectionTitle, color: 'var(--red2)' }}>⚠ Загроза в бункері</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '8px' }}>{result.threat}</div>
                                {result.threatVerdict ? (
                                    <>
                                        <div style={{ ...line, color: CHANCE[result.threatVerdict.chance].color, marginBottom: '6px' }}>
                                            Шанси впоратися: {CHANCE[result.threatVerdict.chance].label}
                                        </div>
                                        {result.threatVerdict.matches.length > 0 ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.matches.map((m, i) => (
                                                    <div key={i} style={line}>
                                                        <span style={{ color: 'var(--accent)' }}>{m.who}</span>
                                                        <span style={{ color: 'var(--text3)' }}>: </span>{m.what}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div style={{ ...line, marginBottom: '6px' }}>Ні в кого з тих, хто вижив, немає того, що допомогло б</div>
                                        )}
                                        {result.threatVerdict.troubles && result.threatVerdict.troubles.length > 0 && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.troubles.map((m, i) => (
                                                    <div key={i} style={line}>
                                                        <span style={{ color: 'var(--red2)' }}>✗ {m.who}</span>
                                                        <span style={{ color: 'var(--text3)' }}> заважатиме: </span>{m.what}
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
                                                        <span style={{ color: 'var(--text3)' }}> — виручить </span>{m.by}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {result.threatVerdict.luck && (result.threatVerdict.luck.lucky.length > 0 || result.threatVerdict.luck.unlucky.length > 0) && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '6px' }}>
                                                {result.threatVerdict.luck.lucky.map((m, i) => (
                                                    <div key={'l' + i} style={line}>🍀 <span style={{ color: 'var(--accent)' }}>{m.who}</span>: {m.what} — саме для цієї катастрофи</div>
                                                ))}
                                                {result.threatVerdict.luck.unlucky.map((m, i) => (
                                                    <div key={'u' + i} style={line}>🌧 <span style={{ color: 'var(--red2)' }}>{m.who}</span>: {m.what} — саме зараз не пощастило</div>
                                                ))}
                                            </div>
                                        )}
                                        <div style={{ ...line, color: 'var(--text3)', lineHeight: 1.5 }}>Не згодні з вироком? Доведіть одне одному, хто б іще впорався!</div>
                                    </>
                                ) : (
                                    <div style={{ ...line, color: 'var(--text3)', lineHeight: 1.5 }}>
                                        Подивіться на карти тих, хто вижив, і на бункер. Чи впорається така команда? Обговоріть разом!
                                    </div>
                                )}
                            </div>
                        )}
                        {result.epilogue && result.epilogue.length > 0 && (
                            <div style={{ width: '100%', marginBottom: '16px' }}>
                                <div style={sectionTitle}>— Що було далі —</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    {result.epilogue.map((e, i) => (
                                        <div key={i} style={line}><span style={{ color: 'var(--accent)' }}>{e.who}</span> {e.text}</div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {result.outside && (
                            <div style={{ width: '100%', border: '1px solid var(--border2)', borderRadius: '4px', padding: '12px 14px', marginBottom: '16px', background: 'rgba(0,0,0,0.25)' }}>
                                <div style={{ ...sectionTitle, color: 'var(--accent)' }}>📻 Зовнішній світ</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '6px' }}>{result.outside.truth}</div>
                                <div style={{ ...line, color: result.outside.peopleExist ? 'var(--accent)' : 'var(--text2)', marginBottom: '6px' }}>{result.outside.ending}</div>
                                {result.outside.news.length > 0 && (
                                    <div style={{ ...line, color: 'var(--text3)', marginBottom: '6px', lineHeight: 1.5 }}>
                                        Звістки {result.outside.peopleExist ? 'були правдою' : 'були луною й пастками'}: {result.outside.news.join(' · ')}
                                    </div>
                                )}
                                {result.outside.helpers.length > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                        {result.outside.helpers.map((m, i) => (
                                            <div key={i} style={line}>
                                                <span style={{ color: 'var(--accent)' }}>{m.who}</span>
                                                <span style={{ color: 'var(--text3)' }}>: </span>{m.what}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                        {result.roundLog && result.roundLog.length > 0 && (
                            <div style={{ width: '100%', marginBottom: '16px' }}>
                                <div style={sectionTitle}>— Хроніка раундів —</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    {result.roundLog.map((entry, i) => (
                                        <div key={i} style={line}>
                                            <span style={{ color: 'var(--text3)' }}>Раунд {entry.round}: </span>
                                            <span style={{ color: 'var(--red2)' }}>вибув(-ла) {entry.eliminatedName}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div style={sectionTitle}>Картки всіх гравців</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', width: '100%' }}>
                            {Object.values(result.allPlayers ?? {}).map(player => (
                                <div key={player.id} style={{ background: 'var(--surface)', border: `1px solid ${player.alive ? 'var(--accent)' : 'var(--border)'}`, borderRadius: '4px', padding: '10px 12px' }}>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: player.alive ? 'var(--accent)' : 'var(--text3)', marginBottom: '8px' }}>
                                        {player.name}{player.alive ? ' 🏆 у бункері' : ' ✗ поза грою'}
                                    </div>
                                    <div className="elim-cards" style={{ marginBottom: 0 }}>
                                        {CATEGORIES.map(cat => (
                                            <div key={cat} className="elim-card" style={{ borderColor: player.alive ? 'var(--accent)' : 'var(--border)' }}>
                                                <div className="ec-cat">{CAT_LABEL[cat]}</div>
                                                <div className="ec-val">{result.allRevealedCards?.[player.id]?.[cat] ?? '—'}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {!amHost && (
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>
                                Чекаємо, поки хост почне нову гру — склад той самий
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            {amHost && <button className="btn green" onClick={onPlayAgain}>Грати знову</button>}
                            <button className="btn" onClick={onShare}>📤 Поділитися результатом</button>
                            <button className="btn grey" onClick={onHome}>На головну</button>
                        </div>
                        {shareStatus && (
                            <div role="status" style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', marginTop: '8px' }}>{shareStatus}</div>
                        )}
                    </>
                ) : result.tie ? (
                    <>
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '40px', color: 'var(--accent)', letterSpacing: '0.1em' }}>НІЧИЯ!</h2>
                        {result.tieDecision ? (
                            <>
                                <div className="elim-name" style={{ fontSize: '14px' }}>Голоси розділились</div>
                                {result.tiedNames && result.tiedNames.length > 0 && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--accent)', marginBottom: '8px' }}>
                                        На волоску: {result.tiedNames.join(', ')}
                                    </div>
                                )}
                                <div style={{ ...line, color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                    Тепер усі разом вирішують: переголосувати між ними, пропустити раунд чи кинути жереб
                                </div>
                            </>
                        ) : (
                            <div style={{ ...line, color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                Жоден голос не зарахувався — голосуємо знову, коли більшість буде готова
                            </div>
                        )}
                        <VoteBreakdown items={result.voteBreakdown} />
                        <AbilityEventsList items={result.abilityEvents} />
                        <button className="btn" onClick={onClose} autoFocus>{result.tieDecision ? 'До вибору' : 'Зрозуміло'}</button>
                    </>
                ) : (
                    <>
                        <h2>ВИБУВАЄ</h2>
                        <div className="elim-name">{result.eliminatedName}</div>
                        {result.eliminatedCards ? (
                            <div className="elim-cards">
                                {CATEGORIES.map(cat => (
                                    <div key={cat} className="elim-card">
                                        <div className="ec-cat">{CAT_LABEL[cat]}</div>
                                        <div className="ec-val">{result.eliminatedCards?.[cat] ?? '—'}</div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            // Гравець може повернутися через «Перевибори» — його карти поки таємні
                            <div style={{ ...line, marginBottom: '12px' }}>Карти відкриються, коли виключення стане остаточним</div>
                        )}
                        {result.eliminatedAbility && (
                            <div style={{ ...line, color: 'var(--accent)', marginBottom: '12px' }}>
                                ★ Мав(-ла) здібність: {result.eliminatedAbility.name}{result.eliminatedAbility.used ? ' (використана)' : ' — так і не використана'}
                            </div>
                        )}
                        {revoteAvailable && (
                            <div style={{ ...line, color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 12px', marginBottom: '12px' }}>
                                ★ У виключеного гравця є здібність — перевибори можливі
                            </div>
                        )}
                        <VoteBreakdown items={result.voteBreakdown} />
                        <AbilityEventsList items={result.abilityEvents} />
                        <button className="btn" onClick={onClose} autoFocus>Продовжити</button>
                    </>
                )}
            </div>
        </div>
    )
}
