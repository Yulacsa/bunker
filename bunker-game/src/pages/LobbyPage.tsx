import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useGameStore } from '../store/gameStore'
import socket from '../lib/socket'
import { inviteLink, shareOrCopy } from '../lib/share'
import RulesModal, { RulesButton } from '../components/RulesModal'
import { createCheckoutSession, getMe, formatPrice } from '../lib/api'
import type { Price } from '../lib/api'
import type { Bunker, Player } from '../types'

const FREE_MAX = 8 // ліміт безкоштовної кімнати до відповіді сервера (ROOM_INFO)

type RoomInfo = { roomCode: string; isVip: boolean; maxPlayers: number; phase: string }

// Перемикач налаштувань кімнати (здібності, 18+, друга нічия) з коротким поясненням.
// Справжня кнопка з role="switch" — працює з клавіатури й екранним читачем
function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (value: boolean) => void; label: string; hint: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={() => onChange(!on)}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none', fontFamily: 'var(--font-mono)', fontSize: '13px', color: on ? 'var(--accent)' : 'var(--text2)', background: 'none', border: 'none', padding: '4px 0', textAlign: 'left', maxWidth: '320px' }}
        >
            <span style={{
                display: 'inline-flex', alignItems: 'center',
                width: '44px', height: '24px', borderRadius: '12px', flexShrink: 0, position: 'relative',
                background: on ? 'var(--accent)' : 'var(--border2)',
                border: `2px solid ${on ? 'var(--accent)' : 'var(--text3)'}`,
                transition: 'background 0.2s, border-color 0.2s',
            }}>
                <span style={{
                    position: 'absolute', width: '16px', height: '16px', borderRadius: '50%',
                    background: on ? '#000' : 'var(--text2)',
                    left: on ? '22px' : '2px',
                    transition: 'left 0.2s',
                }} />
            </span>
            <span>
                {label}
                <span style={{ display: 'block', fontSize: '12px', color: 'var(--text3)', marginTop: '2px' }}>{hint}</span>
            </span>
        </button>
    )
}

