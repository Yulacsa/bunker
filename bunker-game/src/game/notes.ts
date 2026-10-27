import { useState } from 'react'

// Особисті позначки про інших гравців — бачиш лише ти, зберігаються в цьому браузері
export type NoteMark = 'ally' | 'doubt' | 'suspect' | null
export type PlayerNote = { mark: NoteMark; text: string }

export const MARKS: { value: Exclude<NoteMark, null>; icon: string; label: string }[] = [
    { value: 'ally', icon: '🟢', label: 'Союзник' },
    { value: 'doubt', icon: '🟡', label: 'Сумнів' },
    { value: 'suspect', icon: '🔴', label: 'Підозрюю' },
]

const storageKey = (roomCode: string) => `bunker-notes-${roomCode}`

function load(roomCode: string): Record<string, PlayerNote> {
    try {
        return JSON.parse(localStorage.getItem(storageKey(roomCode)) || '{}')
    } catch {
        return {}
    }
}

// Нотатки цієї кімнати: { playerId → позначка і текст }
export function useNotes(roomCode: string) {
    const [notes, setNotes] = useState<Record<string, PlayerNote>>(() => load(roomCode))

    function updateNote(playerId: string, change: Partial<PlayerNote>) {
        setNotes(prev => {
            const current: PlayerNote = prev[playerId] ?? { mark: null, text: '' }
            const next = { ...prev, [playerId]: { ...current, ...change } }
            try { localStorage.setItem(storageKey(roomCode), JSON.stringify(next)) } catch { /* приватний режим */ }
            return next
        })
    }

    return { notes, updateNote }
}

// Швидкі реакції — той самий набір, що на сервері (REACTIONS у server/index.js)
export const REACTIONS = ['😂', '🤨', '👍', '💀', '🔥', '🤥']
export type Reaction = { id: number; targetId: string; emoji: string; fromName: string }
