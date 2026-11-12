import { useState } from 'react'

// label — український текст; показується через t() (переклад у i18n/en.json)
// Особисті позначки про інших гравців — бачиш лише ти, зберігаються в цьому браузері
export type NoteMark = 'ally' | 'doubt' | 'suspect' | null

export const MARKS: { value: Exclude<NoteMark, null>; icon: string; label: string }[] = [
    { value: 'ally', icon: '🟢', label: 'Потрібен у бункері' },
    { value: 'doubt', icon: '🟡', label: 'Сумнів' },
    { value: 'suspect', icon: '🔴', label: 'Не потрібен' },
]

const storageKey = (roomCode: string) => `bunker-marks-${roomCode}`

function load(roomCode: string): Record<string, NoteMark> {
    try {
        return JSON.parse(localStorage.getItem(storageKey(roomCode)) || '{}')
    } catch {
        return {}
    }
}

// Позначки цієї кімнати: { playerId → позначка }
export function useMarks(roomCode: string) {
    const [marks, setMarks] = useState<Record<string, NoteMark>>(() => load(roomCode))

    function setMark(playerId: string, mark: NoteMark) {
        setMarks(prev => {
            const next = { ...prev, [playerId]: mark }
            try { localStorage.setItem(storageKey(roomCode), JSON.stringify(next)) } catch { /* приватний режим */ }
            return next
        })
    }

    return { marks, setMark }
}
