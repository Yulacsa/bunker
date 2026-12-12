import { io } from 'socket.io-client'
import { getSession, renewGuest } from './session'
import { useGameStore } from '../store/gameStore'
import { API_URL, randomId } from './server'

const TAB_KEY = 'bunker-tab-id'
const LAST_TAB_KEY = 'bunker-last-tab-id'

function saveTabId(id: string) {
    try { sessionStorage.setItem(TAB_KEY, id) } catch { }
    try { localStorage.setItem(LAST_TAB_KEY, id) } catch { }
}

function readTabId(): string {
    try {
        const saved = sessionStorage.getItem(TAB_KEY)
        if (saved) return saved
    } catch { }
    try {
        const last = localStorage.getItem(LAST_TAB_KEY)
        if (last) { saveTabId(last); return last }
    } catch { }
    const id = randomId()
    saveTabId(id)
    return id
}

let tabId = readTabId()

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
    autoConnect: false,
    auth: (cb) => {
        Promise.all([getSession(), tabIdReady]).then(([session, id]) => {
            cb({ token: session?.token ?? '', tabId: id, lang: useGameStore.getState().lang })
        })
    },
})

const PING_TIMEOUT_MS = 4000

function checkConnection() {
    if (document.visibilityState !== 'visible') return
    if (!socket.active) return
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

let retryTimer: ReturnType<typeof setTimeout> | undefined
socket.on('connect_error', (err) => {
    if (socket.active) return
    if (err.message === 'unauthorized') renewGuest().catch(() => { })
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => {
        if (!socket.connected && document.visibilityState === 'visible') socket.connect()
    }, 5000)
})

document.addEventListener('visibilitychange', checkConnection)
window.addEventListener('pageshow', checkConnection)
window.addEventListener('online', checkConnection)

socket.on('WHOAMI', ({ playerId, isVip }: { playerId: string; isVip: boolean }) => {
    const store = useGameStore.getState()
    store.setMyId(playerId)
    store.setIsVip(isVip)
})

export default socket
