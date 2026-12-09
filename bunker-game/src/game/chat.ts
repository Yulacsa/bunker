import { useEffect, useState } from 'react'
import socket from '../lib/socket'

// Чат публічної кімнати. Викликати на сторінці ДО ефекту, що просить стан у сервера:
// історія приходить разом зі станом, і слухач уже має бути на місці
export type ChatMessage = { id: string; playerId: string; name: string; text: string }

const HISTORY = 100 // як на сервері (chat.js)

export function useChat() {
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [error, setError] = useState('')

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined
        const onHistory = (list: ChatMessage[]) => setMessages(list)
        const onMessage = (m: ChatMessage) => setMessages(prev => [...prev, m].slice(-HISTORY))
        const onError = ({ message }: { message: string }) => {
            setError(message)
            clearTimeout(timer)
            timer = setTimeout(() => setError(''), 5000)
        }
        socket.on('CHAT_HISTORY', onHistory)
        socket.on('CHAT_MESSAGE', onMessage)
        socket.on('CHAT_ERROR', onError)
        return () => {
            clearTimeout(timer)
            socket.off('CHAT_HISTORY', onHistory)
            socket.off('CHAT_MESSAGE', onMessage)
            socket.off('CHAT_ERROR', onError)
        }
    }, [])

    return { messages, error }
}
