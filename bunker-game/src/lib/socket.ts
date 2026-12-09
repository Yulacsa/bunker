import { io } from 'socket.io-client'
import { getSession, renewGuest } from './session'
import { useGameStore } from '../store/gameStore'
import { API_URL, randomId } from './server'

const TAB_KEY = 'bunker-tab-id'            // sessionStorage: id саме цієї вкладки
const LAST_TAB_KEY = 'bunker-last-tab-id'  // localStorage: id останньої вкладки гри

function saveTabId(id: string) {
    try { sessionStorage.setItem(TAB_KEY, id) } catch { /* приватний режим — живемо без збереження */ }
    try { localStorage.setItem(LAST_TAB_KEY, id) } catch { /* так само */ }
}

// id вкладки: переживає оновлення сторінки (sessionStorage), тож сервер
// впізнає гравця після перезавантаження і повертає його карти.
// Телефон іноді повністю вивантажує вкладку у фоні, і sessionStorage зникає —
// тоді беремо id останньої вкладки з localStorage і повертаємося на своє місце в грі.
// Якщо ця вкладка ще жива — перевірка через BroadcastChannel нижче видасть новий id
function readTabId(): string {
    try {
        const saved = sessionStorage.getItem(TAB_KEY)
        if (saved) return saved
    } catch { /* немає доступу до sessionStorage */ }
    try {
        const last = localStorage.getItem(LAST_TAB_KEY)
        if (last) { saveTabId(last); return last }
    } catch { /* немає доступу до localStorage */ }
    const id = randomId()
    saveTabId(id)
    return id
}

let tabId = readTabId()

// "Дублювати вкладку" копіює sessionStorage — тоді дві вкладки мали б один id.
// При старті питаємо інші вкладки: якщо цей id уже зайнятий живою вкладкою — беремо новий
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bunker-tabs') : null
const myNonce = randomId()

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
            tabId = randomId()
            saveTabId(tabId)
            finish()
        }
    }
    channel.addEventListener('message', onReply)
    channel.postMessage({ type: 'ping', tabId, nonce: myNonce })
    setTimeout(finish, 150)
})

const socket = io(API_URL, {
    autoConnect: false,  // підключаємось вручну коли треба
    // Сервер пускає акаунти й гостей — передаємо свіжий токен при кожному підключенні
    auth: (cb) => {
        Promise.all([getSession(), tabIdReady]).then(([session, id]) => {
            cb({ token: session?.token ?? '', tabId: id, lang: useGameStore.getState().lang })
        })
    },
})

// Телефон "заморожує" вкладку, коли екран заблоковано або гравець перейшов у Discord.
// Після повернення сокет може вважати себе підключеним, хоча звʼязок уже мертвий.
// Тож коли вкладка знову видима — перевіряємо звʼязок і за потреби перепідключаємось
// (сторінки самі просять свіжий стан гри на подію 'connect')
const PING_TIMEOUT_MS = 4000

function checkConnection() {
    if (document.visibilityState !== 'visible') return
    if (!socket.active) return // ще не підключались (сторінка входу / головна)
    if (!socket.connected) {
        socket.connect()
        return
    }
    socket.timeout(PING_TIMEOUT_MS).emit('PING', {}, (err: Error | null) => {
        if (err) {
            socket.disconnect()
            socket.connect()
        }
    })
}

// Сервер відхилив підключення (збій перевірки входу, забагато вкладок) — тоді socket.io сам більше не пробує.
// Пробуємо ще раз за кілька секунд, інакше гравець «перепідключався» б, поки не оновить сторінку
let retryTimer: ReturnType<typeof setTimeout> | undefined
socket.on('connect_error', (err) => {
    if (socket.active) return // звичайний розрив — бібліотека перепідключиться сама
    // Токен гостя застарів — до повторної спроби беремо новий
    if (err.message === 'unauthorized') renewGuest().catch(() => { /* спробуємо при наступному підключенні */ })
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => {
        if (!socket.connected && document.visibilityState === 'visible') socket.connect()
    }, 5000)
})

document.addEventListener('visibilitychange', checkConnection)
window.addEventListener('pageshow', checkConnection)
window.addEventListener('online', checkConnection)

// Сервер повідомляє наш стабільний id гравця і VIP-статус
socket.on('WHOAMI', ({ playerId, isVip }: { playerId: string; isVip: boolean }) => {
    const store = useGameStore.getState()
    store.setMyId(playerId)
    store.setIsVip(isVip)
})

export default socket
