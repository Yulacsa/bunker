export type Player = {
    id: string
    name: string
    alive: boolean
    isHost: boolean
    isCreator?: boolean
    connected?: boolean
}

export type AbilityTarget = 'none' | 'player' | 'player_category' | 'two_players'
export type AbilityTiming = 'game' | 'post_elimination'

export type AbilityCard = {
    id: string
    category: string
    name: string
    desc: string
    timing: AbilityTiming
    target: AbilityTarget
    used: boolean
    peekCat?: string
    revealCat?: string
    swapCat?: string
    reassignCat?: string
}

export type Bunker = {
    area: string
    stay: string
    supplies: string
    rooms: string[]
    trait?: string
}

export type GamePhase = 'lobby' | 'game' | 'vote' | 'ended'

export type CardCategory = 'Вік' | 'Професія' | 'Здоровя' | 'Хобі' | 'Багаж' | 'Знання' | 'Факт' | 'Фобія'

export type PlayerCards = Record<CardCategory, string>

export type GameState = {
    myId: string
    myName: string
    roomCode: string
    isHost: boolean
    hostId: string | null
    phase: GamePhase
    round: number
    targetSurvivors: number
    players: Record<string, Player>
    myCards: Partial<PlayerCards>
    allCards: Record<string, PlayerCards>
    revealedCards: Record<string, Partial<PlayerCards>>
    votes: Record<string, string>
    hasVoted: boolean
    hasRevealedThisRound: boolean
    selectedCard: CardCategory | null
    selectedVoteTarget: string | null
}
