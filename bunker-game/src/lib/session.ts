import supabase from './supabase'
import { useGameStore } from '../store/gameStore'
import { tNow } from '../i18n'
import { API_URL } from './server'

// Хто грає: акаунт (Supabase) або гість без реєстрації (токен від нашого сервера).
// Якщо є і те, і те — головний акаунт
const GUEST_KEY = 'bunker-guest-token'

export type Session = { token: string; email: string; isGuest: boolean }

let memoryToken: string | null = null // приватний режим без localStorage: гість живе до закриття вкладки

function readGuestToken(): string | null {
    try { return localStorage.getItem(GUEST_KEY) ?? memoryToken } catch { return memoryToken }
}

function saveGuestToken(token: string | null) {
    memoryToken = token
    try {
        if (token) localStorage.setItem(GUEST_KEY, token)
        else localStorage.removeItem(GUEST_KEY)
    } catch { /* лишається memoryToken */ }
}

// Термін записано в самому токені: guest.<id>.<net>.<термін>.<підпис>
const isFresh = (token: string) => Number(token.split('.')[3]) > Date.now()

export async function getSession(): Promise<Session | null> {
    const { data } = await supabase.auth.getSession()
    if (data.session) return { token: data.session.access_token, email: data.session.user.email ?? '', isGuest: false }
    const guest = readGuestToken()
    return guest && isFresh(guest) ? { token: guest, email: '', isGuest: true } : null
}

async function requestGuest(): Promise<Session> {
    let res: Response
    try {
        res = await fetch(`${API_URL}/api/guest`, { method: 'POST', headers: { 'X-Lang': useGameStore.getState().lang } })
    } catch {
        throw new Error(tNow('Немає звʼязку з сервером — перевір інтернет'))
    }
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.token) throw new Error(data?.error || tNow('Не вдалося підключитися до сервера'))
    saveGuestToken(data.token)
    return { token: data.token, email: '', isGuest: true }
}

// Є вхід — повертаємо його, немає — заходимо гостем
export async function ensureSession(): Promise<Session> {
    return (await getSession()) ?? requestGuest()
}

// Сервер не прийняв токен гостя (термін минув або змінився секрет) — беремо новий
export async function renewGuest(): Promise<void> {
    if (!readGuestToken()) return
    const { data } = await supabase.auth.getSession()
    if (!data.session) await requestGuest()
}

// Увійшли в акаунт — гість більше не потрібен (після виходу не лишаємось «гостем»)
supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN') saveGuestToken(null)
})
