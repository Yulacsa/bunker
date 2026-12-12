import { getSession } from './session'
import { useGameStore } from '../store/gameStore'
import { tNow } from '../i18n'
import { API_URL } from './server'

const langHeader = () => ({ 'X-Lang': useGameStore.getState().lang })

export type Price = { amount: number; currency: string }

export type MeInfo = { isVip: boolean; price: Price | null }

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

export function formatPrice(price: Price): string {
    return new Intl.NumberFormat(useGameStore.getState().lang === 'en' ? 'en-US' : 'uk-UA', {
        style: 'currency',
        currency: price.currency.toUpperCase(),
        maximumFractionDigits: price.amount % 100 === 0 ? 0 : 2,
    }).format(price.amount / 100)
}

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
