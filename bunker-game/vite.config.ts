import { createSocket } from 'node:dgram'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Адреса цього компʼютера в домашній мережі — для QR-коду й посилань під час розробки.
// connect у UDP нічого не надсилає: система лише обирає, з якої адреси йшов би запит
function lanHost(): Promise<string> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4')
    const done = (host: string) => { socket.close(); resolve(host) }
    socket.once('error', () => done(''))
    socket.connect(53, '8.8.8.8', () => done(socket.address().address))
  })
}

// https://vite.dev/config/
export default defineConfig(async ({ command }) => ({
  plugins: [react()],
  server: { host: true }, // щоб сайт відкривався і з телефона в тій самій мережі Wi-Fi
  define: { __LAN_HOST__: JSON.stringify(command === 'serve' ? await lanHost() : '') },
}))
