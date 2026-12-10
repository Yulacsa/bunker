import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGameStore } from '../store/gameStore'
import socket from '../lib/socket'
import type { Player, CardCategory, AbilityCard } from '../types'
import { CATEGORIES, HintsContext } from '../game/data'
import type { AbilityStats, CardValues, GamePhase, JustRevealed, ReadyStatus, RevealedCards, RoundResult, Threat, TieChoice, TieDecision } from '../game/data'
import BunkerInfo from '../components/game/BunkerInfo'
import ThreatBanner, { ThreatSignBanner } from '../components/game/ThreatBanner'
import OutsideNewsBanner from '../components/game/OutsideNewsBanner'
import ConfirmDialog from '../components/game/ConfirmDialog'
import GameHeader from '../components/game/GameHeader'
import Notifications from '../components/game/Notifications'
import type { Notification } from '../components/game/Notifications'
import PlayerCard from '../components/game/PlayerCard'
import MyCardsPanel from '../components/game/MyCardsPanel'
import AbilityPanel from '../components/game/AbilityPanel'
import type { AbilityUse } from '../components/game/AbilityPanel'
import VotePanel from '../components/game/VotePanel'
import RoundResultOverlay from '../components/game/RoundResultOverlay'
import { PeekOverlay, RedirectOverlay, RevoteOverlay } from '../components/game/AbilityOverlays'
import PlayerExtras from '../components/game/PlayerExtras'
import RulesModal from '../components/RulesModal'
import MobileActionBar from '../components/game/MobileActionBar'
import { getAttention } from '../lib/attention'
import { useMarks } from '../game/notes'
import { useChat } from '../game/chat'
import Chat from '../components/Chat'
import EliminatedPlayers from '../components/game/EliminatedPlayers'
import KickDialog from '../components/game/KickDialog'
import { rememberRoomClosed } from '../lib/roomClosed'
import type { RoomClosedInfo } from '../lib/roomClosed'
import TieDecisionPanel from '../components/game/TieDecisionPanel'
import { useT, tNow, useDocumentLang } from '../i18n'


// Скільки карток гравців у ряд, щоб останній ряд був якомога повніший: 8 гравців — 4 + 4, а не 5 + 3
function bestColumns(count: number, max: number): number {
    if (count <= max) return Math.max(count, 2)
    const empty = (cols: number) => (cols - count % cols) % cols
    let best = max
    for (let cols = max - 1; cols >= 3; cols--) if (empty(cols) < empty(best)) best = cols
    return best
}
const tableColumns = (count: number) => ({ '--cols-m': bestColumns(count, 4), '--cols-l': bestColumns(count, 5) }) as CSSProperties

type Confirm = 'surrender' | 'leave' | 'newLobby' | 'kick' | null

// Що з відповіді сервера (ROUND_RESULT) показує оверлей результату раунду
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRoundResult = (r: any): RoundResult => ({
    tie: r.tie, tieDecision: r.tieDecision, tiedNames: r.tiedNames,
    eliminatedName: r.eliminatedName, eliminatedCards: r.eliminatedCards,
    gameOver: r.gameOver, survivors: r.survivors,
    allRevealedCards: r.revealedCards, allPlayers: r.players,
    voteCounts: r.voteCounts, abilityEvents: r.abilityEvents,
    roundLog: r.roundLog, threat: r.threat, threatVerdict: r.threatVerdict, outside: r.outside, epilogue: r.epilogue,
    eliminatedAbility: r.eliminatedAbility,
})

