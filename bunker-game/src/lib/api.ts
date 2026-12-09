import { getSession } from './session'
import { useGameStore } from '../store/gameStore'
import { tNow } from '../i18n'
import { API_URL } from './server'

// Сервер перекладає помилки мовою гравця
const langHeader = () => ({ 'X-Lang': useGameStore.getState().lang })

// Ціна преміуму (з налаштувань сервера): amount у копійках/центах, currency — 'uah', 'usd'…
export type Price = { amount: number; currency: string }

export type MeInfo = { isVip: boolean; price: Price | null }

// VIP-статус і ціну перевіряє сервер (клієнт не читає таблицю vip_users напряму)
export async function getMe(): Promise<MeInfo> {
    const empty: MeInfo = { isVip: false, price: null }
    const session = await getSession()
    if (!session) return empty
    try {
        const res = await fetch(`${API_URL}/api/me`, {
            headers: { Authorization: `Bearer ${session.token}`, ...langHeader() },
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
    const session = await getSession()
    if (!session || session.isGuest) throw new Error(tNow('Потрібно увійти в акаунт'))

    const res = await fetch(`${API_URL}/api/create-checkout-session`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...langHeader(),
            Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ returnTo }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || tNow('Помилка оплати'))
    return data.url
}

// Публічні кімнати для «Знайти гру»: лише лобі з вільними місцями
export type PublicRoom = { code: string; host: string; players: number; max: number; lang: 'uk' | 'en' }
export async function getPublicRooms(): Promise<PublicRoom[]> {
    const session = await getSession()
    if (!session) return []
    const res = await fetch(`${API_URL}/api/public-rooms`, {
        headers: { Authorization: `Bearer ${session.token}`, ...langHeader() },
    })
    if (!res.ok) throw new Error(tNow('Не вдалося завантажити список кімнат'))
    return (await res.json()).rooms ?? []
}