export default function LobbyPage() {
    const navigate = useNavigate()
    const roomCode = useGameStore(s => s.roomCode)
    const isHostStore = useGameStore(s => s.isHost)
    const myId = useGameStore(s => s.myId)

    const [players, setPlayers] = useState<Record<string, Player>>({})
    // Ліміти кімнати визначає сервер (за VIP того, хто її створив)
    const [roomIsVip, setRoomIsVip] = useState(false)
    const [maxPlayers, setMaxPlayers] = useState(FREE_MAX) // ліміт кімнати від сервера
    const [abilitiesEnabled, setAbilitiesEnabled] = useState(false)
    const [adultContent, setAdultContent] = useState(false)
    // Друга нічия поспіль: увімкнено — жереб серед кандидатів, вимкнено — ніхто не вибуває
    const [tieLottery, setTieLottery] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const [inviteStatus, setInviteStatus] = useState('')
    const [showRules, setShowRules] = useState(false)
    const [disconnected, setDisconnected] = useState(false)

    // Розширення кімнати преміумом прямо з лобі
    const [searchParams] = useSearchParams()
    const payment = searchParams.get('payment')
    const [fullAttempt, setFullAttempt] = useState('') // імʼя того, хто не зміг зайти
    const [price, setPrice] = useState<Price | null>(null)
    const [buying, setBuying] = useState(false)

    useEffect(() => {
        const store = useGameStore.getState()
        if (!store.playerName || (!store.roomCode && !store.isHost)) {
            navigate('/home')
            return
        }

        // При кожному (пере)підключенні: створюємо кімнату або повертаємось у свою
        const handleConnect = () => {
            setDisconnected(false)
            const { roomCode: code, playerName: name, isHost } = useGameStore.getState()
            if (code) {
                socket.emit('JOIN_ROOM', { roomCode: code, playerName: name })
            } else if (isHost) {
                socket.emit('CREATE_ROOM', { playerName: name })
            }
        }

        socket.on('connect', handleConnect)
        socket.on('disconnect', () => setDisconnected(true))
        socket.on('connect_error', (err: Error) => setErrorMsg(
            err.message === 'too_many_connections'
                ? 'Забагато відкритих вкладок гри — закрий зайві й онови сторінку'
                : 'Не вдалося підключитися до сервера'
        ))
        if (socket.connected) handleConnect()
        else socket.connect()

        // Сервер створив кімнату і дав їй код — запамʼятовуємо (переживе оновлення сторінки)
        socket.on('ROOM_CREATED', ({ roomCode: code }: { roomCode: string }) => {
            const s = useGameStore.getState()
            s.setRoomCode(code)
            s.setIsHost(false) // далі — звичайне повернення в кімнату через JOIN_ROOM
        })

        socket.on('ROOM_INFO', (info: RoomInfo) => {
            setRoomIsVip(info.isVip)
            setMaxPlayers(info.maxPlayers)
            // Гра вже йде (наприклад, оновили сторінку лобі) — одразу в гру
            if (info.phase !== 'lobby') navigate('/game')
        })

        // Сервер надіслав оновлений список гравців
        socket.on('PLAYERS_UPDATE', (updatedPlayers: Record<string, Player>) => {
            setPlayers(updatedPlayers)
        })

        // Помилка при приєднанні
        socket.on('JOIN_ERROR', ({ message }: { message: string }) => {
            useGameStore.getState().setRoomCode('')
            alert(message)
            navigate('/home')
        })

        socket.on('ROOM_FULL_ATTEMPT', ({ name }: { name: string }) => setFullAttempt(name))

        socket.on('ACTION_ERROR', ({ message }: { message: string }) => {
            setErrorMsg(message)
        })

        // Хост почав гру — всі переходять на /game
        socket.on('START_GAME', ({ disaster, bunker }: { disaster: string; bunker: Bunker }) => {
            useGameStore.getState().setDisaster(disaster)
            useGameStore.getState().setBunker(bunker)
            navigate('/game')
        })

        // Відключаємось тільки якщо йдемо на головну, не на гру
        return () => {
            socket.off('connect', handleConnect)
            socket.off('disconnect')
            socket.off('connect_error')
            socket.off('ROOM_CREATED')
            socket.off('ROOM_INFO')
            socket.off('PLAYERS_UPDATE')
            socket.off('JOIN_ERROR')
            socket.off('ACTION_ERROR')
            socket.off('ROOM_FULL_ATTEMPT')
            socket.off('START_GAME')
        }
    }, [navigate])

    // Посилання-запрошення: на телефоні — меню «Поділитися», на компʼютері — копія в буфер
    async function invite() {
        const result = await shareOrCopy(`Заходь грати в БУНКЕР! Кімната ${roomCode}`, inviteLink(roomCode))
        if (result === 'copied') setInviteStatus('✓ Посилання скопійовано — встав його в чат')
        else if (result === 'failed') setInviteStatus(`Скопіюй вручну: ${inviteLink(roomCode)}`)
    }

    function leaveRoom() {
        socket.emit('LEAVE_ROOM', { roomCode })
        useGameStore.getState().setRoomCode('')
        navigate('/home')
    }

    const playerList = Object.values(players)
    const amHost = myId ? (players[myId]?.isHost ?? false) : isHostStore
    const maxSlots = roomIsVip ? Math.min(maxPlayers, Math.max(8, playerList.length + 2)) : maxPlayers
    const slots = Math.max(maxSlots, playerList.length)
    const limitLabel = maxPlayers

    // Хост безкоштовної кімнати може розширити її преміумом, коли місць забракло
    const canUpgrade = amHost && !roomIsVip
    const showUpgrade = canUpgrade && (playerList.length >= maxPlayers || !!fullAttempt || payment === 'success' || payment === 'cancel')

    useEffect(() => {
        if (!showUpgrade || price) return
        getMe().then(me => setPrice(me.price)).catch(() => {})
    }, [showUpgrade, price])

    // Повернулись з оплати: Stripe повідомляє сервер не миттєво — перепитуємо кожні 3 с до хвилини
    useEffect(() => {
        if (payment !== 'success' || !canUpgrade || !roomCode) return
        socket.emit('REFRESH_VIP', { roomCode })
        let attempts = 0
        const timer = setInterval(() => {
            socket.emit('REFRESH_VIP', { roomCode })
            if (++attempts >= 20) clearInterval(timer)
        }, 3000)
        return () => clearInterval(timer)
    }, [payment, canUpgrade, roomCode])

    async function expandRoom() {
        setBuying(true)
        setErrorMsg('')
        try {
            // Преміум уже куплено (наприклад, в іншій вкладці) — платити вдруге не треба
            if ((await getMe()).isVip) {
                socket.emit('REFRESH_VIP', { roomCode })
                setBuying(false)
                return
            }
            socket.emit('GOING_TO_PAY', { roomCode })
            window.location.href = await createCheckoutSession('lobby')
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Помилка оплати')
            setBuying(false)
        }
    }

    return (
        <div className="screen" style={{ justifyContent: 'flex-start', padding: '20px 16px' }}>
            {showRules && <RulesModal onClose={() => setShowRules(false)} />}

            <div className="lobby-header">
                <div>
                    <div style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)' }}>БУНКЕР</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginTop: '4px' }}>
                        Код: <span style={{ color: 'var(--accent)', fontSize: '24px', fontWeight: 600, letterSpacing: '0.2em' }}>{roomCode || '...'}</span>
                    </div>
                    {roomCode && (
                        <button className="btn sm" style={{ marginTop: '8px' }} onClick={invite}>
                            🔗 Запросити друзів
                        </button>
                    )}
                    <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '6px' }} role="status">
                        {inviteStatus || 'Надішли посилання в чат — друзі потраплять одразу в кімнату'}
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <RulesButton onClick={() => setShowRules(true)} />
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)' }}>
                        Гравців: {playerList.length} / {limitLabel}
                    </div>
                    {amHost ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end' }}>
                            {/* Тоглер здібностей — тільки для преміум хоста */}
                            {roomIsVip ? (
                                <Toggle on={abilitiesEnabled} onChange={setAbilitiesEnabled} label="★ Режим здібностей" hint="Кільком гравцям дістанеться таємна спецкарта" />
                            ) : (
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', border: '1px solid var(--border)', borderRadius: '4px', padding: '4px 10px' }}>
                                    ★ Режим здібностей — тільки преміум
                                </div>
                            )}
                            <Toggle on={adultContent} onChange={setAdultContent} label="Карти 18+" hint="Додає дорослі карти, а також важкі теми: насильство, наркотики, алкоголь" />
                            <Toggle on={tieLottery} onChange={setTieLottery} label="Друга нічия: жереб" hint={tieLottery ? 'Після двох нічиїх поспіль вибуває випадковий кандидат' : 'Після двох нічиїх поспіль ніхто не вибуває'} />
                            <button
                                className="btn sm"
                                disabled={playerList.length < 4}
                                onClick={() => socket.emit('START_GAME', { roomCode, abilitiesEnabled: roomIsVip ? abilitiesEnabled : false, adultContent, tieRule: tieLottery ? 'lottery' : 'none' })}
                                title={playerList.length < 4 ? 'Потрібно мінімум 4 гравці' : ''}
                            >
                                Почати гру
                            </button>
                        </div>
                    ) : (
                        <div style={{ fontSize: '12px', color: 'var(--text3)' }}>Чекаємо, поки хост почне…</div>
                    )}
                </div>
            </div>

            <div className="players-grid">
                {Array.from({ length: slots }).map((_, i) => {
                    const p = playerList[i]
                    if (p) {
                        return (
                            <div key={p.id} className="player-slot filled">
                                <div className="slot-num">{i + 1}</div>
                                <div className="slot-name">
                                    {p.name}{p.isHost ? ' 👑' : ''}{p.connected === false ? ' (відключився)' : ''}
                                </div>
                                {p.id === myId && (
                                    <div className="slot-you">← ТИ</div>
                                )}
                            </div>
                        )
                    }
                    return (
                        <div key={i} className="player-slot">
                            <div className="slot-num" style={{ color: 'var(--text3)' }}>{i + 1}</div>
                            <div className="slot-name" style={{ color: 'var(--text3)', fontSize: '12px' }}>Вільне місце</div>
                        </div>
                    )
                })}
            </div>

            <div style={{ marginTop: '16px', textAlign: 'center', fontSize: '13px', color: 'var(--text2)', fontFamily: 'var(--font-mono)' }}>
                Мінімум 4 гравці для початку
            </div>

            {(errorMsg || disconnected) && (
                <div style={{ marginTop: '10px', textAlign: 'center', fontSize: '12px', color: 'var(--red2)', fontFamily: 'var(--font-mono)' }}>
                    {disconnected ? 'Звʼязок із сервером втрачено — перепідключаємось...' : errorMsg}
                </div>
            )}

            <div style={{ marginTop: '10px', textAlign: 'center' }}>
                {roomIsVip ? (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '4px 10px' }}>
                        ★ ПРЕМІУМ КІМНАТА — до {maxPlayers} гравців і режим здібностей
                    </span>
                ) : (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', border: '1px solid var(--border)', borderRadius: '4px', padding: '4px 10px' }}>
                        Безкоштовна кімната — до {maxPlayers} гравців
                    </span>
                )}
            </div>

            {showUpgrade && (
                <div role="status" style={{ marginTop: '12px', border: '1px solid var(--accent)', borderRadius: '4px', padding: '10px 12px', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', lineHeight: 1.6 }}>
                    {payment === 'success' ? (
                        <div style={{ color: 'var(--accent)' }}>Оплата пройшла — розширюємо кімнату, зачекай кілька секунд…</div>
                    ) : (
                        <>
                            {fullAttempt && <div style={{ color: 'var(--text)' }}>{fullAttempt} хотів(-ла) зайти, але місць немає</div>}
                            {payment === 'cancel' && <div>Оплату скасовано — кімната лишилась безкоштовною</div>}
                            <div>★ Преміум розширить кімнату до 30 гравців і відкриє режим здібностей</div>
                            <button className="btn sm" style={{ marginTop: '6px' }} onClick={expandRoom} disabled={buying}>
                                {buying ? 'Відкриваємо оплату…' : `Розширити кімнату${price ? ` — ${formatPrice(price)}` : ''}`}
                            </button>
                            <div style={{ color: 'var(--text3)', marginTop: '4px' }}>Гравці зачекають у лобі, поки ти оплачуєш</div>
                        </>
                    )}
                </div>
            )}

            <div style={{ marginTop: '12px', textAlign: 'center' }}>
                <button className="btn sm grey" onClick={leaveRoom}>← Вийти</button>
            </div>

        </div>
    )
}
