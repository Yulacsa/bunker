import supabase from './supabase'
import { useGameStore } from '../store/gameStore'
import { tNow } from '../i18n'

// Сервер перекладає помилки мовою гравця
const langHeader = () => ({ 'X-Lang': useGameStore.getState().lang })

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

// Ціна преміуму (з налаштувань сервера): amount у копійках/центах, currency — 'uah', 'usd'…
export type Price = { amount: number; currency: string }

export type MeInfo = { isVip: boolean; price: Price | null }

// VIP-статус і ціну перевіряє сервер (клієнт не читає таблицю vip_users напряму)
export async function getMe(): Promise<MeInfo> {
    const empty: MeInfo = { isVip: false, price: null }
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return empty
    try {
        const res = await fetch(`${API_URL}/api/me`, {
            headers: { Authorization: `Bearer ${session.access_token}`, ...langHeader() },
        })
        if (!res.ok) return empty
        const data = await res.json()
        return { isVip: data.isVip === true, price: data.price ?? null }
    } catch {
        return empty
    }
}

export async function getVipStatus(): Promise<boolean> {
    return (await getMe()).isVip
}

// 14900 + 'uah' → «149 ₴»
export function formatPrice(price: Price): string {
    return new Intl.NumberFormat(useGameStore.getState().lang === 'en' ? 'en-US' : 'uk-UA', {
        style: 'currency',
        currency: price.currency.toUpperCase(),
        maximumFractionDigits: price.amount % 100 === 0 ? 0 : 2,
    }).format(price.amount / 100)
}

// Email сервер бере з токена, тому тут його не передаємо.
// returnTo: 'lobby' — після оплати хост повертається у свою кімнату
export async function createCheckoutSession(returnTo: 'home' | 'lobby' = 'home'): Promise<string> {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error(tNow('Потрібно увійти в акаунт'))

    const res = await fetch(`${API_URL}/api/create-checkout-session`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...langHeader(),
            Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ returnTo }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || tNow('Помилка оплати'))
    return data.url
}

// Довідник карток (для новачків): усі звичайні картки з поясненнями, без тегів сили
export type CardsDirectory = { categories: Record<string, string[]>; hints: Record<string, string> }
const directoryCache: Record<string, Promise<CardsDirectory> | null> = {}
export function getCardsDirectory(): Promise<CardsDirectory> {
    const lang = useGameStore.getState().lang
    if (!directoryCache[lang]) {
        directoryCache[lang] = fetch(`${API_URL}/api/cards?lang=${lang}`).then(r => {
            if (!r.ok) throw new Error(tNow('Не вдалося завантажити довідник'))
            return r.json()
        })
        directoryCache[lang]!.catch(() => { directoryCache[lang] = null })
    }
    return directoryCache[lang]!
}

// Публічні кімнати для «Знайти гру»: лише лобі з вільними місцями
export type PublicRoom = { code: string; host: string; players: number; max: number; lang: 'uk' | 'en' }
export async function getPublicRooms(): Promise<PublicRoom[]> {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return []
    const res = await fetch(`${API_URL}/api/public-rooms`, {
        headers: { Authorization: `Bearer ${session.access_token}`, ...langHeader() },
    })
    if (!res.ok) throw new Error(tNow('Не вдалося завантажити список кімнат'))
    return (await res.json()).rooms ?? []
}
