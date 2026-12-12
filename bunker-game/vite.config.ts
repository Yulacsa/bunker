import { createSocket } from 'node:dgram'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function lanHost(): Promise<string> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4')
    const done = (host: string) => { socket.close(); resolve(host) }
    socket.once('error', () => done(''))
    socket.connect(53, '8.8.8.8', () => done(socket.address().address))
  })
}

export default defineConfig(async ({ command }) => ({
  plugins: [react()],
  server: { host: true },
  define: { __LAN_HOST__: JSON.stringify(command === 'serve' ? await lanHost() : '') },
}))
