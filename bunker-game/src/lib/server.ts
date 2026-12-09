// Адреса сервера гри. Локально сайт відкривають і з телефона (http://192.168.…:5173),
// а там «localhost» — це сам телефон. Тому беремо той компʼютер, з якого відкрито сторінку
const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1'

function serverUrl(): string {
    const url = new URL(import.meta.env.VITE_API_URL || 'http://localhost:3001')
    if (isLocal(url.hostname)) url.hostname = window.location.hostname
    return url.origin
}
export const API_URL = serverUrl()

// Адреса сайту для запрошень: замість localhost — адреса компʼютера в домашній мережі (див. vite.config.ts)
export function publicOrigin(): string {
    const url = new URL(window.location.origin)
    if (isLocal(url.hostname) && __LAN_HOST__) url.hostname = __LAN_HOST__
    return url.origin
}

// crypto.randomUUID є лише на https і localhost, а на телефоні в домашній мережі сторінка відкрита через http
export function randomId(): string {
    if (crypto.randomUUID) return crypto.randomUUID()
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
}

// Гру ще не розміщено в інтернеті: посилання працює лише в домашній мережі
export const isLanLink = () => !!__LAN_HOST__
