import { useGameStore } from '../store/gameStore'
import { tNow } from '../i18n'

export type RoomClosedInfo = { reason?: 'creator_left' | 'kicked'; name?: string } | undefined

// Кімната закрилась: забуваємо код і пояснюємо на головній, що сталося
export function rememberRoomClosed(info: RoomClosedInfo) {
    const store = useGameStore.getState()
    store.setRoomCode('')
    store.setNotice(
        info?.reason === 'creator_left' ? tNow('Творець кімнати ({name}) вийшов — гру закрито для всіх', { name: info.name ?? '' })
            : info?.reason === 'kicked' ? tNow('Хост прибрав тебе з кімнати')
                : tNow('Цієї кімнати вже немає')
    )
}
