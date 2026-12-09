import { publicOrigin } from './server'

// Поділитися: на телефоні — системне меню (Telegram, Viber…), на компʼютері — копія в буфер обміну
export type ShareResult = 'shared' | 'copied' | 'failed'

export async function shareOrCopy(text: string, url?: string): Promise<ShareResult> {
    // На компʼютері системне вікно «Поділитися» лише заважає — там зручніше вставити посилання в чат
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ title: 'BUNKER', text, url })
            return 'shared'
        } catch (err) {
            // Людина просто закрила меню — це не помилка
            if (err instanceof DOMException && err.name === 'AbortError') return 'failed'
        }
    }
    try {
        await navigator.clipboard.writeText(url ? `${text}\n${url}` : text)
        return 'copied'
    } catch {
        return 'failed'
    }
}

// Посилання, яке відкриває кімнату одразу
export function inviteLink(roomCode: string): string {
    return `${publicOrigin()}/join/${roomCode}`
}

// Безпечна адреса повернення після входу: лише наші сторінки, не чужі сайти
export function safeNextPath(next: string | null): string | null {
    if (!next || !next.startsWith('/') || next.startsWith('//')) return null
    return next
}
