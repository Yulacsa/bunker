import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Bunker, Player } from '../types'

type GameStore = {
    myId: string        // стабільний id гравця від сервера (WHOAMI), не socket.id
    roomCode: string
    playerName: string
    isHost: boolean
    isVip: boolean
    players: Record<string, Player>
    disaster: string
    bunker: Bunker | null

    setMyId: (id: string) => void
    setRoomCode: (code: string) => void
    setPlayerName: (name: string) => void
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
            isHost: false,
            isVip: false,
            players: {},
            disaster: '',
            bunker: null,

            setMyId: (id) => set({ myId: id }),
            setRoomCode: (code) => set({ roomCode: code }),
            setPlayerName: (name) => set({ playerName: name }),
            setIsHost: (value) => set({ isHost: value }),
            setIsVip: (value) => set({ isVip: value }),
            setPlayers: (players) => set({ players }),
            setDisaster: (disaster) => set({ disaster }),
            setBunker: (bunker) => set({ bunker }),
        }),
        {
            name: 'bunker-game-store',
            // Зберігаємо тільки roomCode і playerName — щоб не вилетіти при оновленні сторінки
            partialize: (state) => ({
                roomCode: state.roomCode,
                playerName: state.playerName,
            }),
        }
    )
)
