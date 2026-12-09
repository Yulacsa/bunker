import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Bunker, Player } from '../types'

// Як писати картки про гравця: він / вона / нейтрально (з дужками «(-ла)»)
export type Gender = 'm' | 'f' | 'n'
// Мова інтерфейсу. Перший раз — за мовою браузера (українська для uk/ru, інакше англійська)
export type Lang = 'uk' | 'en'
const detectLang = (): Lang => (/^(uk|ru)/i.test(typeof navigator !== 'undefined' ? navigator.language || '' : '') ? 'uk' : 'en')

type GameStore = {
    myId: string        // стабільний id гравця від сервера (WHOAMI), не socket.id
    roomCode: string
    playerName: string
    gender: Gender
    lang: Lang
    isHost: boolean
    isVip: boolean
    players: Record<string, Player>
    disaster: string
    bunker: Bunker | null
    notice: string      // чому кімната закрилась — показуємо на головній

    setMyId: (id: string) => void
    setNotice: (notice: string) => void
    setRoomCode: (code: string) => void
    setPlayerName: (name: string) => void
    setGender: (gender: Gender) => void
    setLang: (lang: Lang) => void
    setIsHost: (value: boolean) => void
    setIsVip: (value: boolean) => void
    setPlayers: (players: Record<string, Player>) => void
    setDisaster: (disaster: string) => void
    setBunker: (bunker: Bunker | null) => void
}

export const useGameStore = create<GameStore>()(
    persist(
        (set) => ({
            myId: '',
            roomCode: '',
            playerName: '',
            gender: 'n',
            lang: detectLang(),
            isHost: false,
            isVip: false,
            players: {},
            disaster: '',
            bunker: null,
            notice: '',

            setMyId: (id) => set({ myId: id }),
            setNotice: (notice) => set({ notice }),
            setRoomCode: (code) => set({ roomCode: code }),
            setPlayerName: (name) => set({ playerName: name }),
            setGender: (gender) => set({ gender }),
            setLang: (lang) => set({ lang }),
            setIsHost: (value) => set({ isHost: value }),
            setIsVip: (value) => set({ isVip: value }),
            setPlayers: (players) => set({ players }),
            setDisaster: (disaster) => set({ disaster }),
            setBunker: (bunker) => set({ bunker }),
        }),
        {
            name: 'bunker-game-store',
            // Зберігаємо тільки roomCode, імʼя, рід і мову — щоб не вилетіти при оновленні сторінки
            partialize: (state) => ({
                roomCode: state.roomCode,
                playerName: state.playerName,
                gender: state.gender,
                lang: state.lang,
            }),
        }
    )
)
