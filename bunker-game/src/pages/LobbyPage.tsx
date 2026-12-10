import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useGameStore } from '../store/gameStore'
import type { Lang } from '../store/gameStore'
import socket from '../lib/socket'
import { inviteLink, shareOrCopy } from '../lib/share'
import { isLanLink } from '../lib/server'
import RulesModal, { RulesButton } from '../components/RulesModal'
import GenderPicker from '../components/GenderPicker'
import { PaymentTerms } from '../components/LegalLinks'
import type { Gender } from '../store/gameStore'
import { createCheckoutSession, getMe, formatPrice } from '../lib/api'
import { getSession } from '../lib/session'
import type { Price } from '../lib/api'
import type { Bunker, Player } from '../types'
import Logo from '../components/Logo'
import { QRCodeSVG } from 'qrcode.react'
import ConfirmDialog from '../components/game/ConfirmDialog'
import Chat from '../components/Chat'
import { useChat } from '../game/chat'
import { rememberRoomClosed } from '../lib/roomClosed'
import type { RoomClosedInfo } from '../lib/roomClosed'
import { useT, tNow, useDocumentLang } from '../i18n'

const FREE_MAX = 8 // ліміт безкоштовної кімнати до відповіді сервера (ROOM_INFO)
const MIN_PLAYERS = 4

type RoomInfo = { roomCode: string; isVip: boolean; maxPlayers: number; phase: string; lang?: Lang; isPublic?: boolean }

