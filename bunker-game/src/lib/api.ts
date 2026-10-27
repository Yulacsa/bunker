import supabase from './supabase'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001'

// VIP-статус перевіряє сервер (клієнт не читає таблицю vip_users напряму)
export async function getVipStatus(): Promise<boolean> {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return false
    try {
        const res = await fetch(`${API_URL}/api/me`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (!res.ok) return false
        const data = await res.json()
        return data.isVip === true
    } catch {
        return false
    }
}

// Email сервер бере з токена, тому тут його не передаємо
export async function createCheckoutSession(): Promise<string> {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) throw new Error('Потрібно увійти в акаунт')

    const res = await fetch(`${API_URL}/api/create-checkout-session`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
        },
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Помилка оплати')
    return data.url
}
