import { io } from 'socket.io-client'
import supabase from './supabase'
import { useGameStore } from '../store/gameStore'

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

const TAB_KEY = 'bunker-tab-id'

function saveTabId(id: string) {
    try { sessionStorage.setItem(TAB_KEY, id) } catch { /* приватний режим — живемо без збереження */ }
}

// id вкладки: переживає оновлення сторінки (sessionStorage), тож сервер
// впізнає гравця після перезавантаження і повертає його карти
function readTabId(): string {
    try {
        const saved = sessionStorage.getItem(TAB_KEY)
        if (saved) return saved
    } catch { /* немає доступу до sessionStorage */ }
    const id = crypto.randomUUID()
    saveTabId(id)
    return id
}

let tabId = readTabId()

// "Дублювати вкладку" копіює sessionStorage — тоді дві вкладки мали б один id.
// При старті питаємо інші вкладки: якщо цей id уже зайнятий живою вкладкою — беремо новий
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bunker-tabs') : null
const myNonce = crypto.randomUUID()

channel?.addEventListener('message', (e: MessageEvent) => {
    if (e.data?.type === 'ping' && e.data.tabId === tabId && e.data.nonce !== myNonce) {
        channel.postMessage({ type: 'taken', nonce: e.data.nonce })
    }
})

const tabIdReady: Promise<string> = new Promise((resolve) => {
    if (!channel) { resolve(tabId); return }
    const finish = () => {
        channel.removeEventListener('message', onReply)
        resolve(tabId)
    }
    const onReply = (e: MessageEvent) => {
        if (e.data?.type === 'taken' && e.data.nonce === myNonce) {
            tabId = crypto.randomUUID()
            saveTabId(tabId)
            finish()
        }
    }
    channel.addEventListener('message', onReply)
    channel.postMessage({ type: 'ping', tabId, nonce: myNonce })
    setTimeout(finish, 150)
})

const socket = io(SOCKET_URL, {
    autoConnect: false,  // підключаємось вручну коли треба
    // Сервер пускає тільки залогінених — передаємо свіжий токен при кожному підключенні
    auth: (cb) => {
        Promise.all([supabase.auth.getSession(), tabIdReady]).then(([{ data }, id]) => {
            cb({ token: data.session?.access_token ?? '', tabId: id })
        })
    },
})

// Сервер повідомляє наш стабільний id гравця і VIP-статус
socket.on('WHOAMI', ({ playerId, isVip }: { playerId: string; isVip: boolean }) => {
    const store = useGameStore.getState()
    store.setMyId(playerId)
    store.setIsVip(isVip)
})

export default socket