// Перемикач налаштувань кімнати (здібності, 18+) з коротким поясненням.
// Справжня кнопка з role="switch" — працює з клавіатури й екранним читачем
function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (value: boolean) => void; label: string; hint: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={() => onChange(!on)}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none', fontFamily: 'var(--font-mono)', fontSize: '13px', color: on ? 'var(--accent)' : 'var(--text2)', background: 'none', border: 'none', padding: '4px 0', textAlign: 'left', width: '100%' }}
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
    const t = useT()
    useDocumentLang()
    const roomCode = useGameStore(s => s.roomCode)
    const isHostStore = useGameStore(s => s.isHost)
    const gender = useGameStore(s => s.gender)
    const myId = useGameStore(s => s.myId)

    const chat = useChat()
    const [confirmLeave, setConfirmLeave] = useState(false)
    const [kickTarget, setKickTarget] = useState<Player | null>(null)
    const [players, setPlayers] = useState<Record<string, Player>>({})
    // Ліміти кімнати визначає сервер (за VIP того, хто її створив)
    const [roomIsVip, setRoomIsVip] = useState(false)
    const [maxPlayers, setMaxPlayers] = useState(FREE_MAX) // ліміт кімнати від сервера
    // Мова карток у кімнаті = мова хоста (обрана на головній)
    const myLang = useGameStore(s => s.lang)
    const [roomLang, setRoomLang] = useState<Lang>(() => useGameStore.getState().lang)
    const [abilitiesEnabled, setAbilitiesEnabled] = useState(false)
    const [adultContent, setAdultContent] = useState(false)
    const [gentle, setGentle] = useState(false) // «Без болючих тем»
    const [isPublic, setIsPublic] = useState(false) // видно в «Знайти гру»
    const [errorMsg, setErrorMsg] = useState('')
    const [inviteStatus, setInviteStatus] = useState('')
    const [showQr, setShowQr] = useState(false)
    const [showRules, setShowRules] = useState(false)
    const [disconnected, setDisconnected] = useState(false)

    // Розширення кімнати преміумом прямо з лобі
    const [searchParams] = useSearchParams()
    const payment = searchParams.get('payment')
    const [fullAttempt, setFullAttempt] = useState('') // імʼя того, хто не зміг зайти
    const [price, setPrice] = useState<Price | null>(null)
    const [buying, setBuying] = useState(false)
    const [isGuest, setIsGuest] = useState(false) // гість не може купити преміум — потрібен акаунт
    const [refreshRound, setRefreshRound] = useState(0) // «Перевірити ще раз» — новий цикл перевірок
    const [refreshGaveUp, setRefreshGaveUp] = useState(false)

    useEffect(() => {
        const store = useGameStore.getState()
        if (!store.playerName || (!store.roomCode && !store.isHost)) {
            navigate('/home')
            return
        }
        store.setNotice('')

        // При кожному (пере)підключенні: створюємо кімнату або повертаємось у свою
        const handleConnect = () => {
            setDisconnected(false)
            setErrorMsg('')
            const { roomCode: code, playerName: name, isHost, gender: g, lang } = useGameStore.getState()
            if (code) {
                socket.emit('JOIN_ROOM', { roomCode: code, playerName: name, gender: g })
            } else if (isHost) {
                socket.emit('CREATE_ROOM', { playerName: name, gender: g, lang })
            }
        }

        const handleConnectError = (err: Error) => setErrorMsg(
            err.message === 'too_many_connections'
                ? tNow('Забагато відкритих вкладок гри — закрий зайві й онови сторінку')
                : tNow('Не вдалося підключитися до сервера')
        )

        socket.on('connect', handleConnect)
        socket.on('disconnect', () => setDisconnected(true))
        socket.on('connect_error', handleConnectError)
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
            if (info.lang) setRoomLang(info.lang)
            setIsPublic(!!info.isPublic)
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
            useGameStore.getState().setNotice(message)
            navigate('/home')
        })

        socket.on('ROOM_CLOSED', (info: RoomClosedInfo) => {
            rememberRoomClosed(info)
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
            // Саме свій обробник: без нього off зняв би й повторне підключення з lib/socket.ts
            socket.off('connect_error', handleConnectError)
            socket.off('ROOM_CREATED')
            socket.off('ROOM_INFO')
            socket.off('PLAYERS_UPDATE')
            socket.off('JOIN_ERROR')
            socket.off('ROOM_CLOSED')
            socket.off('ACTION_ERROR')
            socket.off('ROOM_FULL_ATTEMPT')
            socket.off('START_GAME')
        }
    }, [navigate])

    // Посилання-запрошення: на телефоні — меню «Поділитися», на компʼютері — копія в буфер
    async function invite() {
        const result = await shareOrCopy(t('Заходь грати в БУНКЕР! Кімната {code}', { code: roomCode }), inviteLink(roomCode))
        if (result === 'copied') setInviteStatus(t('✓ Посилання скопійовано — встав його в чат'))
        else if (result === 'failed') setInviteStatus(t('Скопіюй вручну: {link}', { link: inviteLink(roomCode) }))
    }

    function leaveRoom() {
        socket.emit('LEAVE_ROOM', { roomCode })
        useGameStore.getState().setRoomCode('')
        navigate('/home')
    }

    const playerList = Object.values(players)
    const amHost = myId ? (players[myId]?.isHost ?? false) : isHostStore
    const maxSlots = roomIsVip ? Math.max(8, Math.ceil((playerList.length + 1) / 4) * 4) : maxPlayers
    const slots = Math.max(Math.min(maxSlots, maxPlayers), playerList.length)
    const limitLabel = maxPlayers

    // Хост безкоштовної кімнати може розширити її преміумом, коли місць забракло
    const canUpgrade = amHost && !roomIsVip
    const showUpgrade = canUpgrade && (playerList.length >= maxPlayers || !!fullAttempt || payment === 'success' || payment === 'cancel')

    useEffect(() => {
        if (!showUpgrade || price) return
        getSession().then(s => setIsGuest(!!s?.isGuest))
        getMe().then(me => setPrice(me.price)).catch(() => {})
    }, [showUpgrade, price])

    // Повернулись з оплати: банк повідомляє сервер не миттєво — перепитуємо кожні 3 с до хвилини
    useEffect(() => {
        if (payment !== 'success' || !canUpgrade || !roomCode) return
        socket.emit('REFRESH_VIP', { roomCode })
        let attempts = 0
        const timer = setInterval(() => {
            socket.emit('REFRESH_VIP', { roomCode })
            if (++attempts >= 20) {
                clearInterval(timer)
                setRefreshGaveUp(true) // банк затримався — даємо кнопку спробувати ще раз
            }
        }, 3000)
        return () => clearInterval(timer)
    }, [payment, canUpgrade, roomCode, refreshRound])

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
            setErrorMsg(err instanceof Error ? err.message : t('Помилка оплати'))
            setBuying(false)
        }
    }

    function togglePublic(value: boolean) {
        setIsPublic(value)
        socket.emit('SET_ROOM_PUBLIC', { roomCode, isPublic: value })
    }

    const missing = Math.max(0, MIN_PLAYERS - playerList.length)

    return (
        <div className="screen lobby-screen">
            {showRules && <RulesModal onClose={() => setShowRules(false)} />}
            {confirmLeave && (
                <ConfirmDialog
                    title={t('ЗАКРИТИ КІМНАТУ?')}
                    text={t('Кімнату створено тобою: якщо вийдеш, вона закриється для всіх.')}
                    confirmLabel={t('Так, вийти')}
                    cancelLabel={t('Залишитись')}
                    tone="danger"
                    onConfirm={leaveRoom}
                    onCancel={() => setConfirmLeave(false)}
                />
            )}
            {kickTarget && (
                <ConfirmDialog
                    title={t('ПРИБРАТИ ГРАВЦЯ')}
                    text={t('{name} вийде з кімнати й не зможе повернутися.', { name: kickTarget.name })}
                    confirmLabel={t('Прибрати')}
                    tone="danger"
                    onConfirm={() => { socket.emit('KICK_PLAYER', { roomCode, targetId: kickTarget.id }); setKickTarget(null) }}
                    onCancel={() => setKickTarget(null)}
                />
            )}

            <div className="lobby-wrap">
                <header className="lobby-top">
                    <Logo small />
                    <div className="lobby-top-actions">
                        <RulesButton onClick={() => setShowRules(true)} />
                        <button className="btn sm grey" onClick={() => players[myId]?.isCreator && playerList.length > 1 ? setConfirmLeave(true) : leaveRoom()}>{t('← Вийти')}</button>
                    </div>
                </header>

                {/* Код в один рядок із кнопками; QR — лише на натискання, щоб гравців було видно одразу */}
                <section className="lobby-card lobby-code">
                    <div className="lobby-label">{t('Код кімнати')}</div>
                    <div className="lobby-code-row">
                        <div className="lobby-code-value">{roomCode || '…'}</div>
                        {roomCode && (
                            <div className="lobby-code-actions">
                                <button className="btn sm" onClick={invite}>{t('🔗 Запросити')}</button>
                                <button className="btn sm grey" onClick={() => setShowQr(v => !v)} aria-expanded={showQr}>{t('▦ QR')}</button>
                            </div>
                        )}
                    </div>
                    {roomCode && showQr && (
                        <div className="lobby-qr-box">
                            <div className="lobby-qr">
                                <QRCodeSVG value={inviteLink(roomCode)} size={148} marginSize={2} title={t('QR-код для входу в кімнату')} />
                            </div>
                            <div className="lobby-hint">{t('Друзі поруч? Нехай наведуть камеру телефона на код')}</div>
                        </div>
                    )}
                    {inviteStatus && <div className="lobby-hint" role="status">{inviteStatus}</div>}
                    {roomCode && isLanLink() && <div className="lobby-hint">{t('Гра запущена на цьому компʼютері: зайти можна лише з тієї самої мережі Wi-Fi')}</div>}
                    <div className={`lobby-badge${roomIsVip ? ' vip' : ''}`}>
                        {roomIsVip ? t('★ Преміум-кімната · до {n} гравців', { n: maxPlayers }) : t('Безкоштовна кімната · до {n} гравців', { n: maxPlayers })}
                        {isPublic && ' · ' + t('🌍 публічна')}
                    </div>
                </section>

                {/* Мова гри обирається на головній; якщо в хоста інша — підказуємо, якою мовою будуть картки */}
                {roomLang !== myLang && (
                    <div className="lobby-hint" style={{ textAlign: 'center' }}>
                        {roomLang === 'en' ? t('Картки в цій кімнаті — англійською (мова хоста)') : t('Картки в цій кімнаті — українською (мова хоста)')}
                    </div>
                )}

                {/* Рід у картках можна змінити до початку гри — сервер оновить його при повторному вході.
                    В англійській рід не потрібен: картки однакові для всіх */}
                {roomLang === 'uk' && (
                    <section className="lobby-card">
                        <GenderPicker value={gender} onChange={(g: Gender) => {
                            useGameStore.getState().setGender(g)
                            if (roomCode) socket.emit('JOIN_ROOM', { roomCode, playerName: useGameStore.getState().playerName, gender: g })
                        }} />
                    </section>
                )}

                <section className="lobby-section">
                    <div className="lobby-section-head">
                        <span className="lobby-label">{t('Гравці')}</span>
                        <span className="lobby-count">{playerList.length} / {limitLabel}</span>
                    </div>
                    <div className="players-grid">
                        {Array.from({ length: slots }).map((_, i) => {
                            const p = playerList[i]
                            if (!p) {
                                return (
                                    <div key={i} className="player-slot">
                                        <div className="slot-num">{i + 1}</div>
                                        <div className="slot-name empty">{t('вільно')}</div>
                                    </div>
                                )
                            }
                            return (
                                <div key={p.id} className={`player-slot filled${p.id === myId ? ' me' : ''}`}>
                                    <div className="slot-num">{i + 1}</div>
                                    <div className="slot-name">{p.name}{p.isHost ? ' 👑' : ''}</div>
                                    {p.connected === false && <div className="slot-you" style={{ color: 'var(--text3)' }}>{t('відключився')}</div>}
                                    {p.id === myId && <div className="slot-you">{t('це ти')}</div>}
                                    {amHost && p.id !== myId && (
                                        <button type="button" className="slot-kick" aria-label={t('Прибрати: {name}', { name: p.name })} title={t('Прибрати: {name}', { name: p.name })} onClick={() => setKickTarget(p)}>✕</button>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </section>

                {isPublic && <Chat roomCode={roomCode} myId={myId} messages={chat.messages} error={chat.error} canWrite />}

                {amHost && (
                    <section className="lobby-card">
                        <div className="lobby-label" style={{ marginBottom: '8px' }}>{t('Налаштування гри')}</div>
                        <div className="lobby-settings">
                            {roomIsVip ? (
                                <Toggle on={abilitiesEnabled} onChange={setAbilitiesEnabled} label={t('★ Режим здібностей')} hint={t('Кільком гравцям дістанеться таємна спецкарта')} />
                            ) : (
                                <div className="lobby-hint" style={{ padding: '4px 0' }}>{t('★ Режим здібностей — лише в преміум-кімнаті')}</div>
                            )}
                            <Toggle on={isPublic} onChange={togglePublic} label={t('🌍 Публічна кімната')} hint={t('Зможуть зайти незнайомі люди. У кімнаті зʼявиться чат')} />
                            {isPublic
                                ? <div className="lobby-hint" style={{ padding: '4px 0' }}>{t('Картки 18+ у публічній кімнаті вимкнено')}</div>
                                : <Toggle on={adultContent} onChange={setAdultContent} label={t('Карти 18+')} hint={t('Дорослі карти й важкі теми: насильство, наркотики, алкоголь')} />}
                            <Toggle on={gentle} onChange={setGentle} label={t('Без болючих тем')} hint={t('Без карток про війну, протези й смерть близьких')} />
                        </div>
                    </section>
                )}

                {showUpgrade && (
                    <div role="status" className="lobby-card" style={{ borderColor: 'var(--accent)', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', lineHeight: 1.6 }}>
                        {payment === 'success' ? (
                            refreshGaveUp ? (
                                <>
                                    <div>{t('Оплата ще не підтвердилась — так буває, якщо платіжна система затримується.')}</div>
                                    <button className="btn sm" style={{ marginTop: '6px' }} onClick={() => { setRefreshGaveUp(false); setRefreshRound(r => r + 1) }}>
                                        {t('Перевірити ще раз')}
                                    </button>
                                </>
                            ) : (
                                <div style={{ color: 'var(--accent)' }}>{t('Оплата пройшла — розширюємо кімнату, зачекай кілька секунд…')}</div>
                            )
                        ) : (
                            <>
                                {fullAttempt && <div style={{ color: 'var(--text)' }}>{t('{name} хотів(-ла) зайти, але місць немає', { name: fullAttempt })}</div>}
                                {payment === 'cancel' && <div>{t('Оплату скасовано — кімната лишилась безкоштовною')}</div>}
                                <div>{t('★ Преміум розширить кімнату до 30 гравців і відкриє режим здібностей')}</div>
                                {isGuest ? (
                                    <div style={{ color: 'var(--text3)', marginTop: '4px' }}>{t('Для преміуму потрібен акаунт: створи його на головній, а потім — нову кімнату')}</div>
                                ) : (
                                    <>
                                        <button className="btn sm" style={{ marginTop: '6px' }} onClick={expandRoom} disabled={buying}>
                                            {buying ? t('Відкриваємо оплату…') : price ? t('Розширити кімнату — {price}', { price: formatPrice(price) }) : t('Розширити кімнату')}
                                        </button>
                                        <div style={{ color: 'var(--text3)', marginTop: '4px' }}>{t('Гравці зачекають у лобі, поки ти оплачуєш')}</div>
                                        <PaymentTerms />
                                    </>
                                )}
                            </>
                        )}
                    </div>
                )}

                {(errorMsg || disconnected) && (
                    <div role="alert" className="lobby-hint" style={{ color: 'var(--red2)', textAlign: 'center' }}>
                        {disconnected ? t('Звʼязок із сервером втрачено — перепідключаємось...') : errorMsg}
                    </div>
                )}

                <div className="lobby-start">
                    {amHost ? (
                        <>
                            <button
                                className="btn lobby-start-btn"
                                disabled={missing > 0}
                                onClick={() => socket.emit('START_GAME', { roomCode, abilitiesEnabled: roomIsVip ? abilitiesEnabled : false, adultContent: adultContent && !isPublic, gentle })}
                            >
                                {t('Почати гру')}
                            </button>
                            <div className="lobby-hint">
                                {missing > 0 ? t('Ще потрібно гравців: {n} (мінімум {min})', { n: missing, min: MIN_PLAYERS }) : t('Усі на місці? Тоді починай!')}
                            </div>
                        </>
                    ) : (
                        <div className="lobby-hint">{t('Чекаємо, поки хост почне гру…')}</div>
                    )}
                </div>
            </div>
        </div>
    )
}