// Екран гри. Тут — стан партії і звʼязок із сервером; як це виглядає — у components/game/*
export default function GamePage() {
    const navigate = useNavigate()
    const t = useT()
    useDocumentLang()
    const roomCode = useGameStore(s => s.roomCode)
    const disaster = useGameStore(s => s.disaster)
    const bunker = useGameStore(s => s.bunker)
    const myId = useGameStore(s => s.myId)
    const notifIdRef = useRef(0)
    // Мої позначки про гравців — лише в цьому браузері
    const { marks, setMark } = useMarks(roomCode)

    const chat = useChat()
    const [isPublic, setIsPublic] = useState(false)

    const [loaded, setLoaded] = useState(false)
    const [players, setPlayers] = useState<Record<string, Player>>({})
    const [myCards, setMyCards] = useState<CardValues>({})
    const [revealedCards, setRevealedCards] = useState<RevealedCards>({})
    const [targetSurvivors, setTargetSurvivors] = useState(0)
    const [round, setRound] = useState(1)
    const [phase, setPhase] = useState<GamePhase>('game')
    const [disconnected, setDisconnected] = useState(false)

    // Відкриття карт
    const [revealsThisRound, setRevealsThisRound] = useState(0)
    const [myRevealedThisRound, setMyRevealedThisRound] = useState<CardCategory[]>([])
    const [isBlockedReveal, setIsBlockedReveal] = useState(false)
    const [justRevealed, setJustRevealed] = useState<JustRevealed>(null)

    // Здібності
    const [myAbility, setMyAbility] = useState<AbilityCard | null>(null)
    const [abilitiesEnabled, setAbilitiesEnabled] = useState(false)
    const [abilityStats, setAbilityStats] = useState<AbilityStats | null>(null)

    // Опис катастрофи, підказка про загрозу (посеред гри) і сама загроза (перед останнім раундом)
    const [disasterDesc, setDisasterDesc] = useState('')
    // Шапку (опис катастрофи й бункер) на телефоні можна згорнути — тоді картки гравців ближче. Вибір памʼятаємо
    const [topCollapsed, setTopCollapsed] = useState(() => localStorage.getItem('bunker.topCollapsed') === '1')
    const toggleTop = () => setTopCollapsed(v => { localStorage.setItem('bunker.topCollapsed', v ? '0' : '1'); return !v })
    const [threatSign, setThreatSign] = useState('')
    const [threat, setThreat] = useState<Threat | null>(null)
    // Пояснення незрозумілих карток (кнопка ⓘ)
    const [hints, setHints] = useState<Record<string, string>>({})
    // Звістки ззовні (правда чи ні — дізнаються в кінці)
    const [outsideNews, setOutsideNews] = useState<string[]>([])
    const [peekResult, setPeekResult] = useState<{ targetName: string; values: Record<string, string> } | null>(null)
    // Підглянуті картки інших: лишаються на їхніх картках до кінця гри, бачу лише я
    const [peeked, setPeeked] = useState<RevealedCards>({})
    const [redirectChoices, setRedirectChoices] = useState<{ id: string; name: string }[]>([])
    const [revoteAvailable, setRevoteAvailable] = useState(false)

    // Голосування
    const [ready, setReady] = useState<ReadyStatus | null>(null)
    const [myVote, setMyVote] = useState('')
    const [selectedVoteTarget, setSelectedVoteTarget] = useState('')
    const [voteCount, setVoteCount] = useState<{ voted: number; total: number; waitingIds?: string[] } | null>(null)
    const [voteBlocked, setVoteBlocked] = useState(false)
    const [tiedCandidates, setTiedCandidates] = useState<string[]>([])

    // Оверлеї й сповіщення
    const [roundResult, setRoundResult] = useState<RoundResult | null>(null)
    const [confirm, setConfirm] = useState<Confirm>(null)
    const [notifications, setNotifications] = useState<Notification[]>([])
    const [tieDecision, setTieDecision] = useState<TieDecision | null>(null)
    const [showRules, setShowRules] = useState(false)
    // Міняється на кожен новий стан від сервера — скидає внутрішній стан панелей (вибір картки, здібності)
    const [panelsKey, setPanelsKey] = useState(0)

    useEffect(() => {
        if (!useGameStore.getState().roomCode) { navigate('/home'); return }

        // Сповіщення зникають самі за 8 секунд (або раніше по ✕)
        const pushNotif = (text: string) => {
            const id = ++notifIdRef.current
            setNotifications(prev => [...prev, { id, text }])
            setTimeout(() => setNotifications(prev => prev.filter(n => n.id !== id)), 8000)
        }
        let highlightTimer: ReturnType<typeof setTimeout> | undefined

        // Повний стан від сервера — і при першому вході, і після оновлення сторінки / розриву
        socket.on('GAME_STARTED', (s) => {
            setLoaded(true)
            setIsPublic(!!s.isPublic)
            setMyCards(s.myCards)
            setPlayers(s.players)
            setRevealedCards(s.revealedCards)
            setTargetSurvivors(s.targetSurvivors)
            setRound(s.round)
            const revealedNow: CardCategory[] = s.myRevealedThisRound ?? []
            setRevealsThisRound(revealedNow.length)
            setMyRevealedThisRound(revealedNow)
            setMyAbility(s.myAbility ?? null)
            setPeeked(s.peeked ?? {})
            setHints(s.hints ?? {})
            setAbilitiesEnabled(!!s.abilitiesEnabled)
            setAbilityStats(s.abilityStats ?? null)
            setDisasterDesc(s.disasterDesc ?? '')
            setThreatSign(s.threatSign ?? '')
            setThreat(s.threat ?? null)
            setOutsideNews(s.outsideNews ?? [])
            setIsBlockedReveal(!!s.blockedReveal)
            setPhase(s.phase === 'vote' ? 'vote' : 'game')
            setTiedCandidates(s.tiedCandidates ?? [])
            setTieDecision(s.tieDecision ?? null)
            setMyVote(s.myVote ?? '')
            setVoteBlocked(!!s.voteBlocked)
            setVoteCount(s.voteCount ?? null)
            setRedirectChoices(s.redirectChoices ?? [])
            setRevoteAvailable(!!s.revoteAvailable)
            setReady(s.ready ?? null)
            setPanelsKey(k => k + 1)
            if (s.disaster) useGameStore.getState().setDisaster(s.disaster)
            if (s.bunker) useGameStore.getState().setBunker(s.bunker)
            // Оновили сторінку, поки висів результат раунду — показуємо його знову
            if (s.lastRoundResult && !s.finalResult) setRoundResult(toRoundResult(s.lastRoundResult))
            // Гра вже закінчилась (наприклад, оновили сторінку на фінальному екрані)
            if (s.finalResult) {
                setRoundResult({
                    tie: false, gameOver: true,
                    survivors: s.finalResult.survivors,
                    roundLog: s.finalResult.roundLog,
                    threat: s.finalResult.threat,
                    threatVerdict: s.finalResult.threatVerdict,
                    epilogue: s.finalResult.epilogue,
                    outside: s.finalResult.outside,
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
        socket.on('ACTION_ERROR', ({ message }: { message: string }) => pushNotif(`⚠ ${message}`))

        // Справжній стан здібності від сервера (виправляє оптимістичне "використано")
        socket.on('MY_ABILITY_UPDATE', ({ myAbility: ab }: { myAbility: AbilityCard | null }) => {
            setMyAbility(ab)
            setPanelsKey(k => k + 1)
        })

        socket.on('CARD_REVEALED', ({ playerId, category, value }: { playerId: string; category: CardCategory; value: string }) => {
            setRevealedCards(prev => ({ ...prev, [playerId]: { ...prev[playerId], [category]: value } }))
            // Коротко підсвічуємо щойно відкриту картку — у грі на 8+ людей інакше не помітно
            setJustRevealed({ playerId, category })
            clearTimeout(highlightTimer)
            highlightTimer = setTimeout(() => setJustRevealed(null), 2500)
        })

        socket.on('VOTE_STARTED', (payload?: { tiedCandidates?: string[] }) => {
            setPhase('vote')
            setRevoteAvailable(false)
            setMyVote('')
            setSelectedVoteTarget('')
            setVoteCount(null)
            setTiedCandidates(payload?.tiedCandidates || [])
            setRoundResult(null) // закриваємо оверлей нічиї, якщо відкритий
            setReady(null)
            getAttention(tNow('⚡ Голосування! — БУНКЕР'))
        })

        socket.on('READY_UPDATE', (status: ReadyStatus) => setReady(status))

        socket.on('ROUND_RESULT', (r) => {
            setPlayers(r.players)
            setRevealedCards(r.revealedCards)
            setRound(r.round)
            setPhase('game')
            setMyVote('')
            setSelectedVoteTarget('')
            // Хтось здався посеред раунду — раунд той самий, відкрите цього раунду лишається
            if (!r.midRound) {
                setRevealsThisRound(0)
                setMyRevealedThisRound([])
                setIsBlockedReveal(false)
                setVoteBlocked(false)
                setReady(null) // готовність нового раунду одразу надішле сервер (READY_UPDATE)
            }
            if (!r.tie) setTiedCandidates([]) // скидаємо при виключенні
            // Новий результат закриває старі вибори (наприклад, сервер вирішив сам після таймауту)
            setRevoteAvailable(!!r.revoteAvailable)
            setRedirectChoices([])
            setPanelsKey(k => k + 1)
            if (r.eliminatedId && r.eliminatedId === useGameStore.getState().myId) {
                getAttention(tNow('✗ Тебе виключили — БУНКЕР'), [120, 60, 120])
            } else if (r.gameOver) {
                getAttention(tNow('🏁 Гру завершено — БУНКЕР'))
            }
            setRoundResult(toRoundResult(r))
        })

        // Нічия: усі обирають, що далі
        socket.on('TIE_DECISION', (d: TieDecision) => {
            // myChoice сервер шле лише особисто — у спільних оновленнях зберігаємо свій вибір
            setTieDecision(prev => ({ ...d, myChoice: d.myChoice !== undefined ? d.myChoice : prev?.myChoice ?? null }))
            setPhase('game')
        })
        socket.on('MY_TIE_CHOICE', ({ choice }: { choice: TieChoice }) => {
            setTieDecision(prev => prev ? { ...prev, myChoice: choice } : prev)
        })
        socket.on('TIE_DECIDED', (r: { choice: TieChoice; round: number; tiedNames?: string[] }) => {
            setTieDecision(null)
            setRound(r.round)
            if (r.choice === 'skip') {
                setTiedCandidates([])
                pushNotif(tNow('⏭ Раунд пропущено — ніхто не вибуває. Відкривайте картки далі'))
            } else if (r.choice === 'revote') {
                pushNotif(r.tiedNames?.length
                    ? tNow('🔁 Переголосування: лише між {names}. Коли більшість готова — голосуємо', { names: r.tiedNames.join(', ') })
                    : tNow('🔁 Переголосування. Коли більшість готова — голосуємо'))
            }
        })

        socket.on('ABILITY_STATS', (st: AbilityStats) => setAbilityStats(st))
        socket.on('OUTSIDE_NEWS', ({ text }: { text: string }) => {
            setOutsideNews(prev => [...prev, text])
            pushNotif(tNow('📻 Звістка ззовні: {text}', { text }))
        })
        socket.on('THREAT_SIGN', ({ text }: { text: string }) => {
            setThreatSign(text)
            pushNotif(tNow('🔎 Підказка про загрозу: {text}', { text }))
        })
        socket.on('THREAT_REVEALED', (th: Threat) => {
            setThreat(th)
            pushNotif(tNow('⚠ Загроза в бункері: {text}', { text: th.text }))
        })
        socket.on('VOTE_COUNT', (c: { voted: number; total: number; waitingIds: string[] }) => setVoteCount(c))
        socket.on('MY_CARDS_UPDATE', ({ myCards: mc }: { myCards: CardValues }) => setMyCards(mc))
        socket.on('REVEALED_CARDS_UPDATE', ({ revealedCards: rc }: { revealedCards: RevealedCards }) => setRevealedCards(rc))
        socket.on('ABILITY_USED', ({ activatorName, abilityName }: { activatorName: string; abilityName: string }) => {
            pushNotif(`${activatorName}: ${abilityName}`)
        })
        socket.on('PEEK_RESULT', (p: { targetId: string; targetName: string; values: Record<string, string> }) => {
            setPeekResult({ targetName: p.targetName, values: p.values })
            setPeeked(prev => ({ ...prev, [p.targetId]: { ...prev[p.targetId], ...p.values } }))
        })
        socket.on('REDIRECT_CHOICE', ({ voters }: { voters: { id: string; name: string }[] }) => {
            setRedirectChoices(voters)
            getAttention(tNow('⏳ Твій вибір! — БУНКЕР'), [200, 100, 200])
        })
        socket.on('REVOTE_AVAILABLE', () => {
            setRevoteAvailable(true)
            getAttention(tNow('⏳ Твій вибір! — БУНКЕР'), [200, 100, 200])
        })
        socket.on('REVEAL_BLOCKED', () => setIsBlockedReveal(true))
        socket.on('PLAYERS_UPDATE', (updated: Record<string, Player>) => setPlayers(updated))
        socket.on('VOTE_BLOCKED', () => setVoteBlocked(true))
        socket.on('GAME_RESTARTED', () => navigate('/lobby'))
        socket.on('ROOM_CLOSED', (info: RoomClosedInfo) => {
            rememberRoomClosed(info)
            navigate('/home')
        })

        if (socket.connected) requestState()
        else socket.connect() // після оновлення сторінки сокет ще не підключений

        return () => {
            clearTimeout(highlightTimer)
            socket.off('connect', requestState)
            for (const ev of ['disconnect', 'ACTION_ERROR', 'MY_ABILITY_UPDATE', 'GAME_STARTED', 'CARD_REVEALED', 'VOTE_STARTED',
                'READY_UPDATE', 'ROUND_RESULT', 'VOTE_COUNT', 'MY_CARDS_UPDATE', 'REVEALED_CARDS_UPDATE', 'ABILITY_USED',
                'PEEK_RESULT', 'REDIRECT_CHOICE', 'REVOTE_AVAILABLE', 'REVEAL_BLOCKED', 'VOTE_BLOCKED', 'PLAYERS_UPDATE',
                'ROOM_CLOSED', 'GAME_RESTARTED', 'TIE_DECISION', 'MY_TIE_CHOICE', 'TIE_DECIDED', 'ABILITY_STATS', 'THREAT_REVEALED', 'OUTSIDE_NEWS']) {
                socket.off(ev)
            }
        }
    }, [navigate])

    // ===== Дії гравця =====
    function leaveGame() {
        socket.emit('LEAVE_ROOM', { roomCode })
        useGameStore.getState().setRoomCode('')
        navigate('/home')
    }

    function revealCard(category: CardCategory) {
        socket.emit('REVEAL_CARD', { roomCode, category })
        setRevealsThisRound(prev => prev + 1)
        setMyRevealedThisRound(prev => prev.includes(category) ? prev : [...prev, category])
    }

    function confirmVote() {
        if (!selectedVoteTarget || myVote) return
        setMyVote(selectedVoteTarget)
        socket.emit('VOTE', { roomCode, targetId: selectedVoteTarget })
    }

    function applyAbility(use: AbilityUse) {
        socket.emit('USE_ABILITY', { roomCode, ...use })
        // Оптимістично: сервер підтвердить або поверне справжній стан (MY_ABILITY_UPDATE)
        setMyAbility(prev => prev ? { ...prev, used: true } : null)
    }

    function applyRevote(openCategory: CardCategory) {
        socket.emit('USE_VETO_REVOTE', { roomCode, openCategory })
        setRevoteAvailable(false)
        setMyAbility(prev => prev ? { ...prev, used: true } : null)
    }

    // ===== Похідні значення =====
    const alivePlayers = Object.values(players).filter(p => p.alive)
    const me = players[myId]
    const amAlive = me?.alive ?? true
    const amHost = me?.isHost ?? false
    const amReady = !!ready?.readyIds.includes(myId)
    const myRevealed = revealedCards[myId] ?? {}

    // Скільки карт можна відкрити цього раунду: закриті карти ÷ виключення, що лишились (1 або 2).
    // ТА САМА формула на сервері (maxRevealsPerRound у server/index.js) — міняти разом!
    const closedAtRoundStart = CATEGORIES.filter(cat => !myRevealed[cat]).length + revealsThisRound
    const eliminationsLeft = Math.max(1, alivePlayers.length - targetSurvivors)
    const maxRevealsThisRound = Math.min(2, Math.max(1, Math.ceil(closedAtRoundStart / eliminationsLeft)))
    const canRevealMore = revealsThisRound < maxRevealsThisRound && !isBlockedReveal
    // «Готовий» — лише після відкриття карти (якщо є що відкривати і не заблоковано)
    const hasClosedCards = CATEGORIES.some(cat => !myRevealed[cat])
    const mustRevealFirst = !amReady && revealsThisRound === 0 && hasClosedCards && !isBlockedReveal

    // Голосування — лише коли картку цього раунду відкрили всі
    const waitingOthers = (ready?.waitingIds ?? []).filter(id => id !== myId && players[id]?.alive)
    // На кого зараз чекає гра: картка, голос або вибір після нічиєї
    const waitingIds = (tieDecision ? tieDecision.waitingIds : phase === 'vote' ? voteCount?.waitingIds : ready?.waitingIds) ?? []

    const screenPhase = tieDecision ? 'tie' as const : phase

    // Підказка «що робити зараз» — один конкретний наступний крок для мене
    function getNextStep(): string {
        if (redirectChoices.length > 0) return t('Обери, кого виключити замість тебе — на це 30 секунд')
        if (revoteAvailable && myAbility?.id === 'veto_revote' && !myAbility.used) {
            return t('Вирішуй: використати «Перевибори» чи прийняти виключення — на це 30 секунд')
        }
        if (!amAlive) return t('Тебе вигнано. Можна спостерігати й далі читати картки інших')
        if (tieDecision) return tieDecision.myChoice ? t('Твій вибір прийнято. Чекаємо, що вирішать інші') : t('Нічия! Обери внизу, що робити далі')
        if (phase === 'vote') {
            const progress = voteCount ? ` (${voteCount.voted}/${voteCount.total})` : ''
            if (voteBlocked) return t('Цього раунду ти не голосуєш — тебе заблокували. Чекаємо інших') + progress
            if (myVote) return t('Голос прийнято. Чекаємо інших') + progress
            if (selectedVoteTarget) return t('Натисни «Підтвердити», щоб вигнати: {name}', { name: players[selectedVoteTarget]?.name ?? '…' })
            if (tiedCandidates.length > 0) return t('Повторне голосування: натисни на картку одного з кандидатів')
            return t('Натисни на картку гравця, якого хочеш вигнати')
        }
        if (revoteAvailable) return t('Чекаємо до 30 секунд: виключений гравець може скасувати рішення здібністю')
        if (isBlockedReveal) return t('Цього раунду тобі заблокували відкриття карток — переконуй словами')
        if (mustRevealFirst) return t('Відкрий картку в «Мої картки» — тоді зможеш натиснути «Готовий»')
        if (waitingOthers.length > 0) {
            const names = waitingOthers.slice(0, 3).map(id => players[id].name).join(', ') + (waitingOthers.length > 3 ? '…' : '')
            return t('Обговорюйте. «Готовий» запрацює, коли картку відкриють усі. Чекаємо: {names}', { names })
        }
        const readyText = ready ? ' ' + t('Готові: {n} з {needed} потрібних.', { n: ready.readyIds.length, needed: ready.needed }) : ''
        if (amReady) return t('Ти серед готових. Голосування почнеться, коли готова більшість.') + readyText
        return t('Обговорюйте скільки завгодно. Коли захочеш голосувати — натисни «Готовий».') + readyText
    }

    // Як картку гравця показувати в голосуванні
    function voteModeFor(player: Player): 'target' | 'excluded' | 'none' {
        if (phase !== 'vote' || !player.alive || player.id === myId) return 'none'
        const inNarrowedList = tiedCandidates.length === 0 || tiedCandidates.includes(player.id)
        if (!inNarrowedList) return 'excluded'
        return amAlive && !myVote && !voteBlocked ? 'target' : 'none'
    }

    if (!loaded) return (
        <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text3)' }}>{t('Завантаження гри...')}</div>
        </div>
    )

    return (
        <HintsContext.Provider value={hints}>
        <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>

            {confirm === 'surrender' && (
                <ConfirmDialog
                    title={t('ЗДАТИСЬ')}
                    text={t('Ти добровільно виходиш із гри. Усі твої картки буде розкрито.')}
                    confirmLabel={t('Так, здаюсь')}
                    tone="danger"
                    onConfirm={() => { socket.emit('SURRENDER', { roomCode }); setConfirm(null) }}
                    onCancel={() => setConfirm(null)}
                />
            )}
            {confirm === 'leave' && (
                <ConfirmDialog
                    title={t('ВИЙТИ З ГРИ?')}
                    text={me?.isCreator
                        ? t('Кімнату створено тобою: якщо вийдеш, гра закінчиться для всіх. Хочеш лише вибути, а інші хай грають? Обери «Здатись».')
                        : t('Ти покинеш кімнату, і повернутися в цю партію вже не вийде.')}
                    confirmLabel={t('Так, вийти')}
                    cancelLabel={t('Залишитись')}
                    tone="danger"
                    onConfirm={() => { setConfirm(null); leaveGame() }}
                    onCancel={() => setConfirm(null)}
                />
            )}
            {confirm === 'kick' && (
                <KickDialog
                    players={waitingIds.filter(id => id !== myId && players[id]).map(id => players[id])}
                    onKick={(targetId) => { socket.emit('KICK_PLAYER', { roomCode, targetId }); setConfirm(null) }}
                    onClose={() => setConfirm(null)}
                />
            )}
            {confirm === 'newLobby' && (
                <ConfirmDialog
                    title={t('НОВЕ ЛОБІ')}
                    text={t('Зупинити гру і повернути всіх у лобі?')}
                    confirmLabel={t('Так')}
                    onConfirm={() => { socket.emit('RESTART_GAME', { roomCode }); setConfirm(null) }}
                    onCancel={() => setConfirm(null)}
                />
            )}

            {/* Шапка: катастрофа великими літерами, бункер плитками, події гри — окремими блоками */}
            <div className={`top-panel${topCollapsed ? ' collapsed' : ''}`}>
                {disaster && (
                    <header className="disaster-head">
                        <div className="disaster-head-label">{t('⚠ КАТАСТРОФА')}</div>
                        <div className="disaster-head-title">{disaster}</div>
                        {disasterDesc && <div className="disaster-head-desc">{disasterDesc}</div>}
                    </header>
                )}
                {bunker && <BunkerInfo bunker={bunker} />}
                {/* Кнопка видна лише на телефоні */}
                {(disaster || bunker) && (
                    <button type="button" className="top-panel-toggle" onClick={toggleTop} aria-expanded={!topCollapsed}>
                        {topCollapsed ? t('▾ Показати опис і бункер') : t('▴ Згорнути')}
                    </button>
                )}
            </div>
            {!roundResult?.gameOver && (threatSign || threat || outsideNews.length > 0) && (
                <div className="story-events">
                    {threatSign && !threat && <ThreatSignBanner text={threatSign} />}
                    {threat && <ThreatBanner threat={threat} />}
                    {outsideNews.length > 0 && <OutsideNewsBanner news={outsideNews} />}
                </div>
            )}
            {disconnected && (
                <div role="alert" style={{ background: 'var(--surface2)', color: 'var(--text2)', fontFamily: 'var(--font-mono)', fontSize: '12px', textAlign: 'center', padding: '6px' }}>
                    {t('Звʼязок із сервером втрачено — перепідключаємось...')}
                </div>
            )}

            <GameHeader
                roomCode={roomCode}
                round={round}
                targetSurvivors={targetSurvivors}
                totalPlayers={Object.keys(players).length}
                aliveCount={alivePlayers.length}
                phase={screenPhase}
                amAlive={amAlive}
                amHost={amHost}
                onSurrender={() => setConfirm('surrender')}
                onNewLobby={() => setConfirm('newLobby')}
                onLeave={() => setConfirm('leave')}
                onKick={() => setConfirm('kick')}
                onRules={() => setShowRules(true)}
                abilityStats={abilitiesEnabled ? abilityStats : null}
            />

            {showRules && <RulesModal onClose={() => setShowRules(false)} />}

            <div className="phase-banner">
                {screenPhase === 'tie'
                    ? t('🤝 НІЧИЯ — оберіть разом, що робити далі')
                    : phase === 'vote'
                    ? t('⚡ ГОЛОСУВАННЯ — кого виганяємо?') + (voteCount ? '  ' + t('{voted}/{total} проголосували', { voted: voteCount.voted, total: voteCount.total }) : '')
                    : t('Раунд {n} — відкривайте картки', { n: round })}
                <div className="next-step" role="status">👉 {getNextStep()}</div>
            </div>

            <Notifications items={roundResult?.gameOver ? [] : notifications} onClose={(id) => setNotifications(prev => prev.filter(n => n.id !== id))} />

            {redirectChoices.length > 0 && (
                <RedirectOverlay
                    choices={redirectChoices}
                    onChoose={(id) => { socket.emit('REDIRECT_CONFIRM', { roomCode, targetId: id }); setRedirectChoices([]) }}
                />
            )}
            {peekResult && <PeekOverlay {...peekResult} onClose={() => setPeekResult(null)} />}

            <div className="game-layout">
                <div className="table-area" style={tableColumns(alivePlayers.length)}>
                    {alivePlayers.map(player => (
                        <PlayerCard
                            key={player.id}
                            player={player}
                            isMe={player.id === myId}
                            revealed={revealedCards[player.id] ?? {}}
                            peeked={peeked[player.id] ?? {}}
                            voteMode={voteModeFor(player)}
                            choice={phase === 'vote' ? (myVote === player.id ? 'voted' : !myVote && selectedVoteTarget === player.id ? 'selected' : null) : null}
                            isReady={phase === 'game' && !!ready?.readyIds.includes(player.id)}
                            isWaiting={waitingIds.includes(player.id)}
                            justRevealedCategory={justRevealed?.playerId === player.id ? justRevealed.category : null}
                            onSelect={() => setSelectedVoteTarget(player.id)}
                            extra={player.id !== myId && (
                                <PlayerExtras mark={marks[player.id] ?? null} onMarkChange={(mark) => setMark(player.id, mark)} />
                            )}
                        />
                    ))}
                </div>

                {tieDecision && (
                    <TieDecisionPanel
                        decision={tieDecision}
                        canChoose={amAlive}
                        onChoose={(choice) => socket.emit('TIE_CHOICE', { roomCode, choice })}
                    />
                )}
                <EliminatedPlayers players={Object.values(players).filter(p => !p.alive)} revealedCards={revealedCards} myId={myId} />
                {isPublic && !roundResult?.gameOver && <Chat collapsible roomCode={roomCode} myId={myId} messages={chat.messages} error={chat.error} canWrite={amAlive} />}

                {amAlive && (
                    <div className="my-actions" id="my-actions">
                        {phase === 'game' && (
                            <MyCardsPanel
                                key={panelsKey}
                                myCards={myCards}
                                myRevealed={myRevealed}
                                canRevealMore={canRevealMore}
                                isBlockedReveal={isBlockedReveal}
                                revealsThisRound={revealsThisRound}
                                maxRevealsThisRound={maxRevealsThisRound}
                                onReveal={revealCard}
                            />
                        )}
                        {abilitiesEnabled && phase === 'game' && (
                            <AbilityPanel
                                key={`ability-${panelsKey}`}
                                ability={myAbility}
                                players={players}
                                myId={myId}
                                revealedCards={revealedCards}
                                myRevealedThisRound={myRevealedThisRound}
                                onUse={applyAbility}
                            />
                        )}
                        {phase === 'vote' && (
                            <VotePanel
                                voteBlocked={voteBlocked}
                                hasVoted={!!myVote}
                                selectedName={selectedVoteTarget ? players[selectedVoteTarget]?.name ?? null : null}
                                onConfirm={confirmVote}
                                onCancel={() => setSelectedVoteTarget('')}
                            />
                        )}
                    </div>
                )}
            </div>

            {amAlive && (
                <MobileActionBar
                    phase={screenPhase}
                    amReady={amReady}
                    mustRevealFirst={mustRevealFirst}
                    waitingOthers={waitingOthers.length}
                    paused={revoteAvailable}
                    ready={ready}
                    hasVoted={!!myVote}
                    voteBlocked={voteBlocked}
                    selectedName={selectedVoteTarget ? players[selectedVoteTarget]?.name ?? null : null}
                    onToggleReady={() => socket.emit('TOGGLE_READY', { roomCode })}
                    onConfirmVote={confirmVote}
                />
            )}

            {roundResult && (
                <RoundResultOverlay
                    result={roundResult}
                    revoteAvailable={revoteAvailable}
                    amHost={amHost}
                    chat={isPublic && <Chat roomCode={roomCode} myId={myId} messages={chat.messages} error={chat.error} canWrite />}
                    onClose={() => setRoundResult(null)}
                    onPlayAgain={() => socket.emit('RESTART_GAME', { roomCode })}
                    onHome={leaveGame}
                />
            )}

            {/* Поверх результату раунду: на рішення лише 30 с */}
            {revoteAvailable && myAbility?.id === 'veto_revote' && !myAbility.used && (
                <RevoteOverlay
                    key={`revote-${panelsKey}`}
                    closedCategories={CATEGORIES.filter(cat => !myRevealed[cat])}
                    onUse={applyRevote}
                    onDecline={() => { socket.emit('DECLINE_REVOTE', { roomCode }); setRevoteAvailable(false) }}
                />
            )}
        </div>
        </HintsContext.Provider>
    )
}
