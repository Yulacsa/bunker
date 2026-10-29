// Спільні дані й типи екрана гри
import type { CardCategory, Player } from '../types'

import { createContext, useContext } from 'react'

export const CATEGORIES: CardCategory[] = ['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія']

// Як показувати назву категорії (ключ на сервері — без апострофа; «Факт» — про характер, минуле й секрети)
export const CAT_LABEL: Record<string, string> = {
    'Вік': 'Вік',
    'Професія': 'Професія',
    'Здоровя': 'Здоровʼя',
    'Хобі': 'Хобі',
    'Багаж': 'Багаж',
    'Знання': 'Знання',
    'Факт': 'Характер',
    'Фобія': 'Фобія',
}

// Іконки категорій — на телефоні замість підписів
export const CAT_ICON: Record<string, string> = {
    'Вік': '🎂',
    'Професія': '💼',
    'Здоровя': '❤️',
    'Хобі': '🎯',
    'Багаж': '🎒',
    'Знання': '📚',
    'Факт': '🧠',
    'Фобія': '😱',
}

// Пояснення незрозумілих карток (приходять із сервера разом зі станом гри)
export const HintsContext = createContext<Record<string, string>>({})
export function useCardHint(value: string | undefined): string | undefined {
    const hints = useContext(HintsContext)
    if (!value) return undefined
    return hints[value] ?? hints[value.split(' · ')[0]]
}

export type CardValues = Partial<Record<CardCategory, string>>
export type RevealedCards = Record<string, CardValues>

export type VoteBreakdownEntry = { voterName: string; targetName: string }
export type AbilityEvent = { activatorName: string; abilityName: string; targetName?: string | null }
export type RoundLogEntry = { round: number; eliminatedName: string }

// Хто готовий почати голосування і скільки треба (більшість живих)
export type ReadyStatus = { readyIds: string[]; needed: number }

// Що показує оверлей після голосування
export type RoundResult = {
    tie: boolean
    eliminatedName?: string
    eliminatedCards?: CardValues
    gameOver: boolean
    survivors: string[]
    allRevealedCards?: RevealedCards
    allPlayers?: Record<string, Player>
    voteBreakdown?: VoteBreakdownEntry[]
    abilityEvents?: AbilityEvent[]
    // Нічия: далі гравці обирають, що робити (TieDecisionPanel)
    tieDecision?: boolean
    tiedNames?: string[]
    roundLog?: RoundLogEntry[]
    threat?: string
    threatVerdict?: ThreatVerdict
    outside?: OutsideVerdict | null
    epilogue?: EpilogueLine[]
    // Здібність вибулого — відкривається разом із його картами
    eliminatedAbility?: { name: string; used: boolean } | null
}

// Загроза в бункері: відкривається на середині гри
export type Threat = { text: string }
// Хто з тих, хто вижив (або що в бункері), допоможе з загрозою — а хто завадить
export type VerdictLine = { who: string; what: string }
export type ThreatVerdict = {
    matches: VerdictLine[]
    troubles?: VerdictLine[]
    // Хворобу «закрила» чужа картка (інгалятор, інсулін…)
    covered?: (VerdictLine & { by: string })[]
    // Катастрофа змінила знак карток: кому пощастило, а кому ні
    luck?: { lucky: VerdictLine[]; unlucky: VerdictLine[] }
    chance: 'high' | 'medium' | 'low'
}
export type EpilogueLine = { who: string; text: string }
// Зовнішній світ: правда відкривається лише в кінці гри
export type OutsideVerdict = { peopleExist: boolean; truth: string; ending: string; helpers: VerdictLine[]; news: string[] }

// Скільки здібностей у грі і скільки вже використано
export type AbilityStats = { total: number; used: number }

export type GamePhase = 'game' | 'vote'
// Для шапки й нижньої панелі: 'tie' — гравці вирішують, що робити з нічиєю
export type ScreenPhase = GamePhase | 'tie'

// Нічия: голосуємо, що далі
export type TieChoice = 'revote' | 'skip' | 'lottery'
export type TieDecision = {
    candidates: { id: string; name: string }[]
    options: TieChoice[]
    counts: Partial<Record<TieChoice, number>>
    total: number
    myChoice?: TieChoice | null
}

// Щойно відкрита картка — її коротко підсвічуємо
export type JustRevealed = { playerId: string; category: CardCategory } | null
