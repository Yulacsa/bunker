import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGameStore } from '../store/gameStore'
import socket from '../lib/socket'
import { shareOrCopy } from '../lib/share'
import type { Player, CardCategory, AbilityCard, Bunker } from '../types'

type RevealedCards = Record<string, Partial<Record<CardCategory, string>>>

const CAT_LABEL: Record<string, string> = {
    'Вік': 'Вік',
    'Професія': 'Професія',
    'Здоровя': 'Здоровʼя',
    'Хобі': 'Хобі',
    'Багаж': 'Багаж',
    'Факт': 'Факт',
}
const CATEGORIES: CardCategory[] = ['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Факт']

// Що є в бункері — від цього залежить, чиї навички потрібні
function BunkerInfo({ bunker }: { bunker: Bunker }) {
    const item = (label: string, value: string) => (
        <span style={{ whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--text3)' }}>{label}: </span>{value}
        </span>
    )
    return (
        <div style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', padding: '6px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px 16px', justifyContent: 'center' }}>
            <span style={{ color: 'var(--accent)' }}>🏚 БУНКЕР</span>
            {item('Площа', bunker.area)}
            {item('Сидіти', bunker.stay)}
            {item('Запаси', bunker.supplies)}
            {item('Є', bunker.rooms.join(', '))}
        </div>
    )
}

export default function GamePage() {
    const navigate = useNavigate()
    const roomCode = useGameStore(s => s.roomCode)
    const disaster = useGameStore(s => s.disaster)
    const bunker = useGameStore(s => s.bunker)
    const myId = useGameStore(s => s.myId)
    const notifIdRef = useRef(0)

    const [players, setPlayers] = useState<Record<string, Player>>({})
    const [loaded, setLoaded] = useState(false)
    const [myCards, setMyCards] = useState<Partial<Record<CardCategory, string>>>({})
    const [revealedCards, setRevealedCards] = useState<RevealedCards>({})
    const [targetSurvivors, setTargetSurvivors] = useState(0)
    const [round, setRound] = useState(1)
    const [revealsThisRound, setRevealsThisRound] = useState(0)
    const [isBlockedReveal, setIsBlockedReveal] = useState(false)

    // Здібності
    const [myAbility, setMyAbility] = useState<AbilityCard | null>(null)
    const [abilitiesEnabled, setAbilitiesEnabled] = useState(false)
    const [abilityPhase, setAbilityPhase] = useState<
        'idle' | 'viewing' | 'select_player' | 'select_category' |
        'select_two_p1' | 'select_two_p2' | 'used'
    >('idle')
    const [abilityTarget1, setAbilityTarget1] = useState('')
    const [abilityCategory, setAbilityCategory] = useState<CardCategory | ''>('')
    const abilityCategoryRef = useRef<CardCategory | ''>('')
    const [peekResult, setPeekResult] = useState<{ targetName: string; values: Record<string, string> } | null>(null)
    const [abilityNotifs, setAbilityNotifs] = useState<{ id: number; text: string }[]>([])
    const [redirectChoices, setRedirectChoices] = useState<{ id: string; name: string }[]>([])
    const [revoteAvailable, setRevoteAvailable] = useState(false)
    const [revoteSelectCard, setRevoteSelectCard] = useState(false)
    const [abilityConfirm, setAbilityConfirm] = useState<{ targetId?: string; target2Id?: string; category?: CardCategory; label: string } | null>(null)
    const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false)
    const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)
    const [showMoreMenu, setShowMoreMenu] = useState(false)
    const [shareStatus, setShareStatus] = useState('')
    const [myRevealedThisRound, setMyRevealedThisRound] = useState<CardCategory[]>([])

    // Вибір картки для відкриття
    const [selectedCard, setSelectedCard] = useState<CardCategory | null>(null)

    // Голосування
    const [phase, setPhase] = useState<'game' | 'vote'>('game')
    const [myVote, setMyVote] = useState('')
    const [selectedVoteTarget, setSelectedVoteTarget] = useState('')
    const [voteCount, setVoteCount] = useState<{ voted: number; total: number } | null>(null)
    const [voteBlocked, setVoteBlocked] = useState(false)
    const [showNewLobbyConfirm, setShowNewLobbyConfirm] = useState(false)
    const [tiedCandidates, setTiedCandidates] = useState<string[]>([])
    const [disconnected, setDisconnected] = useState(false)
    // Хто готовий почати голосування і скільки треба (більшість живих)
    const [ready, setReady] = useState<{ readyIds: string[]; needed: number } | null>(null)

    // Результат раунду (оверлей)
    const [roundResult, setRoundResult] = useState<{
        tie: boolean
        eliminatedName?: string
        eliminatedCards?: Partial<Record<CardCategory, string>>
        gameOver: boolean
        survivors: string[]
        allRevealedCards?: RevealedCards
        allPlayers?: Record<string, Player>
        voteBreakdown?: { voterName: string; targetName: string }[]
        abilityEvents?: { activatorName: string; abilityName: string; targetName?: string | null }[]
        finalTie?: boolean
        tiedNames?: string[]
        roundLog?: { round: number; eliminatedName: string }[]
        threat?: string
    } | null>(null)

    useEffect(() => {
        if (!useGameStore.getState().roomCode) { navigate('/home'); return }

        // Сповіщення зникають самі за 8 секунд (або раніше по ✕)
        const pushNotif = (text: string) => {
            const id = ++notifIdRef.current
            setAbilityNotifs(prev => [...prev, { id, text }])
            setTimeout(() => setAbilityNotifs(prev => prev.filter(n => n.id !== id)), 8000)
        }

        // Повний стан від сервера — і при першому вході, і після оновлення сторінки / розриву
        socket.on('GAME_STARTED', (s) => {
            setLoaded(true)
            setMyCards(s.myCards)
            setPlayers(s.players)
            setRevealedCards(s.revealedCards)
            setTargetSurvivors(s.targetSurvivors)
            setRound(s.round)
            const revealedNow: CardCategory[] = s.myRevealedThisRound ?? []
            setRevealsThisRound(revealedNow.length)
            setMyRevealedThisRound(revealedNow)
            setMyAbility(s.myAbility ?? null)
            setAbilitiesEnabled(!!s.abilitiesEnabled)
            setIsBlockedReveal(!!s.blockedReveal)
            setAbilityPhase(s.myAbility && !s.myAbility.used ? 'idle' : 'used')
            setPhase(s.phase === 'vote' ? 'vote' : 'game')
            setTiedCandidates(s.tiedCandidates ?? [])
            setMyVote(s.myVote ?? '')
            setVoteBlocked(!!s.voteBlocked)
            setVoteCount(s.voteCount ?? null)
            setRedirectChoices(s.redirectChoices ?? [])
            setRevoteAvailable(!!s.revoteAvailable)
            if (s.disaster) useGameStore.getState().setDisaster(s.disaster)
            if (s.bunker) useGameStore.getState().setBunker(s.bunker)
            setReady(s.ready ?? null)
            // Гра вже закінчилась (наприклад, оновили сторінку на фінальному екрані)
            if (s.finalResult) {
                setRoundResult({
                    tie: false, gameOver: true,
                    survivors: s.finalResult.survivors,
                    roundLog: s.finalResult.roundLog,
                    threat: s.finalResult.threat,
                    allRevealedCards: s.revealedCards,
                    allPlayers: s.players,
                })
            }
        })

        // При кожному (пере)підключенні просимо стан гри — сервер поверне наші карти
        const requestState = () => {
            setDisconnected(false)
            socket.emit('GET_GAME_STATE', { roomCode: useGameStore.getState().roomCode })
        }
        socket.on('connect', requestState)
        socket.on('disconnect', () => setDisconnected(true))

        // Сервер відхилив дію — показуємо чому
        socket.on('ACTION_ERROR', ({ message }: { message: string }) => {
            pushNotif(`⚠ ${message}`)
        })

        // Справжній стан здібності від сервера (виправляє оптимістичне "використано")
        socket.on('MY_ABILITY_UPDATE', ({ myAbility: ab }: { myAbility: AbilityCard | null }) => {
            setMyAbility(ab)
            setAbilityConfirm(null)
            setAbilityPhase(ab && !ab.used ? 'idle' : 'used')
        })

        socket.on('CARD_REVEALED', ({ playerId, category, value }: {
            playerId: string; category: CardCategory; value: string
        }) => {
            setRevealedCards(prev => ({
                ...prev,
                [playerId]: { ...prev[playerId], [category]: value }
            }))
        })

        socket.on('VOTE_STARTED', (payload?: { tiedCandidates?: string[] }) => {
            setPhase('vote')
            setMyVote('')
            setSelectedVoteTarget('')
            setVoteCount(null)
            setTiedCandidates(payload?.tiedCandidates || [])
            setRoundResult(null) // закриваємо оверлей нічиї якщо відкритий
            setReady(null)
        })

        socket.on('READY_UPDATE', (status: { readyIds: string[]; needed: number }) => {
            setReady(status)
        })

        socket.on('ROUND_RESULT', ({ tie, finalTie, tiedNames, eliminatedName, eliminatedCards, players, revealedCards, round, gameOver, survivors, revoteAvailable: rv, voteBreakdown, abilityEvents, roundLog, threat }) => {
            setPlayers(players)
            setRevealedCards(revealedCards)
            setRound(round)
            setPhase('game')
            setMyVote('')
            setSelectedVoteTarget('')
            setRevealsThisRound(0)
            setMyRevealedThisRound([])
            setSelectedCard(null)
            setIsBlockedReveal(false)
            setAbilityPhase(prev => prev === 'used' ? 'used' : 'idle')
            setVoteBlocked(false)
            if (!tie) setTiedCandidates([]) // скидаємо при виключенні
            // Новий результат закриває старі вибори (наприклад, сервер вирішив сам після таймауту)
            setRevoteAvailable(!!rv)
            setRevoteSelectCard(false)
            setRedirectChoices([])
            // Новий раунд: ніхто не готовий; більшість — як на сервері (живі й підключені)
            const aliveNow = Object.values(players as Record<string, Player>).filter(p => p.alive && p.connected !== false).length
            setReady({ readyIds: [], needed: Math.floor(aliveNow / 2) + 1 })
            setRoundResult({ tie, finalTie, tiedNames, eliminatedName, eliminatedCards, gameOver, survivors, allRevealedCards: revealedCards, allPlayers: players, voteBreakdown, abilityEvents, roundLog, threat })
        })

        socket.on('VOTE_COUNT', ({ voted, total }: { voted: number; total: number }) => {
            setVoteCount({ voted, total })
        })

        socket.on('MY_CARDS_UPDATE', ({ myCards: mc }: { myCards: typeof myCards }) => {
            setMyCards(mc)
        })

        socket.on('REVEALED_CARDS_UPDATE', ({ revealedCards: rc }: { revealedCards: RevealedCards }) => {
            setRevealedCards(rc)
        })

        socket.on('ABILITY_USED', ({ activatorName, abilityName }: {
            activatorId: string; activatorName: string; abilityName: string; abilityDesc: string
        }) => {
            pushNotif(`${activatorName}: ${abilityName}`)
        })

        socket.on('PEEK_RESULT', ({ targetName: tn, values }: { targetName: string; values: Record<string, string> }) => {
            setPeekResult({ targetName: tn, values })
        })

        socket.on('REDIRECT_CHOICE', ({ voters }: { voters: { id: string; name: string }[] }) => {
            setRedirectChoices(voters)
        })

        socket.on('REVOTE_AVAILABLE', () => {
            setRevoteAvailable(true)
        })

        socket.on('REVEAL_BLOCKED', () => {
            setIsBlockedReveal(true)
        })

        socket.on('PLAYERS_UPDATE', (updatedPlayers: Record<string, Player>) => {
            setPlayers(updatedPlayers)
        })

        socket.on('VOTE_BLOCKED', () => {
            setVoteBlocked(true)
        })

        socket.on('GAME_RESTARTED', () => {
            navigate('/lobby')
        })

        socket.on('ROOM_CLOSED', () => {
            useGameStore.getState().setRoomCode('')
            navigate('/home')
        })

        if (socket.connected) requestState()
        else socket.connect() // після оновлення сторінки сокет ще не підключений

        return () => {
            socket.off('connect', requestState)
            socket.off('disconnect')
            socket.off('ACTION_ERROR')
            socket.off('MY_ABILITY_UPDATE')
            socket.off('GAME_STARTED')
            socket.off('CARD_REVEALED')
            socket.off('VOTE_STARTED')
            socket.off('READY_UPDATE')
            socket.off('ROUND_RESULT')
            socket.off('VOTE_COUNT')
            socket.off('MY_CARDS_UPDATE')
            socket.off('REVEALED_CARDS_UPDATE')
            socket.off('ABILITY_USED')
            socket.off('PEEK_RESULT')
            socket.off('REDIRECT_CHOICE')
            socket.off('REVOTE_AVAILABLE')
            socket.off('REVEAL_BLOCKED')
            socket.off('VOTE_BLOCKED')
            socket.off('PLAYERS_UPDATE')
            socket.off('ROOM_CLOSED')
            socket.off('GAME_RESTARTED')
        }
    }, [navigate])

    function leaveGame() {
        socket.emit('LEAVE_ROOM', { roomCode })
        useGameStore.getState().setRoomCode('')
        navigate('/home')
    }

    function selectCard(cat: CardCategory) {
        if (!canRevealMore) return
        if (revealedCards[myId]?.[cat]) return
        setSelectedCard(cat)
    }

    function confirmReveal() {
        if (!selectedCard) return
        socket.emit('REVEAL_CARD', { roomCode, category: selectedCard })
        setRevealsThisRound(prev => prev + 1)
        setMyRevealedThisRound(prev => prev.includes(selectedCard) ? prev : [...prev, selectedCard])
        setSelectedCard(null)
    }

    function confirmVote() {
        if (!selectedVoteTarget || myVote) return
        setMyVote(selectedVoteTarget)
        socket.emit('VOTE', { roomCode, targetId: selectedVoteTarget })
    }

    function applyAbility() {
        if (!myAbility) return
        const ab = myAbility
        if (ab.target === 'none') {
            socket.emit('USE_ABILITY', { roomCode })
            setMyAbility(prev => prev ? { ...prev, used: true } : null)
            setAbilityPhase('used')
        } else if (ab.id === 'chain_reveal') {
            setAbilityPhase('select_category')
        } else if (ab.target === 'player') {
            setAbilityPhase('select_player')
        } else if (ab.target === 'player_category') {
            setAbilityPhase('select_player')
        } else if (ab.target === 'two_players') {
            setAbilityPhase('select_two_p1')
        }
    }

    function confirmAbilityPlayer(targetId: string) {
        if (!myAbility) return
        if (myAbility.id === 'chain_reveal') {
            const cat = abilityCategoryRef.current || abilityCategory
            setAbilityConfirm({
                targetId, category: cat as CardCategory,
                label: `${players[targetId]?.name} (${CAT_LABEL[cat]})`
            })
            return
        }
        if (myAbility.target === 'player_category') {
            setAbilityTarget1(targetId)
            setAbilityPhase('select_category')
        } else if (myAbility.target === 'two_players') {
            if (abilityPhase === 'select_two_p1') {
                setAbilityTarget1(targetId)
                setAbilityPhase('select_two_p2')
            } else {
                setAbilityConfirm({
                    targetId: abilityTarget1, target2Id: targetId,
                    label: `${players[abilityTarget1]?.name} і ${players[targetId]?.name}`
                })
            }
        } else {
            setAbilityConfirm({ targetId, label: players[targetId]?.name ?? '' })
        }
    }

    function confirmAbilityCategory(cat: CardCategory) {
        if (myAbility?.id === 'chain_reveal') {
            abilityCategoryRef.current = cat
            setAbilityCategory(cat)
            setAbilityPhase('select_player')
            return
        }
        setAbilityConfirm({
            targetId: abilityTarget1, category: cat,
            label: `${players[abilityTarget1]?.name} (${CAT_LABEL[cat]})`
        })
    }

    function fireAbility() {
        if (!abilityConfirm) return
        socket.emit('USE_ABILITY', { roomCode, targetId: abilityConfirm.targetId, target2Id: abilityConfirm.target2Id, category: abilityConfirm.category })
        setMyAbility(prev => prev ? { ...prev, used: true } : null)
        setAbilityPhase('used')
        setAbilityConfirm(null)
    }

    function handleRevote(openCategory: CardCategory) {
        socket.emit('USE_VETO_REVOTE', { roomCode, openCategory })
        setRevoteAvailable(false)
        setRevoteSelectCard(false)
        setMyAbility(prev => prev ? { ...prev, used: true } : null)
        setAbilityPhase('used')
    }

    const alivePlayers = Object.values(players).filter(p => p.alive)
    const me = players[myId]
    const amAlive = me?.alive ?? true
    const amHost = me?.isHost ?? false
    const amReady = !!ready?.readyIds.includes(myId)

    // Скільки карт можна відкрити цього раунду: закриті карти ÷ виключення, що лишились (1 або 2).
    // ТА САМА формула на сервері (maxRevealsPerRound у server/index.js) — міняти разом!
    const closedAtRoundStart = CATEGORIES.filter(cat => !revealedCards[myId]?.[cat]).length + revealsThisRound
    const eliminationsLeft = Math.max(1, alivePlayers.length - targetSurvivors)
    const maxRevealsThisRound = Math.min(2, Math.max(1, Math.ceil(closedAtRoundStart / eliminationsLeft)))
    const canRevealMore = revealsThisRound < maxRevealsThisRound && !isBlockedReveal
    // «Готовий» — лише після відкриття карти (якщо є що відкривати і не заблоковано)
    const hasClosedCards = CATEGORIES.some(cat => !revealedCards[myId]?.[cat])
    const mustRevealFirst = !amReady && revealsThisRound === 0 && hasClosedCards && !isBlockedReveal

    // Текстовий підсумок партії — для чату з друзями. Картки гравців не включаємо (у т.ч. 18+)
    async function shareResult() {
        if (!roundResult?.gameOver) return
        const lines = [
            '🏚 БУНКЕР — гра на виживання',
            disaster ? `Катастрофа: ${disaster}` : '',
            `У бункері: ${roundResult.survivors.join(', ')}`,
            ...(roundResult.roundLog ?? []).map(r => `Раунд ${r.round}: вибув(-ла) ${r.eliminatedName}`),
            roundResult.threat ? `Загроза: ${roundResult.threat}. Чи вистоять?` : '',
            'Зіграймо разом:',
        ].filter(Boolean)
        const result = await shareOrCopy(lines.join('\n'), window.location.origin)
        if (result === 'copied') setShareStatus('✓ Скопійовано — встав у чат')
        else if (result === 'failed') setShareStatus('Не вдалося поділитися — спробуй ще раз')
    }

    // Підказка «що робити зараз» — один конкретний наступний крок для мене
    function getNextStep(): string {
        if (redirectChoices.length > 0) return 'Обери, кого виключити замість тебе — на це 30 секунд'
        if (revoteAvailable && myAbility?.id === 'veto_revote' && !myAbility.used) {
            return 'Вирішуй: використати «Перевибори» чи прийняти виключення — на це 30 секунд'
        }
        if (!amAlive) return 'Тебе вигнано. Можна спостерігати й далі читати картки інших'
        if (phase === 'vote') {
            const progress = voteCount ? ` (${voteCount.voted}/${voteCount.total})` : ''
            if (voteBlocked) return `Цього раунду ти не голосуєш — тебе заблокували. Чекаємо інших${progress}`
            if (myVote) return `Голос прийнято. Чекаємо інших${progress}`
            if (selectedVoteTarget) return `Натисни «Підтвердити», щоб віддати голос за ${players[selectedVoteTarget]?.name ?? '…'}`
            if (tiedCandidates.length > 0) return 'Повторне голосування: натисни на картку одного з кандидатів'
            return 'Натисни на картку гравця, якого хочеш вигнати'
        }
        if (isBlockedReveal) return 'Цього раунду тобі заблокували відкриття карт — переконуй словами'
        if (mustRevealFirst) return 'Відкрий картку внизу, у «Мої картки», — тоді зможеш натиснути «Готовий»'
        const readyText = ready ? ` Готові: ${ready.readyIds.length} з ${ready.needed} потрібних.` : ''
        if (amReady) return `Ти серед готових. Голосування почнеться, коли готова більшість.${readyText}`
        return `Обговорюйте скільки завгодно. Коли захочеш голосувати — натисни «Готовий».${readyText}`
    }
    const nextStep = getNextStep()

    if (!loaded) return (
        <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text3)' }}>Завантаження гри...</div>
        </div>
    )

    return (
        <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

            {/* Підтвердження "Нове лобі" */}
            {showSurrenderConfirm && (
                <div className="overlay show">
                    <div className="overlay-inner" style={{ maxWidth: '400px' }}>
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--red2)', marginBottom: '12px' }}>ЗДАТИСЬ</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '24px' }}>
                            Ти добровільно виходиш із гри. Усі твої картки буде розкрито.
                        </div>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button className="btn red"
                                onClick={() => { socket.emit('SURRENDER', { roomCode }); setShowSurrenderConfirm(false) }}>
                                Так, здаюсь
                            </button>
                            <button className="btn grey" onClick={() => setShowSurrenderConfirm(false)}>Скасувати</button>
                        </div>
                    </div>
                </div>
            )}

            {showLeaveConfirm && (
                <div className="overlay show">
                    <div className="overlay-inner" style={{ maxWidth: '400px' }}>
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)', marginBottom: '12px' }}>ВИЙТИ З ГРИ?</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '24px', lineHeight: 1.5 }}>
                            Ти покинеш кімнату, і повернутися в цю партію вже не вийде.
                        </div>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button className="btn red" onClick={() => { setShowLeaveConfirm(false); leaveGame() }}>Так, вийти</button>
                            <button className="btn grey" onClick={() => setShowLeaveConfirm(false)}>Залишитись</button>
                        </div>
                    </div>
                </div>
            )}

            {showNewLobbyConfirm && (
                <div className="overlay show">
                    <div className="overlay-inner" style={{ maxWidth: '400px' }}>
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)', marginBottom: '12px' }}>НОВЕ ЛОБІ</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '24px' }}>
                            Зупинити гру і повернути всіх у лобі?
                        </div>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button className="btn green"
                                onClick={() => { socket.emit('RESTART_GAME', { roomCode }); setShowNewLobbyConfirm(false) }}>
                                Так
                            </button>
                            <button className="btn grey" onClick={() => setShowNewLobbyConfirm(false)}>Скасувати</button>
                        </div>
                    </div>
                </div>
            )}

            {/* КАТАСТРОФА */}
            {disaster && (
                <div style={{ background: 'var(--red2)', color: '#000', fontFamily: 'var(--font-mono)', fontSize: '11px', textAlign: 'center', padding: '6px', letterSpacing: '0.05em' }}>
                    ⚠ КАТАСТРОФА: {disaster}
                </div>
            )}

            {/* КАРТКА БУНКЕРА */}
            {bunker && <BunkerInfo bunker={bunker} />}

            {disconnected && (
                <div style={{ background: 'var(--surface2)', color: 'var(--text2)', fontFamily: 'var(--font-mono)', fontSize: '11px', textAlign: 'center', padding: '6px' }}>
                    Звʼязок із сервером втрачено — перепідключаємось...
                </div>
            )}

            {/* ШАПКА */}
            <div className="bunker-info">
                <div>
                    <div className="bi-label">Кімната</div>
                    <div className="bi-val">{roomCode}</div>
                </div>
                <div style={{ width: '1px', height: '30px', background: 'var(--border)' }} />
                <div>
                    <div className="bi-label">Раунд</div>
                    <div className="bi-val">{round}</div>
                </div>
                <div style={{ width: '1px', height: '30px', background: 'var(--border)' }} />
                <div>
                    <div className="bi-label">Вижити має</div>
                    <div className="bi-val">{targetSurvivors} <span style={{ fontSize: '12px', color: 'var(--text3)' }}>з {Object.keys(players).length}</span></div>
                </div>
                <div style={{ width: '1px', height: '30px', background: 'var(--border)' }} />
                <div>
                    <div className="bi-label">Живих</div>
                    <div className="bi-val" style={{ color: 'var(--green)' }}>{alivePlayers.length}</div>
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    {/* Головна дія раунду — велика і помітна */}
                    {phase === 'game' && amAlive && (
                        <button
                            className={`btn ready-main${amReady ? ' on' : ''}`}
                            onClick={() => socket.emit('TOGGLE_READY', { roomCode })}
                            disabled={mustRevealFirst}
                            aria-pressed={amReady}
                        >
                            {amReady ? '✓ Готовий' : mustRevealFirst ? 'Спершу відкрий картку' : 'Готовий до голосування'}
                            {ready && ` (${ready.readyIds.length}/${ready.needed})`}
                        </button>
                    )}
                    {!amAlive && (
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                            Тебе вигнано — ти спостерігаєш
                        </span>
                    )}
                    {/* Рідкісні дії — в меню, щоб не натиснути випадково поруч із «Готовий» */}
                    <div className="more-menu">
                        <button
                            className="btn sm grey"
                            aria-label="Інші дії"
                            aria-expanded={showMoreMenu}
                            onClick={() => setShowMoreMenu(v => !v)}
                        >
                            ⋯
                        </button>
                        {showMoreMenu && (
                            <div className="more-menu-list" role="menu" onClick={() => setShowMoreMenu(false)}>
                                {phase === 'game' && amAlive && (
                                    <button role="menuitem" className="danger" onClick={() => setShowSurrenderConfirm(true)}>
                                        🏳 Здатись
                                    </button>
                                )}
                                {amHost && (
                                    <button role="menuitem" onClick={() => setShowNewLobbyConfirm(true)}>
                                        ↺ Нове лобі
                                    </button>
                                )}
                                <button role="menuitem" onClick={() => setShowLeaveConfirm(true)}>
                                    ← Вийти з гри
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* ФАЗА */}
            <div className="phase-banner">
                {phase === 'vote'
                    ? `⚡ ГОЛОСУВАННЯ — кого виганяємо?${voteCount ? `  ${voteCount.voted}/${voteCount.total} проголосували` : ''}`
                    : `Раунд ${round} — відкривайте картки`}
                <div className="next-step" role="status">👉 {nextStep}</div>
            </div>

            {/* Нотифікації здібностей. Знизу справа — щоб не закривати кнопки в шапці.
                Контейнер є завжди: екранні читачі озвучують лише зміни вже наявної aria-live області */}
            <div role="status" aria-live="polite" style={{ position: 'fixed', bottom: '16px', right: '12px', left: '12px', zIndex: 200, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', pointerEvents: 'none' }}>
                {abilityNotifs.map(n => (
                    <div key={n.id} style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 12px 8px 10px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', maxWidth: '280px', display: 'flex', alignItems: 'flex-start', gap: '8px', pointerEvents: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
                        <span style={{ flex: 1 }}>{n.text.startsWith('⚠') ? n.text : `★ ${n.text}`}</span>
                        <button
                            type="button"
                            aria-label="Закрити сповіщення"
                            onClick={() => setAbilityNotifs(prev => prev.filter(x => x.id !== n.id))}
                            style={{ background: 'none', border: 'none', padding: '0 2px', cursor: 'pointer', color: 'var(--text3)', fontSize: '14px', lineHeight: 1, flexShrink: 0 }}
                        >
                            ✕
                        </button>
                    </div>
                ))}
            </div>

            {/* Redirect choice — вибір кого виключити */}
            {redirectChoices.length > 0 && (
                <div className="overlay show">
                    <div className="overlay-inner">
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '32px', color: 'var(--accent)' }}>ВЕТО: ПЕРЕНАПРАВЛЕННЯ</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '16px' }}>
                            Декілька людей голосували за тебе — кого виключити?<br />
                            Є 30 секунд, інакше вибір зробить випадок.
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {redirectChoices.map(p => (
                                <button key={p.id} className="btn red"
                                    onClick={() => { socket.emit('REDIRECT_CONFIRM', { roomCode, targetId: p.id }); setRedirectChoices([]) }}>
                                    {p.name ?? 'Гравець вийшов'}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Peek result — тільки ти бачиш */}
            {peekResult && (
                <div className="overlay show">
                    <div className="overlay-inner">
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: 'var(--accent)' }}>ПІДГЛЯДАННЯ</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '16px' }}>
                            Закриті карти гравця <span style={{ color: 'var(--accent)' }}>{peekResult.targetName}</span> (тільки ти бачиш):
                        </div>
                        <div className="elim-cards" style={{ marginBottom: '20px' }}>
                            {Object.entries(peekResult.values).map(([cat, val]) => (
                                <div key={cat} className="elim-card">
                                    <div className="ec-cat">{CAT_LABEL[cat] ?? cat}</div>
                                    <div className="ec-val">{val}</div>
                                </div>
                            ))}
                        </div>
                        <button className="btn" onClick={() => setPeekResult(null)}>Зрозуміло</button>
                    </div>
                </div>
            )}

            <div className="game-layout">

                {/* ГРАВЦІ */}
                <div className="table-area">
                    {Object.values(players).map(player => (
                        <div
                            key={player.id}
                            className={[
                                'player-card',
                                !player.alive ? 'eliminated' : '',
                                player.id === myId ? 'me' : '',
                                phase === 'vote' && amAlive && !myVote && player.alive && player.id !== myId &&
                                    (tiedCandidates.length === 0 || tiedCandidates.includes(player.id)) ? 'vote-target clickable' : '',
                                phase === 'vote' && tiedCandidates.length > 0 && !tiedCandidates.includes(player.id) && player.alive && player.id !== myId ? 'vote-excluded' : '',
                                phase === 'vote' && (selectedVoteTarget === player.id || myVote === player.id) ? 'vote-selected' : '',
                            ].join(' ')}
                            onClick={() => {
                                if (phase === 'vote' && amAlive && !myVote && player.alive && player.id !== myId &&
                                    (tiedCandidates.length === 0 || tiedCandidates.includes(player.id))) {
                                    setSelectedVoteTarget(player.id)
                                }
                            }}
                        >
                            <div className="pc-name">
                                <span>{player.name}{player.isHost ? ' 👑' : ''}</span>
                                <span style={{ display: 'flex', gap: '4px' }}>
                                    {player.id === myId && <span className="pc-you">ТИ</span>}
                                    {!player.alive && <span style={{ color: 'var(--red2)', fontSize: '11px' }}>✗ поза грою</span>}
                                </span>
                            </div>
                            {/* Стан гравця: хто готовий, хто відвалився, кого я обрала — не лише кольором, а й текстом */}
                            {player.alive && (
                                <div className="pc-badges">
                                    {phase === 'game' && ready?.readyIds.includes(player.id) && <span className="pc-badge ready">✓ готовий</span>}
                                    {player.connected === false && <span className="pc-badge offline">офлайн</span>}
                                    {phase === 'vote' && (myVote === player.id || (!myVote && selectedVoteTarget === player.id)) && (
                                        <span className="pc-badge choice">🎯 {myVote ? 'твій голос' : 'твій вибір'}</span>
                                    )}
                                </div>
                            )}
                            <div className="trait-list">
                                {CATEGORIES.map(cat => {
                                    const value = revealedCards[player.id]?.[cat]
                                    return (
                                        <div key={cat} className="trait">
                                            <span className="trait-cat">{CAT_LABEL[cat]}</span>
                                            <span className={`trait-val ${value ? 'revealed' : ''}`}>
                                                {value ?? '???'}
                                            </span>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>

                {/* МОЇ ДІЇ */}
                {amAlive && (
                    <div className="my-actions">
                        {phase === 'game' && (
                            <>
                                <h3>МОЇ КАРТКИ</h3>

                                {/* Блокування розкриття */}
                                {isBlockedReveal && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--red2)', marginBottom: '8px' }}>
                                        ✗ Цього раунду ти не можеш відкривати картки (заблоковано)
                                    </div>
                                )}

                                {/* Скільки ще можна відкрити цього раунду */}
                                {canRevealMore && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--accent)', marginBottom: '8px' }}>
                                        {revealsThisRound === 0
                                            ? `★ Цього раунду відкрий ${maxRevealsThisRound === 2 ? '1–2 картки' : '1 картку'} — після цього можна натиснути «Готовий»`
                                            : '★ Можна відкрити ще одну картку'}
                                    </div>
                                )}

                                {/* Підтвердження відкриття */}
                                {selectedCard ? (
                                    <div>
                                        <div style={{
                                            background: 'var(--surface2)', border: '1px solid var(--accent)',
                                            borderRadius: '4px', padding: '16px', maxWidth: '280px', marginBottom: '16px'
                                        }}>
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '9px', color: 'var(--text3)', textTransform: 'uppercase', marginBottom: '4px' }}>
                                                {CAT_LABEL[selectedCard]}
                                            </div>
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--accent)' }}>
                                                {myCards[selectedCard]}
                                            </div>
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text2)', marginTop: '8px' }}>
                                                Показати всім гравцям?
                                            </div>
                                        </div>
                                        <div className="action-row">
                                            <button className="btn green" onClick={confirmReveal}>
                                                OK — Відкрити
                                            </button>
                                            <button className="btn" onClick={() => setSelectedCard(null)}>Назад</button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="my-cards">
                                        {CATEGORIES.map(cat => {
                                            const isOpen = !!revealedCards[myId]?.[cat]
                                            const canClick = !isOpen && canRevealMore
                                            return (
                                                <div
                                                    key={cat}
                                                    className={`my-card-item ${isOpen ? 'open' : ''}`}
                                                    onClick={() => canClick && selectCard(cat)}
                                                    style={{ cursor: canClick ? 'pointer' : 'default', opacity: !canRevealMore && !isOpen ? 0.5 : 1 }}
                                                >
                                                    <div className="mci-cat">{CAT_LABEL[cat]}</div>
                                                    <div className="mci-val">{myCards[cat] ?? '?'}</div>
                                                    <div className={`mci-status ${isOpen ? 'open' : ''}`}>
                                                        {isOpen ? '✓ відкрита' : isBlockedReveal ? 'відкриття заблоковано' : !canRevealMore ? 'ліміт цього раунду' : 'натисни, щоб розкрити'}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                )}
                            </>
                        )}

                        {/* ЗДІБНІСТЬ */}
                        {abilitiesEnabled && phase === 'game' && (
                            <div style={{ marginTop: '16px', borderTop: '1px solid var(--border)', paddingTop: '14px' }}>
                                <h3 style={{ fontFamily: 'var(--font-title)', fontSize: 'clamp(13px,3vw,18px)', color: 'var(--accent)', marginBottom: '10px', letterSpacing: '0.05em' }}>
                                    ЗДІБНІСТЬ
                                </h3>

                                {/* Нема здібності */}
                                {!myAbility && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)' }}>
                                        У тебе немає карти здібності
                                    </div>
                                )}

                                {/* Використана */}
                                {myAbility?.used && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: '4px', padding: '10px' }}>
                                        ✓ Здібність вже використана
                                    </div>
                                )}

                                {/* Закрита — показуємо "?" */}
                                {myAbility && !myAbility.used && abilityPhase === 'idle' && (
                                    <div
                                        style={{ background: 'var(--surface2)', border: '2px solid var(--accent)', borderRadius: '6px', padding: '20px 14px', cursor: 'pointer', textAlign: 'center' }}
                                        onClick={() => setAbilityPhase('viewing')}
                                    >
                                        <div style={{ fontFamily: 'var(--font-title)', fontSize: '42px', color: 'var(--accent)', lineHeight: 1 }}>★</div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginTop: '8px' }}>ЗДІБНІСТЬ</div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginTop: '4px' }}>натисни, щоб відкрити</div>
                                    </div>
                                )}

                                {/* Переглядаємо — confirm/cancel */}
                                {myAbility && !myAbility.used && abilityPhase === 'viewing' && (
                                    <div style={{ background: 'var(--surface2)', border: '2px solid var(--accent)', borderRadius: '6px', padding: '16px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>{myAbility.category}</div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--accent)', marginBottom: '10px', fontWeight: 'bold' }}>{myAbility.name}</div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '18px', lineHeight: 1.6 }}>{myAbility.desc}</div>
                                        {myAbility.timing === 'post_elimination' && (
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginBottom: '12px' }}>
                                                Спрацює автоматично, якщо тебе виключать голосуванням
                                            </div>
                                        )}
                                        <div className="action-row">
                                            {myAbility.timing === 'game' && (
                                                <button className="btn sm" onClick={applyAbility}>★ Застосувати</button>
                                            )}
                                            <button className="btn sm grey" onClick={() => setAbilityPhase('idle')}>Назад</button>
                                        </div>
                                    </div>
                                )}

                                {/* Підтвердження застосування */}
                                {abilityConfirm && myAbility && (
                                    <div style={{ background: 'var(--surface2)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '14px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '12px', lineHeight: 1.5 }}>
                                            Застосувати <span style={{ color: 'var(--accent)' }}>{myAbility.name}</span> на <span style={{ color: 'var(--accent)' }}>{abilityConfirm.label}</span>?
                                        </div>
                                        <div className="action-row">
                                            <button className="btn sm green" onClick={fireAbility}>
                                                Підтвердити
                                            </button>
                                            <button className="btn sm grey" onClick={() => setAbilityConfirm(null)}>Назад</button>
                                        </div>
                                    </div>
                                )}

                                {/* Вибір гравця */}
                                {!abilityConfirm && myAbility && !myAbility.used && (abilityPhase === 'select_player' || abilityPhase === 'select_two_p1' || abilityPhase === 'select_two_p2') && (() => {
                                    const availablePlayers = Object.values(players).filter(p => {
                                        if (!p.alive || p.id === myId) return false
                                        if (abilityPhase === 'select_two_p2' && p.id === abilityTarget1) return false
                                        if (myAbility.id === 'chain_reveal' && abilityCategory) {
                                            return !revealedCards[p.id]?.[abilityCategory as CardCategory]
                                        }
                                        return true
                                    })
                                    return (
                                    <div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', marginBottom: '10px' }}>
                                            {abilityPhase === 'select_two_p2'
                                                ? `Перший: ${players[abilityTarget1]?.name} — обери другого:`
                                                : myAbility.id === 'chain_reveal'
                                                ? `Кому відкрити ${CAT_LABEL[abilityCategory]}?`
                                                : 'Обери гравця:'}
                                        </div>
                                        {myAbility.id === 'chain_reveal' && availablePlayers.length === 0 ? (
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginBottom: '10px' }}>
                                                У всіх гравців ця картка вже відкрита
                                            </div>
                                        ) : (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                {availablePlayers.map(p => (
                                                    <button key={p.id} className="btn sm" onClick={() => confirmAbilityPlayer(p.id)}>
                                                        {p.name}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        <button className="btn sm grey" style={{ marginTop: '8px' }} onClick={() => {
                                            if (myAbility.id === 'chain_reveal') {
                                                abilityCategoryRef.current = ''
                                                setAbilityCategory('')
                                                setAbilityPhase('select_category')
                                            } else {
                                                setAbilityPhase('viewing')
                                            }
                                        }}>Назад</button>
                                    </div>
                                    )
                                })()}

                                {/* Вибір категорії */}
                                {!abilityConfirm && myAbility && !myAbility.used && abilityPhase === 'select_category' && (
                                    <div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', marginBottom: '10px' }}>
                                            {myAbility.id === 'chain_reveal' ? 'Яку свою картку передати гравцю?' : 'Обери категорію для обміну:'}
                                        </div>
                                        {myAbility.id === 'chain_reveal' && myRevealedThisRound.length === 0 && (
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', marginBottom: '10px' }}>
                                                Спочатку відкрий свою картку цього раунду
                                            </div>
                                        )}
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                            {(myAbility.id === 'chain_reveal' ? myRevealedThisRound : CATEGORIES.filter(cat => !revealedCards[myId]?.[cat])).map(cat => (
                                                <button key={cat} className="btn sm" onClick={() => confirmAbilityCategory(cat as CardCategory)}>
                                                    {CAT_LABEL[cat]}
                                                </button>
                                            ))}
                                        </div>
                                        <button className="btn sm grey" style={{ marginTop: '8px' }} onClick={() => setAbilityPhase(myAbility?.id === 'chain_reveal' ? 'viewing' : 'select_player')}>Назад</button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* VETO REVOTE — якщо тебе виключили і є здібність */}

                        {phase === 'vote' && (
                            <>
                                <h3>ГОЛОСУВАННЯ</h3>
                                {voteBlocked ? (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--red2)', border: '1px solid var(--red2)', borderRadius: '4px', padding: '10px' }}>
                                        ✗ Тебе заблоковано — цього раунду ти не голосуєш
                                    </div>
                                ) : myVote ? (
                                    <div className="voted-badge">✓ Голос зараховано — чекаємо інших...</div>
                                ) : selectedVoteTarget ? (
                                    <div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '12px' }}>
                                            Вигнати: <span style={{ color: 'var(--red2)' }}>{players[selectedVoteTarget]?.name}</span>?
                                        </div>
                                        <div className="vote-confirm">
                                            <button className="btn red" onClick={confirmVote}>
                                                Підтвердити
                                            </button>
                                            <button className="btn" onClick={() => setSelectedVoteTarget('')}>Назад</button>
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)' }}>
                                        Натисни на картку гравця вгорі щоб проголосувати
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* ОВЕРЛЕЙ РЕЗУЛЬТАТУ РАУНДУ */}
            {roundResult && (
                <div className="overlay show">
                    <div className="overlay-inner">
                        {roundResult.gameOver ? (
                            <>
                                <div className="winner-title">БУНКЕР ВРЯТОВАНИЙ!</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '12px' }}>Вижили:</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
                                    {roundResult.survivors.map(name => (
                                        <div key={name} style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 16px', fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--accent)' }}>{name}</div>
                                    ))}
                                </div>
                                {roundResult.threat && (
                                    <div style={{ width: '100%', border: '1px solid var(--red2)', borderRadius: '4px', padding: '12px 14px', marginBottom: '16px', background: 'rgba(0,0,0,0.25)' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--red2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>
                                            ⚠ Загроза в бункері
                                        </div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text)', marginBottom: '8px' }}>
                                            {roundResult.threat}
                                        </div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', lineHeight: 1.5 }}>
                                            Подивіться на карти тих, хто вижив, і на бункер. Чи впорається така команда? Обговоріть разом!
                                        </div>
                                    </div>
                                )}
                                {roundResult.roundLog && roundResult.roundLog.length > 0 && (
                                    <div style={{ width: '100%', marginBottom: '16px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px' }}>
                                            — Хроніка раундів —
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {roundResult.roundLog.map((entry, i) => (
                                                <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)' }}>
                                                    <span style={{ color: 'var(--text3)' }}>Раунд {entry.round}: </span>
                                                    <span style={{ color: 'var(--red2)' }}>вибув {entry.eliminatedName}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Картки всіх гравців</div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', width: '100%' }}>
                                    {Object.values(roundResult.allPlayers ?? {}).map(player => (
                                        <div key={player.id} style={{ background: 'var(--surface)', border: `1px solid ${player.alive ? 'var(--accent)' : 'var(--border)'}`, borderRadius: '4px', padding: '10px 12px' }}>
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: player.alive ? 'var(--accent)' : 'var(--text3)', marginBottom: '8px' }}>
                                                {player.name}{player.alive ? ' 🏆' : ' (вибув)'}
                                            </div>
                                            <div className="elim-cards" style={{ marginBottom: 0 }}>
                                                {CATEGORIES.map(cat => (
                                                    <div key={cat} className="elim-card" style={{ borderColor: player.alive ? 'var(--accent)' : 'var(--border)' }}>
                                                        <div className="ec-cat">{CAT_LABEL[cat]}</div>
                                                        <div className="ec-val">{roundResult.allRevealedCards?.[player.id]?.[cat] ?? '—'}</div>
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
                                    {amHost && (
                                        <button className="btn green" onClick={() => socket.emit('RESTART_GAME', { roomCode })}>
                                            Грати знову
                                        </button>
                                    )}
                                    <button className="btn" onClick={shareResult}>📤 Поділитися результатом</button>
                                    <button className="btn grey" onClick={leaveGame}>На головну</button>
                                </div>
                                {shareStatus && (
                                    <div role="status" style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', marginTop: '8px' }}>
                                        {shareStatus}
                                    </div>
                                )}
                            </>
                        ) : roundResult.tie ? (
                            <>
                                <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '40px', color: 'var(--accent)', letterSpacing: '0.1em' }}>НІЧИЯ!</h2>

                                {roundResult.finalTie ? (
                                    <>
                                        <div className="elim-name" style={{ fontSize: '14px' }}>Двічі нічия — ніхто не вибуває цього разу</div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                            Гравці відкривають картки і голосування починається заново без обмежень
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="elim-name" style={{ fontSize: '14px' }}>Голоси розділились</div>
                                        {roundResult.tiedNames && roundResult.tiedNames.length > 0 && (
                                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', marginBottom: '8px' }}>
                                                На волоску: {roundResult.tiedNames.join(', ')}
                                            </div>
                                        )}
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginBottom: '16px', lineHeight: 1.6 }}>
                                            Повторне голосування — тільки між ними
                                        </div>
                                    </>
                                )}

                                {roundResult.voteBreakdown && roundResult.voteBreakdown.length > 0 && (
                                    <div style={{ width: '100%', marginBottom: '14px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>
                                            — ХТО ЗА КОГО ГОЛОСУВАВ —
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {roundResult.voteBreakdown.map((v, i) => (
                                                <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)' }}>
                                                    <span style={{ color: 'var(--accent)' }}>{v.voterName}</span>
                                                    <span style={{ color: 'var(--text3)' }}> → </span>
                                                    <span style={{ color: 'var(--red2)' }}>{v.targetName}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {roundResult.abilityEvents && roundResult.abilityEvents.length > 0 && (
                                    <div style={{ width: '100%', marginBottom: '14px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>
                                            — ЗДІБНОСТІ РАУНДУ —
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {roundResult.abilityEvents.map((e, i) => (
                                                <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)' }}>
                                                    <span style={{ color: 'var(--accent)' }}>★ {e.activatorName}</span>
                                                    <span style={{ color: 'var(--text3)' }}>: </span>
                                                    <span>{e.abilityName}</span>
                                                    {e.targetName && <span style={{ color: 'var(--text3)' }}> → <span style={{ color: 'var(--accent)' }}>{e.targetName}</span></span>}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {!roundResult.finalTie && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text3)', marginBottom: '10px' }}>
                                        Кандидати можуть виправдатись. Повторне голосування почнеться, коли більшість натисне «Готовий до голосування».
                                    </div>
                                )}
                                {/* Кожен закриває сам; голосування стартує через кнопку готовності */}
                                <button className="btn" onClick={() => setRoundResult(null)}>Зрозуміло</button>
                            </>
                        ) : (
                            <>
                                <h2>ВИБУВАЄ</h2>
                                <div className="elim-name">{roundResult.eliminatedName}</div>
                                {roundResult.eliminatedCards ? (
                                    <div className="elim-cards">
                                        {CATEGORIES.map(cat => (
                                            <div key={cat} className="elim-card">
                                                <div className="ec-cat">{CAT_LABEL[cat]}</div>
                                                <div className="ec-val">{roundResult.eliminatedCards?.[cat] ?? '—'}</div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    // Гравець може повернутися через «Перевибори» — його карти поки таємні
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '12px' }}>
                                        Карти відкриються, коли виключення стане остаточним
                                    </div>
                                )}
                                {revoteAvailable && (
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 12px', marginBottom: '12px' }}>
                                        ★ У виключеного гравця є здібність — перевибори можливі
                                    </div>
                                )}
                                {roundResult.voteBreakdown && roundResult.voteBreakdown.length > 0 && (
                                    <div style={{ width: '100%', marginBottom: '14px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>
                                            — ХТО ЗА КОГО ГОЛОСУВАВ —
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {roundResult.voteBreakdown.map((v, i) => (
                                                <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)' }}>
                                                    <span style={{ color: 'var(--accent)' }}>{v.voterName}</span>
                                                    <span style={{ color: 'var(--text3)' }}> → </span>
                                                    <span style={{ color: 'var(--red2)' }}>{v.targetName}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {roundResult.abilityEvents && roundResult.abilityEvents.length > 0 && (
                                    <div style={{ width: '100%', marginBottom: '14px' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>
                                            — ЗДІБНОСТІ РАУНДУ —
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {roundResult.abilityEvents.map((e, i) => (
                                                <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)' }}>
                                                    <span style={{ color: 'var(--accent)' }}>★ {e.activatorName}</span>
                                                    <span style={{ color: 'var(--text3)' }}>: </span>
                                                    <span>{e.abilityName}</span>
                                                    {e.targetName && <span style={{ color: 'var(--text3)' }}> → <span style={{ color: 'var(--accent)' }}>{e.targetName}</span></span>}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                <button className="btn" onClick={() => setRoundResult(null)}>Продовжити</button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* VETO REVOTE — окремий оверлей, показується після закриття "ВИБУВАЄ" */}
            {/* Показуємо одразу, поверх результату раунду: на рішення лише 30 с */}
            {revoteAvailable && myAbility?.id === 'veto_revote' && !myAbility.used && (
                <div className="overlay show">
                    <div className="overlay-inner">
                        <h2 style={{ fontFamily: 'var(--font-title)', fontSize: '36px', color: 'var(--accent)', marginBottom: '8px' }}>ВЕТО: ПЕРЕВИБОРИ</h2>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '20px', lineHeight: 1.6 }}>
                            Тебе виключили, але у тебе є здібність.<br />
                            Відкрий одну закриту карту — і почнеться повторне голосування.<br />
                            Є 30 секунд, інакше виключення стане остаточним.
                        </div>
                        {!revoteSelectCard ? (
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                <button className="btn green" onClick={() => setRevoteSelectCard(true)}>
                                    Використати здібність
                                </button>
                                <button className="btn grey" onClick={() => { socket.emit('DECLINE_REVOTE', { roomCode }); setRevoteAvailable(false) }}>
                                    Прийняти виключення
                                </button>
                            </div>
                        ) : (
                            <>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', marginBottom: '12px' }}>Яку карту відкрити?</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    {CATEGORIES.filter(cat => !revealedCards[myId]?.[cat]).map(cat => (
                                        <button key={cat} className="btn sm" onClick={() => handleRevote(cat as CardCategory)}>
                                            {CAT_LABEL[cat]}
                                        </button>
                                    ))}
                                </div>
                                <button className="btn sm grey" style={{ marginTop: '12px' }} onClick={() => setRevoteSelectCard(false)}>Назад</button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
