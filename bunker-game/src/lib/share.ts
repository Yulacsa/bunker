// Поділитися: на телефоні — системне меню (Telegram, Viber…), на компʼютері — копія в буфер обміну
export type ShareResult = 'shared' | 'copied' | 'failed'

export async function shareOrCopy(text: string, url?: string): Promise<ShareResult> {
    if (navigator.share) {
        try {
            await navigator.share({ title: 'БУНКЕР', text, url })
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
    return `${window.location.origin}/join/${roomCode}`
}

// Безпечна адреса повернення після входу: лише наші сторінки, не чужі сайти
export function safeNextPath(next: string | null): string | null {
    if (!next || !next.startsWith('/') || next.startsWith('//')) return null
    return next
}
