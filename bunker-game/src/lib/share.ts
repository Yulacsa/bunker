import { publicOrigin } from './server'

export type ShareResult = 'shared' | 'copied' | 'failed'

export async function shareOrCopy(text: string, url?: string): Promise<ShareResult> {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ title: 'BUNKER', text, url })
            return 'shared'
        } catch (err) {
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

export function inviteLink(roomCode: string): string {
    return `${publicOrigin()}/join/${roomCode}`
}

export function safeNextPath(next: string | null): string | null {
    if (!next || !next.startsWith('/') || next.startsWith('//')) return null
    return next
}
