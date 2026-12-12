import { createContext, useContext } from 'react'
import type { CSSProperties } from 'react'
import type { CardCategory, Player } from '../types'

export const CATEGORIES: CardCategory[] = ['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія']

export const CAT_LABEL: Record<string, string> = {
    'Вік': 'Вік',
    'Професія': 'Професія',
    'Здоровя': 'Здоровʼя',
    'Хобі': 'Хобі',
    'Багаж': 'Багаж',
    'Знання': 'Знання',
    'Факт': 'Факт',
    'Фобія': 'Фобія',
}

export const CAT_COLOR: Record<string, string> = {
    'Вік': '#c9c9c9',
    'Професія': '#6aa8e0',
    'Здоровя': '#e07070',
    'Хобі': '#6cc28a',
    'Багаж': '#d9a55a',
    'Знання': '#4fc1c9',
    'Факт': '#b48ede',
    'Фобія': '#e08a5b',
}
export const catStyle = (cat: string): CSSProperties => ({ '--c': CAT_COLOR[cat] } as CSSProperties)

export const CAT_ICON: Record<string, string> = {
    'Вік': '🎂',
    'Професія': '💼',
    'Здоровя': '❤️',
    'Хобі': '🎯',
    'Багаж': '🎒',
    'Знання': '📚',
    'Факт': '📌',
    'Фобія': '😱',
}

const JOINER = String.fromCharCode(0x2060)
export const noBreak = (text: string | undefined) => text?.replace(/\(-/g, `(${JOINER}-${JOINER}`)

export const HintsContext = createContext<Record<string, string>>({})
export function useCardHint(value: string | undefined): string | undefined {
    const hints = useContext(HintsContext)
    if (!value) return undefined
    return hints[value] ?? hints[value.split(' · ')[0]]
}

export type CardValues = Partial<Record<CardCategory, string>>
export type RevealedCards = Record<string, CardValues>

export type VoteCountEntry = { name: string; votes: number }
export type AbilityEvent = { activatorName: string; abilityName: string; targetName?: string | null }
export type RoundLogEntry = { round: number; eliminatedName: string }

export type ReadyStatus = { readyIds: string[]; needed: number; waitingIds: string[] }

export type RoundResult = {
    tie: boolean
    eliminatedName?: string
    eliminatedCards?: CardValues
    gameOver: boolean
    survivors: string[]
    allRevealedCards?: RevealedCards
    allPlayers?: Record<string, Player>
    players?: Record<string, Player>
    voteCounts?: VoteCountEntry[]
    abilityEvents?: AbilityEvent[]
    tieDecision?: boolean
    tiedNames?: string[]
    roundLog?: RoundLogEntry[]
    threat?: string
    threatVerdict?: ThreatVerdict
    outside?: OutsideVerdict | null
    epilogue?: EpilogueLine[]
    eliminatedAbility?: { name: string; used: boolean } | null
}

export type Threat = { text: string }
export type VerdictLine = { who: string; what: string; cat?: CardCategory }
export type ThreatVerdict = {
    matches: VerdictLine[]
    troubles?: VerdictLine[]
    covered?: (VerdictLine & { by: string })[]
    luck?: { lucky: VerdictLine[]; unlucky: VerdictLine[] }
    allies?: boolean
    chance: 'high' | 'medium' | 'low'
}
export type EpilogueLine = { who: string; text: string }
export type OutsideVerdict = { peopleExist: boolean; truth: string; newsTruth?: string | null; ending?: string | null; helpers: VerdictLine[] }

export type AbilityStats = { total: number; used: number }

export type GamePhase = 'game' | 'vote'
export type ScreenPhase = GamePhase | 'tie'

export type TieChoice = 'revote' | 'skip' | 'lottery'
export type TieDecision = {
    candidates: { id: string; name: string }[]
    options: TieChoice[]
    counts: Partial<Record<TieChoice, number>>
    total: number
    waitingIds: string[]
    myChoice?: TieChoice | null
}

export type JustRevealed = { playerId: string; category: CardCategory } | null
