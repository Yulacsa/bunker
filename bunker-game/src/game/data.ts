// Спільні дані й типи екрана гри
import { createContext, useContext } from 'react'
import type { CSSProperties } from 'react'
import type { CardCategory, Player } from '../types'

export const CATEGORIES: CardCategory[] = ['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Знання', 'Факт', 'Фобія']

// Як показувати назву категорії (ключ на сервері — без апострофа; «Факт» — минуле, звички, секрети)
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

// Іконки категорій — на телефоні замість підписів
// Свій колір у кожної категорії — щоб з першого погляду було видно, що це за картка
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
// Колір категорії як CSS-змінна --c (її читають .cat-colored у index.css)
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

// «стажувався(-лась)» не рветься на дефісі: навколо нього — невидимий зʼєднувач
const JOINER = String.fromCharCode(0x2060)
export const noBreak = (text: string | undefined) => text?.replace(/\(-/g, `(${JOINER}-${JOINER}`)

// Пояснення незрозумілих карток (приходять із сервера разом зі станом гри)
export const HintsContext = createContext<Record<string, string>>({})
export function useCardHint(value: string | undefined): string | undefined {
    const hints = useContext(HintsContext)
    if (!value) return undefined
    return hints[value] ?? hints[value.split(' · ')[0]]
}

export type CardValues = Partial<Record<CardCategory, string>>
export type RevealedCards = Record<string, CardValues>

// Голосування таємне: сервер надсилає лише суми
export type VoteCountEntry = { name: string; votes: number }
export type AbilityEvent = { activatorName: string; abilityName: string; targetName?: string | null }
export type RoundLogEntry = { round: number; eliminatedName: string }

// Хто готовий почати голосування, скільки треба (більшість живих) і хто ще не відкрив картку цього раунду
export type ReadyStatus = { readyIds: string[]; needed: number; waitingIds: string[] }

// Що показує оверлей після голосування
export type RoundResult = {
    tie: boolean
    eliminatedName?: string
    eliminatedCards?: CardValues
    gameOver: boolean
    survivors: string[]
    allRevealedCards?: RevealedCards
    allPlayers?: Record<string, Player>
    // Гравці після цього раунду — скільки ще лишилось у грі
    players?: Record<string, Player>
    voteCounts?: VoteCountEntry[]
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
export type VerdictLine = { who: string; what: string; cat?: CardCategory }
export type ThreatVerdict = {
    matches: VerdictLine[]
    troubles?: VerdictLine[]
    // Хворобу «закрила» чужа картка (інгалятор, інсулін…)
    covered?: (VerdictLine & { by: string })[]
    // Катастрофа змінила знак карток: кому пощастило, а кому ні
    luck?: { lucky: VerdictLine[]; unlucky: VerdictLine[] }
    // Знайшли людей ззовні, які допоможуть
    allies?: boolean
    chance: 'high' | 'medium' | 'low'
}
export type EpilogueLine = { who: string; text: string }
// Зовнішній світ: правда відкривається лише в кінці гри
export type OutsideVerdict = { peopleExist: boolean; truth: string; newsTruth?: string | null; ending?: string | null; helpers: VerdictLine[] }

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
    waitingIds: string[]
    myChoice?: TieChoice | null
}

// Щойно відкрита картка — її коротко підсвічуємо
export type JustRevealed = { playerId: string; category: CardCategory } | null
