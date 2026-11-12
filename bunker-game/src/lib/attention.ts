// Привернути увагу гравця, який відволікся (дивиться в Discord, телефон у кишені):
// вібрація (Android; iOS її не підтримує) і блимання заголовка вкладки, поки вона у фоні
import { useGameStore } from '../store/gameStore'

// Звичайний заголовок вкладки — мовою інтерфейсу
const baseTitle = () => (useGameStore.getState().lang === 'en' ? 'BUNKER — a survival party game' : 'БУНКЕР — гра на виживання')
let blinkTimer: ReturnType<typeof setInterval> | undefined

function stopBlink() {
    clearInterval(blinkTimer)
    blinkTimer = undefined
    document.title = baseTitle()
}

export function getAttention(message: string, vibration: number | number[] = 200) {
    try { navigator.vibrate?.(vibration) } catch { /* вібрація недоступна */ }

    if (document.visibilityState === 'visible') return
    stopBlink()
    let on = false
    blinkTimer = setInterval(() => {
        on = !on
        document.title = on ? message : baseTitle()
    }, 1000)
}

// Повернулись у вкладку — прибираємо блимання
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') stopBlink()
})
