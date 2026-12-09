import { useState } from 'react'
import type { AbilityStats, ScreenPhase } from '../../game/data'
import { RulesButton } from '../RulesModal'
import { useT } from '../../i18n'

type Props = {
    roomCode: string
    round: number
    targetSurvivors: number
    totalPlayers: number
    aliveCount: number
    phase: ScreenPhase
    amAlive: boolean
    amHost: boolean
    onSurrender: () => void
    onNewLobby: () => void
    onLeave: () => void
    onKick: () => void
    onRules: () => void
    // Лише в режимі здібностей
    abilityStats: AbilityStats | null
}

// Шапка гри: цифри партії й меню «⋯» з рідкісними діями
export default function GameHeader(props: Props) {
    const { phase, amAlive, amHost } = props
    const [menuOpen, setMenuOpen] = useState(false)
    const t = useT()

    const stat = (label: string, value: React.ReactNode, color?: string) => (
        <div>
            <div className="bi-label">{label}</div>
            <div className="bi-val" style={color ? { color } : undefined}>{value}</div>
        </div>
    )
    const divider = <div className="bi-divider" />

    return (
        <div className="bunker-info">
            <div className="bi-room">{stat(t('Кімната'), props.roomCode)}</div>
            {divider}
            {stat(t('Раунд'), props.round)}
            {divider}
            {stat(t('Вижити має'), <>{props.targetSurvivors} <span style={{ fontSize: '12px', color: 'var(--text3)' }}>{t('з {n}', { n: props.totalPlayers })}</span></>)}
            {divider}
            {stat(t('Живих'), props.aliveCount, 'var(--green)')}
            {props.abilityStats && props.abilityStats.total > 0 && (
                <>
                    {divider}
                    {stat(t('★ Здібності'), <>{props.abilityStats.total - props.abilityStats.used} <span style={{ fontSize: '12px', color: 'var(--text3)' }}>{t('з {n}', { n: props.abilityStats.total })}</span></>, 'var(--accent)')}
                </>
            )}

            <div className="bi-actions">
                {!amAlive && (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                        {t('Тебе вигнано — ти спостерігаєш')}
                    </span>
                )}
                <RulesButton onClick={props.onRules} />
                {/* Рідкісні дії — в меню, щоб не натиснути випадково поруч із «Готовий» */}
                <div className="more-menu">
                    <button
                        className="btn sm grey"
                        aria-label={t('Інші дії')}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        onClick={() => setMenuOpen(v => !v)}
                    >
                        ⋯
                    </button>
                    {menuOpen && (
                        <div className="more-menu-list" role="menu" onClick={() => setMenuOpen(false)}>
                            {phase === 'game' && amAlive && (
                                <button role="menuitem" className="danger" onClick={props.onSurrender}>{t('🏳 Здатись')}</button>
                            )}
                            {amHost && (
                                <button role="menuitem" onClick={props.onNewLobby}>{t('↺ Нове лобі')}</button>
                            )}
                            {amHost && (
                                <button role="menuitem" onClick={props.onKick}>{t('✕ Прибрати гравця')}</button>
                            )}
                            <button role="menuitem" onClick={props.onLeave}>{t('← Вийти з гри')}</button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
