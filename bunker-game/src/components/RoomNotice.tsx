import { useGameStore } from '../store/gameStore'
import { useT } from '../i18n'

// Чому гравець опинився поза кімнатою: творець вийшов, хост прибрав, кімнати вже немає
export default function RoomNotice() {
    const t = useT()
    const notice = useGameStore(s => s.notice)
    if (!notice) return null
    return (
        <div role="alert" className="room-notice">
            <span>{notice}</span>
            <button type="button" className="chat-link" aria-label={t('Закрити')} onClick={() => useGameStore.getState().setNotice('')}>✕</button>
        </div>
    )
}
