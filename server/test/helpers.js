// Спільне для автотестів: запускає справжній сервер гри, але з підробленими Supabase і Stripe,
// і дає зручні функції для керування гравцями-сокетами
const path = require('path')
const os = require('os')
const Module = require('module')
const { io } = require('socket.io-client')

// Токен "tN" → тестовий користувач pN. tVip — власник (довічний преміум)
function fakeUser(token) {
    if (token === 'tVip') return { id: 'u-vip', email: 'vip@test.local' }
    const m = /^t(\d+)$/.exec(token || '')
    return m ? { id: `p${m[1]}`, email: `p${m[1]}@test.local` } : null
}

// Що сервер записав у підроблену базу (upsert / update)
const dbWrites = []

function installStubs() {
    const original = Module._load
    Module._load = function (request, ...rest) {
        if (request === '@supabase/supabase-js') {
            return {
                createClient: () => ({
                    auth: {
                        // Пошук акаунта за id (webhook оплати): pN → pN@test.local
                        admin: {
                            getUserById: async (id) => {
                                const m = /^p(\d+)$/.exec(id || '')
                                return m ? { data: { user: { id, email: `p${m[1]}@test.local` } }, error: null } : { data: {}, error: new Error('not found') }
                            },
                        },
                        getUser: async (token) => {
                            const user = fakeUser(token)
                            return user ? { data: { user }, error: null } : { data: {}, error: new Error('bad token') }
                        },
                    },
                    // Будь-який запит до бази: порожня відповідь (нікого з преміумом, крім OWNER_EMAILS)
                    from: () => {
                        const q = {
                            select: () => q, eq: (col, val) => { q.filters.push([col, val]); return q }, is: () => q, limit: () => q,
                            // Записи в базу видно тестам через dbWrites
                            update: (row) => { dbWrites.push({ op: 'update', row, filters: q.filters }); return q },
                            upsert: (row) => { dbWrites.push({ op: 'upsert', row }); return q },
                            filters: [],
                            maybeSingle: async () => ({ data: null, error: null }),
                            then: (ok) => ok({ data: [], error: null }),
                        }
                        return q
                    },
                }),
            }
        }
        if (request === 'stripe') {
            return () => ({
                webhooks: { constructEvent: () => { throw new Error('bad signature') } },
                checkout: { sessions: { create: async () => ({ url: 'https://stripe.test/checkout' }), list: async () => ({ data: [] }) } },
                prices: { retrieve: async () => ({ unit_amount: 14900, currency: 'uah' }) },
            })
        }
        return original.call(this, request, ...rest)
    }
}

// Запускає сервер у цьому ж процесі на випадковому порту
async function startServer({ port = 0, roomsFile } = {}) {
    Object.assign(process.env, {
        SUPABASE_URL: 'https://stub.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'stub-service-key',
        STRIPE_SECRET_KEY: 'sk_test_stub',
        STRIPE_PRICE_ID: 'price_stub',
        STRIPE_WEBHOOK_SECRET: 'whsec_stub',
        OWNER_EMAILS: 'vip@test.local',
        FRONTEND_URL: 'http://localhost:5173',
        PORT: String(port),
        TELEGRAM_BOT_TOKEN: '', // справжній бот із .env у тестах не запускаємо
        ROOMS_FILE: roomsFile || path.join(os.tmpdir(), `bunker-test-rooms-${process.pid}.json`),
    })
    installStubs()
    const { rooms, server, io: ioServer } = require('../index.js')
    if (!server.listening) await new Promise(resolve => server.once('listening', resolve))
    return { rooms, server, io: ioServer, url: `http://localhost:${server.address().port}` }
}

// Акуратно закриває клієнтів і сервер — інакше Node на Windows падає на виході
// через незакриті зʼєднання
async function stopServer(ioServer) {
    closeAll()
    await wait(100)
    await new Promise(resolve => ioServer.close(() => resolve()))
    ioServer.httpServer?.closeAllConnections?.()
}

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// Чекає подію (або null через ms)
function once(socket, event, ms = 1500) {
    return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), ms)
        socket.once(event, (data) => { clearTimeout(timer); resolve(data ?? true) })
    })
}

const openSockets = []

// Підключає гравця. Повертає сокет із полем playerId або { err }
function connect(url, token, tabId = `tab-${token}-default`, extraAuth = {}) {
    return new Promise((resolve) => {
        const s = io(url, { auth: { token, tabId, ...extraAuth }, transports: ['websocket'], forceNew: true, reconnection: false })
        openSockets.push(s)
        s.on('WHOAMI', ({ playerId }) => { s.playerId = playerId })
        s.on('connect', () => setTimeout(() => resolve(s), 30))
        s.on('connect_error', (e) => resolve({ err: e.message }))
    })
}

function closeAll() {
    for (const s of openSockets) s.close()
    openSockets.length = 0
}

async function createRoom(host, name = 'Host') {
    const created = once(host, 'ROOM_CREATED')
    host.emit('CREATE_ROOM', { playerName: name })
    return (await created)?.roomCode
}

// Гра на 4 гравці з окремими акаунтами tBase..tBase+3
async function makeGame(url, base, startOptions = {}) {
    const ps = []
    for (let i = 0; i < 4; i++) ps.push(await connect(url, `t${base + i}`, `game-tab-${base}-${i}`))
    const code = await createRoom(ps[0], `A${base}`)
    for (let i = 1; i < 4; i++) {
        ps[i].emit('JOIN_ROOM', { roomCode: code, playerName: `N${base}-${i}` })
        await wait(30)
    }
    ps[0].emit('START_GAME', { roomCode: code, ...startOptions })
    await wait(150)
    return { ps, code }
}

// Новий раунд: кожен відкриває карту (без цього «Готовий» не приймається), потім «Готовий»
async function readyUp(ps, code, category = 'Вік') {
    for (const s of ps) s.emit('REVEAL_CARD', { roomCode: code, category })
    await wait(100)
    for (const s of ps) s.emit('TOGGLE_READY', { roomCode: code })
    await wait(150)
}

async function castVotes(code, pairs) {
    for (const [voter, target] of pairs) voter.emit('VOTE', { roomCode: code, targetId: target.playerId })
    await wait(200)
}

// Кожен голосує за наступного по колу — гарантована нічия
const cycle = (ps) => ps.map((s, i) => [s, ps[(i + 1) % ps.length]])

module.exports = { dbWrites, startServer, stopServer, connect, closeAll, once, wait, createRoom, makeGame, readyUp, castVotes, cycle }
