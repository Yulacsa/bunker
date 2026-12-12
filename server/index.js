const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '.env') })
const express = require('express')
const http = require('http')
const { Server } = require('socket.io')
const cors = require('cors')
const crypto = require('crypto')
const fs = require('fs')
const { createClient } = require('@supabase/supabase-js')
const { DISASTER_DESCRIPTIONS, THREATS } = require('./content')
const { BUNKER_TRAITS, HINTS, SENSITIVE_DISASTERS } = require('./cards')
const { genderize, regender, cleanGender, neutralOf } = require('./gender')
const { tr, trDeep, cleanLang, LANGS } = require('./i18n')
const { PACKS, PACK_DISASTER_DESCRIPTIONS } = require('./packs')
const { createGuests } = require('./guest')
const { createOriginCheck } = require('./origins')
const chat = require('./chat')
const disasterDescription = (d) => DISASTER_DESCRIPTIONS[d] || PACK_DISASTER_DESCRIPTIONS[d] || ''
const { CATEGORIES, deckFor, dealHands, pickThreat, pickThreatSign, threatVerdict, epilogue, setupOutside, outsideVerdict, storySchedule } = require('./deal')

const isUnset = (value) => !value || /ЗАМІНИТИ|xxxx|\.\.\.|your[-_]/i.test(value)

if (isUnset(process.env.SUPABASE_URL) || isUnset(process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error([
        '',
        '❌ Сервер не може стартувати: не заповнено Supabase у server/.env',
        '   SUPABASE_URL              — Supabase → Project Settings → API → Project URL',
        '   SUPABASE_SERVICE_ROLE_KEY — там само, ключ service_role (секретний!)',
        '   Шаблон: server/.env.example',
        '',
    ].join('\n'))
    process.exit(1)
}

const stripeConfigured = !isUnset(process.env.STRIPE_SECRET_KEY) && !isUnset(process.env.STRIPE_PRICE_ID)
const webhookConfigured = stripeConfigured && !isUnset(process.env.STRIPE_WEBHOOK_SECRET)
const stripe = stripeConfigured ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null
const mono = require('./mono')
const monoConfigured = mono.configured() && !isUnset(process.env.PUBLIC_SERVER_URL)
const PAYMENT = monoConfigured ? 'mono' : webhookConfigured ? 'stripe' : null
if (PAYMENT === 'mono') console.log('💳 Оплата: Plata by mono')
else if (mono.configured()) console.warn('⚠ MONO_TOKEN є, але не заповнено PUBLIC_SERVER_URL — monobank не зможе повідомити про оплату')
else if (!stripeConfigured) console.warn('⚠ Оплату не налаштовано (MONO_TOKEN + MONO_PRICE_UAH або Stripe) — покупка преміуму вимкнена')
else if (!webhookConfigured) console.warn('⚠ STRIPE_WEBHOOK_SECRET не заповнено — після оплати преміум не активується автоматично')

const supabaseAdmin = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
)

const isAllowedOrigin = createOriginCheck(process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
const corsOrigin = (origin, cb) => cb(null, isAllowedOrigin(origin))

const OWNER_EMAILS = (process.env.OWNER_EMAILS || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)

const guests = createGuests(process.env.SUPABASE_SERVICE_ROLE_KEY)

async function getUserFromToken(token) {
    if (typeof token !== 'string' || token.length === 0 || token.length > 4096) return null
    if (guests.isGuestToken(token)) return guests.verify(token)
    const { data, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !data?.user) return null
    return data.user
}

async function findActiveVipRow(column, value) {
    const { data, error } = await supabaseAdmin
        .from('vip_users')
        .select('is_active, expires_at, user_id')
        .eq(column, value)
        .eq('is_active', true)
        .limit(1)
    if (error) return { row: null, error }
    return { row: data?.[0] ?? null, error: null }
}

async function checkVipServer(user) {
    if (!user?.email) return false
    const email = user.email.toLowerCase()
    if (OWNER_EMAILS.includes(email)) return true

    let row = null
    if (user.id) {
        const byId = await findActiveVipRow('user_id', user.id)
        row = byId.row
    }
    if (!row) {
        const byEmail = await findActiveVipRow('email', email)
        row = byEmail.row
        if (row && user.id && !row.user_id) {
            await supabaseAdmin.from('vip_users').update({ user_id: user.id }).eq('email', email).is('user_id', null)
        }
    }
    if (!row) return false
    if (row.expires_at && new Date(row.expires_at) < new Date()) return false
    return true
}

async function activateVip({ email, userId, paymentIntent }) {
    const full = { email, user_id: userId || null, payment_intent: paymentIntent || null, is_active: true, expires_at: null }
    let { error } = await supabaseAdmin.from('vip_users').upsert(full, { onConflict: 'email' })
    if (error) {
        console.warn('VIP upsert with user_id failed, falling back to email only:', error.message)
        ;({ error } = await supabaseAdmin.from('vip_users').upsert({ email, is_active: true, expires_at: null }, { onConflict: 'email' }))
    }
    return error
}

async function revokeVipForPayment(paymentIntent) {
    const deactivate = async (column, value) => {
        const { data, error } = await supabaseAdmin
            .from('vip_users').update({ is_active: false }).eq(column, value).eq('is_active', true).select('email')
        return { count: data?.length ?? 0, error }
    }
    const deactivateLegacy = async (column, value) => {
        const { data, error } = await supabaseAdmin
            .from('vip_users').update({ is_active: false }).eq(column, value).eq('is_active', true).is('payment_intent', null).select('email')
        if (error) return deactivate(column, value)
        return { count: data?.length ?? 0, error }
    }

    if (paymentIntent) {
        const byPayment = await deactivate('payment_intent', paymentIntent)
        if (!byPayment.error && byPayment.count > 0) return byPayment.count
    }

    if (!stripe) return 0
    const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 1 })
    const session = sessions.data[0]
    if (session?.client_reference_id) {
        const byUser = await deactivateLegacy('user_id', session.client_reference_id)
        if (!byUser.error && byUser.count > 0) return byUser.count
    }
    const email = (session?.customer_email || session?.customer_details?.email || '').toLowerCase()
    if (!email) return 0
    const byEmail = await deactivateLegacy('email', email)
    if (byEmail.error) {
        console.error('Supabase refund update error:', byEmail.error)
        return null
    }
    return byEmail.count
}

let priceCache = { value: null, at: 0 }
async function getPremiumPrice() {
    if (PAYMENT === 'mono') return mono.price()
    if (!stripe) return null
    if (Date.now() - priceCache.at < 10 * 60 * 1000) return priceCache.value
    try {
        const price = await stripe.prices.retrieve(process.env.STRIPE_PRICE_ID)
        priceCache = { value: { amount: price.unit_amount, currency: price.currency }, at: Date.now() }
    } catch (err) {
        console.error('Stripe price error:', err.message)
        priceCache = { value: null, at: Date.now() }
    }
    return priceCache.value
}

function rateLimit({ windowMs, max }) {
    const hits = new Map()
    setInterval(() => hits.clear(), windowMs).unref()
    return (req, res, next) => {
        const key = req.ip
        const count = (hits.get(key) || 0) + 1
        hits.set(key, count)
        if (count > max) return res.status(429).json({ error: 'Забагато запитів — спробуй трохи пізніше' })
        next()
    }
}

const app = express()
app.use(cors({ origin: corsOrigin }))

app.post('/api/mono-webhook', express.raw({ type: '*/*', limit: '100kb' }), async (req, res) => {
    if (!monoConfigured) return res.status(503).send('mono not configured')
    try {
        if (!(await mono.verifyWebhook(req.body, req.headers['x-sign']))) {
            console.error('mono webhook: неправильний підпис')
            return res.status(400).send('bad signature')
        }
        const invoice = JSON.parse(req.body.toString('utf8'))
        const { invoiceId, status, reference: userId } = invoice

        if (status === 'success') {
            if (invoice.ccy !== 980 || Number(invoice.amount) < mono.priceKop()) {
                console.error('mono webhook: сума не збігається', invoiceId, invoice.amount)
                return res.json({ ok: true })
            }
            const { data, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId)
            const email = data?.user?.email?.toLowerCase()
            if (userError || !email) {
                console.error('mono webhook: не знайдено акаунт', userId, userError?.message)
                return res.status(500).send('user lookup failed')
            }
            const error = await activateVip({ email, userId, paymentIntent: invoiceId })
            if (error) return res.status(500).send('DB error')
            console.log('Premium activated (mono) for:', email)
        }
        if (status === 'reversed') {
            const revoked = await revokeVipForPayment(invoiceId)
            if (revoked === null) return res.status(500).send('DB error')
            console.log(`Premium revoked after mono refund (${revoked}) for invoice:`, invoiceId)
        }
        res.json({ ok: true })
    } catch (err) {
        console.error('mono webhook error:', err)
        res.status(500).send('Server error')
    }
})

app.post('/api/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    if (!webhookConfigured) return res.status(503).send('Stripe webhook not configured')
    const sig = req.headers['stripe-signature']
    let event
    try {
        event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET)
    } catch (err) {
        console.error('Webhook error:', err.message)
        return res.status(400).send('Webhook Error')
    }

    try {
        const isCompleted = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded'
        if (isCompleted && event.data.object.payment_status === 'paid') {
            const session = event.data.object
            const email = session.customer_email || session.customer_details?.email
            if (email) {
                const error = await activateVip({
                    email: email.toLowerCase(),
                    userId: session.client_reference_id,
                    paymentIntent: session.payment_intent,
                })
                if (error) {
                    console.error('Supabase upsert error:', error)
                    return res.status(500).send('DB error')
                }
                console.log('Premium activated for:', email)
            }
        }

        if (event.type === 'charge.refunded' && event.data.object.refunded) {
            const paymentIntent = event.data.object.payment_intent
            const revoked = await revokeVipForPayment(paymentIntent)
            if (revoked === null) return res.status(500).send('DB error')
            console.log(`Premium revoked after refund (${revoked} record(s)) for payment:`, paymentIntent)
        }
    } catch (err) {
        console.error('Webhook handler error:', err)
        return res.status(500).send('Server error')
    }

    res.json({ received: true })
})

if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY))
app.use(express.json({ limit: '10kb' }))
app.use((req, res, next) => {
    const lang = cleanLang(req.get('X-Lang') || req.query?.lang)
    req.lang = lang
    if (lang !== 'uk') {
        const json = res.json.bind(res)
        res.json = (body) => json(trDeep(body, lang))
    }
    next()
})

app.get('/health', (req, res) => {
    res.json({ ok: true })
})

app.get('/api/public-rooms', rateLimit({ windowMs: 60 * 1000, max: 30 }), async (req, res) => {
    const auth = req.headers.authorization || ''
    const user = await getUserFromToken(auth.startsWith('Bearer ') ? auth.slice(7) : '').catch(() => null)
    if (!user || user.isGuest) return res.status(401).json({ error: 'Потрібно увійти в акаунт' })
    const list = []
    for (const [code, room] of rooms) {
        if (!room.isPublic || room.phase !== 'lobby') continue
        const players = Object.values(room.players)
        const max = room.isVip ? VIP_MAX_PLAYERS : FREE_MAX_PLAYERS
        const host = room.players[room.hostId]
        if (!host?.connected || players.length >= max) continue
        list.push({ code, host: host.name, players: players.length, max, lang: room.lang })
    }
    list.sort((a, b) => b.players - a.players)
    res.set('Cache-Control', 'no-store').json({ rooms: list.slice(0, 30) })
})

app.post('/api/guest', rateLimit({ windowMs: 10 * 60 * 1000, max: 60 }), (req, res) => {
    res.set('Cache-Control', 'no-store').json({ token: guests.issue(req.ip) })
})

app.get('/api/price', rateLimit({ windowMs: 60 * 1000, max: 60 }), async (req, res) => {
    res.set('Cache-Control', 'public, max-age=600').json({ price: await getPremiumPrice(), payment: PAYMENT })
})

app.get('/api/me', rateLimit({ windowMs: 60 * 1000, max: 60 }), async (req, res) => {
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    try {
        const user = await getUserFromToken(token)
        if (!user) return res.status(401).json({ error: 'Потрібно увійти в акаунт' })
        res.json({ email: user.email, isVip: await checkVipServer(user), price: await getPremiumPrice() })
    } catch (err) {
        console.error('/api/me error:', err)
        res.status(500).json({ error: 'Помилка сервера' })
    }
})

app.post('/api/create-checkout-session', rateLimit({ windowMs: 60 * 1000, max: 10 }), async (req, res) => {
    if (!PAYMENT) return res.status(503).json({ error: 'Оплата поки не налаштована' })
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''

    try {
        const user = await getUserFromToken(token)
        if (!user?.email) return res.status(401).json({ error: 'Потрібно увійти в акаунт' })

        if (await checkVipServer(user)) {
            return res.status(400).json({ error: 'Преміум вже активний' })
        }

        const returnTo = req.body?.returnTo === 'lobby' ? 'lobby' : 'home'
        if (PAYMENT === 'mono') {
            const invoice = await mono.createInvoice({
                userId: user.id,
                redirectUrl: `${process.env.FRONTEND_URL}/${returnTo}?payment=success`,
                webHookUrl: `${process.env.PUBLIC_SERVER_URL.replace(/\/$/, '')}/api/mono-webhook`,
            })
            return res.json({ url: invoice.pageUrl })
        }
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            customer_email: user.email,
            client_reference_id: user.id,
            line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
            success_url: `${process.env.FRONTEND_URL}/${returnTo}?payment=success`,
            cancel_url: `${process.env.FRONTEND_URL}/${returnTo}?payment=cancel`,
        })
        res.json({ url: session.url })
    } catch (err) {
        console.error('Checkout error:', err)
        res.status(500).json({ error: 'Помилка оплати' })
    }
})

app.use((err, req, res, _next) => {
    const status = Number(err.status || err.statusCode) || 500
    if (status >= 500) console.error('HTTP error:', err)
    res.status(status).json({ error: status >= 500 ? 'Помилка сервера' : 'Некоректний запит' })
})

const server = http.createServer(app)
const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 1e4,
})

const UI_EVENTS = new Set(['JOIN_ERROR', 'ACTION_ERROR', 'CHAT_ERROR'])
function langOfChannel(channel) {
    const room = rooms.get(channel)
    if (room) return room.lang
    if (typeof channel === 'string' && channel.startsWith('player:')) {
        const id = channel.slice('player:'.length)
        for (const r of rooms.values()) if (r.players[id]) return r.lang
    }
    return 'uk'
}
const ioTo = io.to.bind(io)
io.to = (channel) => {
    const op = ioTo(channel)
    return { emit: (event, ...args) => op.emit(event, ...args.map(a => trDeep(a, langOfChannel(channel)))) }
}
function translateSocketEmits(socket) {
    const rawEmit = socket.emit.bind(socket)
    socket.emit = (event, ...args) => {
        let lang = socket.data.lang
        if (!UI_EVENTS.has(event)) {
            for (const name of socket.rooms) if (rooms.get(name)) { lang = rooms.get(name).lang; break }
        }
        return rawEmit(event, ...args.map(a => trDeep(a, lang)))
    }
}

const MAX_SOCKETS_PER_USER = 8
const socketsPerUser = new Map()
const MAX_GUEST_SOCKETS_PER_NET = 80

io.use(async (socket, next) => {
    try {
        const user = await getUserFromToken(socket.handshake.auth?.token)
        if (!user) return next(new Error('unauthorized'))
        if ((socketsPerUser.get(user.id) || 0) >= MAX_SOCKETS_PER_USER) return next(new Error('too_many_connections'))
        if (user.isGuest && (socketsPerUser.get(`net:${user.net}`) || 0) >= MAX_GUEST_SOCKETS_PER_NET) return next(new Error('too_many_connections'))
        const tabId = socket.handshake.auth?.tabId
        if (typeof tabId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(tabId)) return next(new Error('bad_tab'))
        socket.data.playerId = opaquePlayerId(user.id, tabId)
        socket.data.userId = user.id
        socket.data.email = user.email
        socket.data.isGuest = !!user.isGuest
        socket.data.netKey = user.isGuest ? `net:${user.net}` : null
        socket.data.isVip = await checkVipServer(user)
        socket.data.lang = cleanLang(socket.handshake.auth?.lang)
        next()
    } catch (err) {
        console.error('Socket auth error:', err)
        next(new Error('unauthorized'))
    }
})

const DISASTERS = [
    'Пожежа','Зомбіапокаліпсис','Ядерна війна','Чума','Цунамі затопило все','Землетрус','Сонячні промені більше 1000 градусів','Метеорит','Витік радіації','Голод','Глобальне потепління затопило міста','Вірус, що знищує всі рослини','Радіоактивний дощ','Темрява (сонце зникло)','Нашестя щурів','Епідемія сну (всі засинають назавжди)','Вірус агресії (всі стають агресивними)','Вірус, що знищує памʼять','Нашестя дронів','Хімічний завод вибухнув','Масове зникнення тварин','Апокаліпсис від грибів','Падіння астероїда в океан','Глобальні лісові пожежі','Отруєння атмосфери','Нашестя крокодилів','Вимирання бджіл і голод','Колапс економіки і голод','Епідемія сказу','Озонова діра (сонце вбиває)','Нашестя комах','Падіння супутників','Штучний інтелект захопив світ','Ядерна зима','Масове отруєння води',
    'Нашестя павуків','Токсичний туман','Глобальна засуха','Повінь','Хімічна атака','Біологічна зброя','Падіння інтернету назавжди','Інопланетне вторгнення','Магнітна буря (вся електроніка мертва)','Льодовиковий період','Супервулкан','Вірус, що робить людей безумними','Магнітні полюси помінялись','Масова загибель птахів','Токсичні гриби покрили землю','Епідемія сліпоти','Глобальний землетрус','Вулкан Єллоустоун прокинувся'
]

const BUNKER_AREAS = ['30 м²', '45 м²', '60 м²', '80 м²', '120 м²', '200 м²']
const BUNKER_STAY = ['6 місяців', '1 рік', '2 роки', '3 роки', '5 років', '10 років']
const BUNKER_SUPPLIES = [
    'Їжі на половину терміну', 'Їжі на весь термін', 'Їжі вдосталь, але немає води',
    'Тільки консерви і сухпайки', 'Запасів майже немає', 'Їжі й води з надлишком',
]
const BUNKER_ROOMS = [
    'Медпункт', 'Майстерня з інструментами', 'Теплиця', 'Радіорубка', 'Збройова кімната',
    'Бібліотека', 'Хімічна лабораторія', 'Спортзал', 'Генераторна', 'Система фільтрації води',
    'Кухня з запасом спецій', 'Дитяча кімната', 'Тир', 'Склад одягу', 'Кінозал',
]
function generateBunker(pack = null) {
    const rooms = shuffle(BUNKER_ROOMS).slice(0, 3)
    const themedTraits = PACKS[pack]?.traits || []
    return {
        area: getRandom(BUNKER_AREAS),
        stay: getRandom(BUNKER_STAY),
        supplies: getRandom(BUNKER_SUPPLIES),
        rooms,
        trait: themedTraits.length && Math.random() < 0.5 ? getRandom(themedTraits) : getRandom(BUNKER_TRAITS),
    }
}

const HINTS_ALL = {}
for (const [k, v] of Object.entries(HINTS)) for (const g of ['n', 'm', 'f']) HINTS_ALL[genderize(k, g)] = v

const ABILITY_POOL = {
    'Підглядання': [
        { id: 'spy_health', category: 'Підглядання', name: 'Підглядання: Здоровʼя', desc: 'Таємно побачити Здоровʼя обраного гравця', timing: 'game', target: 'player', peekCat: 'Здоровя' },
        { id: 'spy_age',    category: 'Підглядання', name: 'Підглядання: Вік',       desc: 'Таємно побачити Вік обраного гравця',        timing: 'game', target: 'player', peekCat: 'Вік' },
        { id: 'spy_all',    category: 'Підглядання', name: 'Підглядання: Дві',       desc: 'Таємно побачити дві випадкові закриті картки обраного гравця', timing: 'game', target: 'player' },
    ],
    'Розкриття': [
        { id: 'reveal_health',   category: 'Розкриття', name: 'Розкриття: Здоровʼя', desc: 'Відкрити Здоровʼя обраного гравця для всіх', timing: 'game', target: 'player', revealCat: 'Здоровя' },
        { id: 'reveal_baggage',  category: 'Розкриття', name: 'Розкриття: Багаж',     desc: 'Відкрити Багаж обраного гравця для всіх',    timing: 'game', target: 'player', revealCat: 'Багаж' },
        { id: 'reveal_fact',     category: 'Розкриття', name: 'Розкриття: Факт', desc: 'Відкрити Факт обраного гравця для всіх',     timing: 'game', target: 'player', revealCat: 'Факт' },
        { id: 'reveal_hobby',    category: 'Розкриття', name: 'Розкриття: Хобі',      desc: 'Відкрити Хобі обраного гравця для всіх',     timing: 'game', target: 'player', revealCat: 'Хобі' },
        { id: 'reveal_age',      category: 'Розкриття', name: 'Розкриття: Вік',       desc: 'Відкрити Вік обраного гравця для всіх',      timing: 'game', target: 'player', revealCat: 'Вік' },
    ],
    'Захист': [
        { id: 'shield_votes',    category: 'Захист', name: 'Захист: Імунітет',         desc: 'Голоси проти тебе цього раунду не рахуються',                          timing: 'game', target: 'none' },
        { id: 'shield_double',   category: 'Захист', name: 'Захист: Подвійний голос',  desc: 'Твій голос рахується двічі цього раунду',                              timing: 'game', target: 'none' },
        { id: 'shield_redirect', category: 'Захист', name: 'Захист: Перехоплення',     desc: 'Якщо тебе виключають — залишаєшся, виходить хто мав найменше голосів', timing: 'game', target: 'none' },
    ],
    'Обмін': [
        { id: 'swap_one',         category: 'Обмін', name: 'Обмін: Одна картка',     desc: 'Поміняй одну свою закриту картку з закритою карткою обраного гравця (всі бачать категорію)',   timing: 'game', target: 'player_category' },
        { id: 'swap_all',         category: 'Обмін', name: 'Обмін: Всі закриті',      desc: 'Поміняй усі свої закриті картки з закритими картками обраного гравця (відкрите лишається як є)',                timing: 'game', target: 'player' },
        { id: 'swap_health_two',  category: 'Обмін', name: 'Обмін: Здоровʼя двох', desc: 'Примусово поміняй Здоровʼя двох обраних гравців (обидва мають мати категорію закритою)',    timing: 'game', target: 'two_players', swapCat: 'Здоровя' },
        { id: 'swap_baggage_two', category: 'Обмін', name: 'Обмін: Багаж двох',     desc: 'Примусово поміняй Багаж двох обраних гравців (обидва мають мати категорію закритою)',       timing: 'game', target: 'two_players', swapCat: 'Багаж' },
        { id: 'swap_hobby_two',   category: 'Обмін', name: 'Обмін: Хобі двох',      desc: 'Примусово поміняй Хобі двох обраних гравців (обидва мають мати категорію закритою)',        timing: 'game', target: 'two_players', swapCat: 'Хобі' },
    ],
    'Блокування': [
        { id: 'block_vote',   category: 'Блокування', name: 'Блокування: Голос',      desc: 'Обраний гравець пропускає голосування цього раунду',                 timing: 'game', target: 'player' },
        { id: 'block_reveal', category: 'Блокування', name: 'Блокування: Розкриття',  desc: 'Обраний гравець не може відкривати картки наступного раунду',        timing: 'game', target: 'player' },
    ],
    'Вето': [
        { id: 'veto_cancel',   category: 'Вето', name: 'Вето: Скасування',     desc: 'Скасуй результат голосування — нічия замість виключення. Усі дізнаються, що ти застосував(-ла) вето',                              timing: 'game',             target: 'none' },
        { id: 'veto_redirect', category: 'Вето', name: 'Вето: Перенаправлення', desc: 'Перенаправ виключення: виходить той хто голосував за тебе (якщо кілька — ти обираєш)', timing: 'game',             target: 'none' },
        { id: 'veto_revote',   category: 'Вето', name: 'Вето: Перевибори',      desc: 'Якщо тебе виключили — відкрий одну закриту картку і вимагай повторне голосування',     timing: 'post_elimination', target: 'none' },
    ],
    'Перепризначення': [
        { id: 'reassign_health',  category: 'Перепризначення', name: 'Перепризначення: Здоровʼя', desc: 'Замінити своє закрите Здоровʼя на нове рандомне', timing: 'game', target: 'none', reassignCat: 'Здоровя' },
        { id: 'reassign_baggage', category: 'Перепризначення', name: 'Перепризначення: Багаж',     desc: 'Замінити свій закритий Багаж на новий рандомний',   timing: 'game', target: 'none', reassignCat: 'Багаж' },
        { id: 'reassign_fact',    category: 'Перепризначення', name: 'Перепризначення: Факт', desc: 'Замінити свій закритий Факт на новий випадковий',    timing: 'game', target: 'none', reassignCat: 'Факт' },
        { id: 'reassign_hobby',   category: 'Перепризначення', name: 'Перепризначення: Хобі',      desc: 'Замінити своє закрите Хобі на нове рандомне',       timing: 'game', target: 'none', reassignCat: 'Хобі' },
    ],
    'Ланцюг': [
        { id: 'chain_reveal', category: 'Ланцюг', name: 'Ланцюг', desc: 'Відкрий свою картку цього раунду — потім вибери гравця, і та сама категорія одразу відкривається у нього (якщо ще не відкрита)', timing: 'game', target: 'player' },
    ],
}

const ABILITY_CATEGORIES = Object.keys(ABILITY_POOL)

function getAbilityCount(playerCount) {
    if (playerCount <= 4) return 1
    if (playerCount <= 6) return 2
    if (playerCount <= 8) return 3
    if (playerCount <= 10) return 4
    return 5
}

function shuffle(arr) {
    const result = [...arr]
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
}

function distributeAbilities(playerIds) {
    const count = getAbilityCount(playerIds.length)
    const recipients = shuffle(playerIds).slice(0, count)
    const shuffledCats = shuffle(ABILITY_CATEGORIES)

    const abilities = {}
    recipients.forEach((playerId, i) => {
        const cat = shuffledCats[i % shuffledCats.length]
        const ability = getRandom(ABILITY_POOL[cat])
        abilities[playerId] = { ...ability, used: false }
    })
    return abilities
}

function getRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)]
}

const rooms = new Map()

const FREE_MAX_PLAYERS = 8
const VIP_MAX_PLAYERS = 30
const MIN_PLAYERS = 4
const MAX_NAME_LENGTH = 20
const PAYMENT_GRACE_MS = 10 * 60 * 1000
const LOBBY_RECONNECT_MS = 30 * 1000
const GAME_RECONNECT_MS = 2 * 60 * 1000
const PENDING_DECISION_MS = 30 * 1000
const MAX_ROOMS = 2000
const MAX_ROOMS_PER_MINUTE = 5
const GUEST_NET_LIMIT_FACTOR = 4
const SOCKET_EVENTS_MAX = 40
const SOCKET_EVENTS_WINDOW_MS = 10 * 1000
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ROOM_CODE_LENGTH = 5
const MAX_FAILED_JOINS = 10
const FAILED_JOIN_WINDOW_MS = 5 * 60 * 1000

const DATA_FILE = process.env.ROOMS_FILE || path.join(__dirname, 'data', 'rooms.json')
let saveTimer = null

function serializeRooms() {
    const out = {}
    for (const [code, room] of rooms) {
        const { timers, blockedVoters, ...rest } = room
        out[code] = { ...rest, blockedVoters: [...blockedVoters] }
    }
    return JSON.stringify(out)
}

function saveRoomsNow() {
    clearTimeout(saveTimer)
    saveTimer = null
    try {
        fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true })
        const tmp = `${DATA_FILE}.tmp`
        fs.writeFileSync(tmp, serializeRooms())
        fs.renameSync(tmp, DATA_FILE)
    } catch (err) {
        console.error('Save rooms error:', err)
    }
}

function scheduleSave() {
    if (!saveTimer) saveTimer = setTimeout(saveRoomsNow, 500)
}

function loadRooms() {
    let data
    try {
        data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    } catch (err) {
        if (err.code === 'ENOENT') return
        const backup = `${DATA_FILE}.corrupt-${Date.now()}`
        try { fs.renameSync(DATA_FILE, backup) } catch { }
        console.error(`Load rooms error — пошкоджений файл збережено як ${backup}:`, err.message)
        return
    }
    for (const [code, saved] of Object.entries(data)) {
        if (!isValidRoomCode(code) || !saved?.players) continue
        const room = { ...saved, lang: cleanLang(saved.lang), blockedVoters: new Set(saved.blockedVoters || []), timers: {}, readyVoters: saved.readyVoters || {} }
        rooms.set(code, room)
        for (const playerId of Object.keys(room.players)) {
            room.players[playerId].connected = false
            startReconnectTimer(code, room, playerId)
        }
        if (room.pendingEliminatedId) {
            setRoomTimer(room, 'revote', PENDING_DECISION_MS, () => {
                if (rooms.get(code) === room) declineRevote(code, room)
            })
        }
        if (room.pendingRedirectData) {
            setRoomTimer(room, 'redirect', PENDING_DECISION_MS, () => {
                if (rooms.get(code) !== room || !room.pendingRedirectData) return
                const stillHere = room.pendingRedirectData.voters.filter(id => room.players[id])
                confirmRedirect(code, room, stillHere.length ? getRandom(stillHere) : null)
            })
        }
    }
    console.log(`Відновлено кімнат: ${rooms.size}`)
}

const playerChannel = (playerId) => `player:${playerId}`

const PLAYER_ID_SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY
function opaquePlayerId(userId, tabId) {
    return crypto.createHmac('sha256', PLAYER_ID_SECRET).update(`${userId}:${tabId}`).digest('base64url').slice(0, 22)
}

function isValidRoomCode(code) {
    return typeof code === 'string' && /^[A-Z0-9]{3,8}$/.test(code)
}

function cleanName(name) {
    if (typeof name !== 'string') return ''
    return name
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u205f-\u206f\ufeff]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_NAME_LENGTH)
}

function isCategory(cat) {
    return typeof cat === 'string' && CATEGORIES.includes(cat)
}

function getRoom(roomCode) {
    return isValidRoomCode(roomCode) ? rooms.get(roomCode) : undefined
}

function isAlivePlayer(room, playerId) {
    return typeof playerId === 'string' && Object.hasOwn(room.players, playerId) && room.players[playerId].alive
}

function maxRevealsPerRound(room, playerId) {
    const closedNow = CATEGORIES.filter(cat => !room.revealedCards[playerId]?.[cat]).length
    const closedAtRoundStart = closedNow + (room.revealsThisRound[playerId] || []).length
    const alive = Object.values(room.players).filter(p => p.alive).length
    const eliminationsLeft = Math.max(1, alive - room.targetSurvivors)
    return Math.min(2, Math.max(1, Math.ceil(closedAtRoundStart / eliminationsLeft)))
}

function mustRevealBeforeReady(room, playerId) {
    if (room.blockedRevealCurrent === playerId) return false
    if ((room.revealsThisRound[playerId] || []).length > 0) return false
    return CATEGORIES.some(cat => !room.revealedCards[playerId]?.[cat])
}

const failedJoins = new Map()
function recentFailedJoins(userId) {
    const now = Date.now()
    return (failedJoins.get(userId) || []).filter(t => now - t < FAILED_JOIN_WINDOW_MS)
}
function allowJoinAttempt(userId, max = MAX_FAILED_JOINS) {
    return recentFailedJoins(userId).length < max
}
function recordFailedJoin(userId) {
    failedJoins.set(userId, [...recentFailedJoins(userId), Date.now()])
}
setInterval(() => {
    for (const userId of failedJoins.keys()) {
        if (recentFailedJoins(userId).length === 0) failedJoins.delete(userId)
    }
}, FAILED_JOIN_WINDOW_MS).unref()

function generateRoomCode() {
    for (;;) {
        let code = ''
        for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)]
        if (!rooms.has(code)) return code
    }
}

function resetRevealCounts(room) {
    room.revealsThisRound = {}
}

function setRoomTimer(room, key, ms, fn) {
    clearRoomTimer(room, key)
    room.timers[key] = setTimeout(() => {
        delete room.timers[key]
        try { fn() } catch (err) { console.error(`Timer ${key} error:`, err) }
        scheduleSave()
    }, ms)
}

function clearRoomTimer(room, key) {
    if (room.timers[key]) {
        clearTimeout(room.timers[key])
        delete room.timers[key]
    }
}

function clearAllRoomTimers(room) {
    for (const key of Object.keys(room.timers)) clearRoomTimer(room, key)
}

function validateAbility(room, actorId, ability, { targetId, target2Id, category }) {
    if (ability.timing !== 'game') return 'Ця здібність спрацює тільки після твого виключення'

    const isOtherAlive = (id) => id !== actorId && isAlivePlayer(room, id)
    const isClosed = (id, cat) => !room.revealedCards[id]?.[cat] && !!room.cards[id]?.[cat]

    switch (ability.target) {
        case 'player':
            if (!isOtherAlive(targetId)) return 'Обери іншого живого гравця'
            break
        case 'player_category':
            if (!isOtherAlive(targetId)) return 'Обери іншого живого гравця'
            if (!isCategory(category)) return 'Обери категорію'
            break
        case 'two_players':
            if (!isAlivePlayer(room, targetId) || !isAlivePlayer(room, target2Id) || targetId === target2Id) {
                return 'Обери двох різних живих гравців'
            }
            break
    }

    if (ability.revealCat && !isClosed(targetId, ability.revealCat)) return 'У гравця ця картка вже відкрита'
    if (ability.peekCat && !isClosed(targetId, ability.peekCat)) return 'У гравця ця картка вже відкрита'
    if (ability.swapCat && (!isClosed(targetId, ability.swapCat) || !isClosed(target2Id, ability.swapCat))) {
        return 'В обох гравців ця картка має бути закрита'
    }
    if (ability.reassignCat && !isClosed(actorId, ability.reassignCat)) return 'Твоя картка вже відкрита'
    if (ability.id === 'spy_all' && !CATEGORIES.some(cat => isClosed(targetId, cat))) return 'У гравця вже немає закритих карток'
    if (ability.id === 'swap_all' && !CATEGORIES.some(cat => isClosed(actorId, cat) && isClosed(targetId, cat))) {
        return 'Немає карток, закритих в обох — міняти нічого'
    }
    if (ability.id === 'swap_one' && (!isClosed(actorId, category) || !isClosed(targetId, category))) {
        return 'Обидві картки мають бути закриті'
    }
    if (ability.id === 'chain_reveal') {
        if (!isCategory(category)) return 'Обери категорію'
        if (!(room.revealsThisRound[actorId] || []).includes(category)) return 'Спочатку відкрий цю картку в цьому раунді'
        if (!isClosed(targetId, category)) return 'У гравця ця картка вже відкрита'
    }
    return null
}

function abilityStats(room) {
    const all = Object.values(room.abilities || {})
    return { total: all.length, used: all.filter(a => a.used).length }
}

function resetAbilityEffects(room) {
    room.shieldedPlayer    = null
    room.doubleVoter       = null
    room.shieldRedirectId  = null
    room.vetoRedirectId    = null
    room.vetoCancelId      = null
    room.blockedVoters     = new Set()
}

function createRoom(roomCode, hostId, hostName, isVip, gender = 'n', lang = 'uk') {
    const room = {
        hostId,
        lang: cleanLang(lang),
        isVip,
        phase: 'lobby',
        players: { [hostId]: { id: hostId, name: hostName, isHost: true, isCreator: true, alive: true, connected: true, gender: cleanGender(gender) } },
        cards: {},
        revealedCards: {},
        votes: {},
        abilities: {},
        abilitiesEnabled: false,
        blockedRevealNext: null,
        blockedRevealCurrent: null,
        abilityEvents: [],
        pendingAbilityEvents: null,
        tiedCandidates: [],
        roundLog: [],
        chat: [],
        kicked: [],
        revealsThisRound: {},
        readyVoters: {},
        pendingEliminatedId: null,
        pendingRedirectData: null,
        timers: {},
    }
    resetAbilityEffects(room)
    rooms.set(roomCode, room)
    return room
}

function roomInfo(roomCode, room) {
    return {
        roomCode,
        isVip: room.isVip,
        maxPlayers: room.isVip ? VIP_MAX_PLAYERS : FREE_MAX_PLAYERS,
        phase: room.phase,
        lang: room.lang,
        isPublic: !!room.isPublic,
    }
}

function leaveByChoice(roomCode, room, playerId) {
    const player = room.players[playerId]
    if (!player) return
    if (player.isCreator && room.phase !== 'ended') closeRoom(roomCode, room, { reason: 'creator_left', name: player.name })
    else removePlayer(roomCode, room, playerId)
}

function closeRoom(roomCode, room, info) {
    io.to(roomCode).emit('ROOM_CLOSED', info)
    io.in(roomCode).socketsLeave(roomCode)
    clearAllRoomTimers(room)
    rooms.delete(roomCode)
    scheduleSave()
}

function removePlayer(roomCode, room, playerId) {
    if (!room.players[playerId]) return
    const wasHost = room.players[playerId].isHost
    delete room.players[playerId]
    delete room.votes[playerId]
    clearRoomTimer(room, `reconnect:${playerId}`)

    const all = Object.values(room.players)
    if (all.length === 0) {
        clearAllRoomTimers(room)
        rooms.delete(roomCode)
        scheduleSave()
        return
    }
    if (wasHost) {
        const next = all.find(p => p.alive && p.connected) || all.find(p => p.alive) || all[0]
        next.isHost = true
        room.hostId = next.id
    }
    io.to(roomCode).emit('PLAYERS_UPDATE', room.players)

    if (room.pendingEliminatedId === playerId) {
        room.pendingEliminatedId = null
        room.pendingAbilityEvents = null
        clearRoomTimer(room, 'revote')
    }
    if (room.pendingRedirectData?.activatorId === playerId) {
        const stillHere = room.pendingRedirectData.voters.filter(id => room.players[id])
        confirmRedirect(roomCode, room, stillHere.length ? getRandom(stillHere) : null)
    }

    if (endGameIfTooFewAlive(roomCode, room)) return
    advanceStory(roomCode, room)
    if (room.phase === 'vote') tryResolveVote(roomCode, room)
    else checkReadyToVote(roomCode, room)
    scheduleSave()
}

function markDisconnected(roomCode, room, playerId) {
    const player = room.players[playerId]
    if (!player) return
    player.connected = false
    io.to(roomCode).emit('PLAYERS_UPDATE', room.players)

    startReconnectTimer(roomCode, room, playerId)
    if (room.phase === 'vote') tryResolveVote(roomCode, room)
    else checkReadyToVote(roomCode, room)
    scheduleSave()
}

function startReconnectTimer(roomCode, room, playerId) {
    const paying = room.phase === 'lobby' && room.payingPlayerId === playerId && Date.now() < (room.payingUntil || 0)
    const graceMs = paying ? PAYMENT_GRACE_MS : room.phase === 'lobby' ? LOBBY_RECONNECT_MS : GAME_RECONNECT_MS
    setRoomTimer(room, `reconnect:${playerId}`, graceMs, () => {
        if (rooms.get(roomCode) === room) removePlayer(roomCode, room, playerId)
    })
}

function markConnected(socket, roomCode, room, playerId) {
    const player = room.players[playerId]
    clearRoomTimer(room, `reconnect:${playerId}`)
    socket.join(roomCode)
    if (!player.connected) {
        player.connected = true
        io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
    }
}

function leaveOtherRooms(socket, keepCode) {
    const me = socket.data.playerId
    for (const [code, room] of [...rooms]) {
        if (code !== keepCode && room.players[me]) {
            socket.leave(code)
            leaveByChoice(code, room, me)
        }
    }
}

const roomCreations = new Map()
function allowRoomCreation(userId) {
    const now = Date.now()
    const recent = (roomCreations.get(userId) || []).filter(t => now - t < 60 * 1000)
    if (recent.length >= MAX_ROOMS_PER_MINUTE) return false
    recent.push(now)
    roomCreations.set(userId, recent)
    return true
}
setInterval(() => {
    const now = Date.now()
    for (const [userId, times] of roomCreations) {
        if (times.every(t => now - t >= 60 * 1000)) roomCreations.delete(userId)
    }
}, 60 * 1000).unref()

function joinRoom(socket, roomCode, room, playerName, gender = 'n') {
    const me = socket.data.playerId
    if (room.players[me]) {
        if (room.phase === 'lobby') room.players[me].gender = cleanGender(gender)
        markConnected(socket, roomCode, room, me)
        socket.emit('ROOM_INFO', roomInfo(roomCode, room))
        socket.emit('PLAYERS_UPDATE', room.players)
        sendChatHistory(room, me)
        return
    }
    if (room.kicked?.includes(me)) {
        socket.emit('JOIN_ERROR', { message: 'Хост прибрав тебе з цієї кімнати' })
        return
    }
    if (room.phase !== 'lobby') {
        socket.emit('JOIN_ERROR', { message: 'Гра вже почалась' })
        return
    }
    const limit = room.isVip ? VIP_MAX_PLAYERS : FREE_MAX_PLAYERS
    if (Object.keys(room.players).length >= limit) {
        if (!room.isVip) {
            socket.emit('JOIN_ERROR', { message: `Кімната заповнена (максимум ${limit}). Хост може розширити її до ${VIP_MAX_PLAYERS} з преміумом` })
            io.to(playerChannel(room.hostId)).emit('ROOM_FULL_ATTEMPT', { name: playerName })
        } else {
            socket.emit('JOIN_ERROR', { message: `Кімната заповнена (максимум ${limit})` })
        }
        return
    }
    const nameTaken = Object.values(room.players).some(p => p.name.toLowerCase() === playerName.toLowerCase())
    if (nameTaken) {
        socket.emit('JOIN_ERROR', { message: 'Це імʼя вже зайняте в кімнаті' })
        return
    }
    leaveOtherRooms(socket, roomCode)
    room.players[me] = { id: me, name: playerName, isHost: false, alive: true, connected: true, gender: cleanGender(gender) }
    socket.join(roomCode)
    socket.emit('ROOM_INFO', roomInfo(roomCode, room))
    io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
    sendChatHistory(room, me)
}

function sendChatHistory(room, playerId) {
    if (room.isPublic) ioTo(playerChannel(playerId)).emit('CHAT_HISTORY', room.chat || [])
}

function getReadyStatus(room) {
    const alive = Object.values(room.players).filter(p => p.alive)
    const readyIds = alive.filter(p => p.connected && room.readyVoters[p.id]).map(p => p.id)
    return { readyIds, needed: Math.floor(alive.length / 2) + 1, waitingIds: waitingFor(room) }
}

function waitingFor(room) {
    const alive = Object.values(room.players).filter(p => p.alive)
    let waiting = []
    if (room.phase === 'vote') waiting = alive.filter(p => !room.votes[p.id] && !room.blockedVoters?.has(p.id))
    else if (room.phase === 'game' && !room.pendingEliminatedId && !room.pendingRedirectData) {
        waiting = room.tieDecision
            ? alive.filter(p => !room.tieDecision.choices[p.id])
            : alive.filter(p => mustRevealBeforeReady(room, p.id))
    }
    return waiting.map(p => p.id)
}

function checkReadyToVote(roomCode, room) {
    if (room.phase !== 'game' || room.pendingEliminatedId || room.pendingRedirectData) return
    if (room.tieDecision) { tryResolveTieDecision(roomCode, room); return }
    advanceStory(roomCode, room)
    const status = getReadyStatus(room)
    if (status.readyIds.length > 0 && status.readyIds.length >= status.needed) {
        for (let i = 0; i < 3 && advanceStory(roomCode, room, { beforeVote: true }); i++);
        startVote(roomCode, room)
        return
    }
    io.to(roomCode).emit('READY_UPDATE', status)
}

function startVote(roomCode, room) {
    room.phase = 'vote'
    room.votes = {}
    room.readyVoters = {}
    for (const blockedId of room.blockedVoters) {
        io.to(playerChannel(blockedId)).emit('VOTE_BLOCKED')
    }
    io.to(roomCode).emit('VOTE_STARTED', { tiedCandidates: room.tiedCandidates || [] })
    tryResolveVote(roomCode, room)
}

function getEligibleVoters(room) {
    return Object.values(room.players).filter(p => p.alive && p.connected && !room.blockedVoters?.has(p.id))
}

function buildVoteCounts(room) {
    const counts = {}
    for (const [voterId, targetId] of Object.entries(room.votes)) {
        if (room.players[voterId] && room.players[targetId]) counts[targetId] = (counts[targetId] || 0) + 1
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id, votes]) => ({ name: room.players[id].name, votes }))
}

function tryResolveVote(roomCode, room) {
    if (room.phase !== 'vote') return
    const allVoters = Object.values(room.players).filter(p => p.alive && !room.blockedVoters?.has(p.id))
    const eligible = allVoters.filter(p => p.connected)
    const voted = allVoters.filter(p => room.votes[p.id]).length
    io.to(roomCode).emit('VOTE_COUNT', { voted, total: allVoters.length, waitingIds: waitingFor(room) })
    if (eligible.length === 0 || eligible.some(p => !room.votes[p.id])) return
    if (voted < Math.floor(allVoters.length / 2) + 1 && voted < allVoters.length) return
    resolveVote(roomCode, room)
}

function resolveVote(roomCode, room) {
    const tally = {}
    for (const [voterId, vid] of Object.entries(room.votes)) {
        if (!room.players[voterId]) continue
        const weight = room.doubleVoter === voterId ? 2 : 1
        tally[vid] = (tally[vid] || 0) + weight
    }

    if (room.shieldedPlayer) delete tally[room.shieldedPlayer]

    if (room.tiedCandidates?.length > 0) {
        for (const pid of Object.keys(tally)) {
            if (!room.tiedCandidates.includes(pid)) delete tally[pid]
        }
    }

    let maxVotes = 0, eliminatedId = null, tie = false
    for (const [pid, count] of Object.entries(tally)) {
        if (count > maxVotes) { maxVotes = count; eliminatedId = pid; tie = false }
        else if (count === maxVotes) { tie = true }
    }
    if (tie || maxVotes === 0) eliminatedId = null

    if (eliminatedId && room.vetoCancelId) {
        eliminatedId = null
        room.tiedCandidates = []
    }

    if (eliminatedId && room.vetoRedirectId === eliminatedId) {
        const redirectActivatorId = room.vetoRedirectId
        const voters = Object.entries(room.votes)
            .filter(([voter, vid]) => vid === eliminatedId && room.players[voter])
            .map(([voter]) => voter)
        if (voters.length === 1) {
            const originalId = eliminatedId
            eliminatedId = voters[0]
            room.abilityEvents.push({
                activatorName: room.players[redirectActivatorId]?.name,
                abilityName: 'Вето: Перенаправлення',
                targetName: room.players[eliminatedId]?.name,
                note: `вийшов ${room.players[eliminatedId]?.name} замість ${room.players[originalId]?.name}`,
            })
            room.vetoRedirectId = null
        } else if (voters.length > 1) {
            room.pendingRedirectData = { voters, activatorId: redirectActivatorId }
            room.pendingAbilityEvents = [...room.abilityEvents]
            room.abilityEvents = []
            room.votes = {}
            room.phase = 'game'
            resetAbilityEffects(room)
            io.to(playerChannel(redirectActivatorId)).emit('REDIRECT_CHOICE', {
                voters: voters.map(id => ({ id, name: room.players[id]?.name })),
                timeoutSec: PENDING_DECISION_MS / 1000,
            })
            setRoomTimer(room, 'redirect', PENDING_DECISION_MS, () => {
                if (rooms.get(roomCode) !== room || !room.pendingRedirectData) return
                const stillHere = room.pendingRedirectData.voters.filter(id => room.players[id])
                confirmRedirect(roomCode, room, stillHere.length ? getRandom(stillHere) : null)
            })
            return
        }
    }

    if (eliminatedId && room.shieldRedirectId === eliminatedId) {
        const others = Object.values(room.players).filter(p => p.alive && p.id !== eliminatedId)
        if (others.length > 0) {
            const minVotes = Math.min(...others.map(p => tally[p.id] || 0))
            const least = others.filter(p => (tally[p.id] || 0) === minVotes)
            eliminatedId = getRandom(least).id
        }
    }

    const voteCounts = buildVoteCounts(room)
    const abilityEvents = [...(room.abilityEvents || [])]
    room.abilityEvents = []

    room.votes = {}
    room.phase = 'game'
    resetAbilityEffects(room)
    resetRevealCounts(room)
    room.blockedRevealCurrent = room.blockedRevealNext || null
    room.blockedRevealNext = null

    if (eliminatedId) {
        if (!room.players[eliminatedId]) {
            room.tiedCandidates = []
            emitRoundResult(roomCode, {
                tie: true, eliminatedId: null,
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                abilityEvents,
            })
            return
        }
        const elimAbility = room.abilities?.[eliminatedId]
        if (elimAbility && !elimAbility.used && elimAbility.id === 'veto_revote') {
            room.players[eliminatedId].alive = false
            room.pendingEliminatedId = eliminatedId
            room.pendingAbilityEvents = abilityEvents
            emitRoundResult(roomCode, {
                tie: false, eliminatedId,
                eliminatedName: room.players[eliminatedId].name,
                players: room.players,
                revealedCards: room.revealedCards,
                round: room.round,
                gameOver: false,
                survivors: [],
                revoteAvailable: true,
                abilityEvents,
            })
            io.to(playerChannel(eliminatedId)).emit('REVOTE_AVAILABLE', { timeoutSec: PENDING_DECISION_MS / 1000 })
            setRoomTimer(room, 'revote', PENDING_DECISION_MS, () => {
                if (rooms.get(roomCode) === room) declineRevote(roomCode, room)
            })
            return
        }
        processElimination(roomCode, room, eliminatedId, { abilityEvents })
    } else {
        const tiedIds = maxVotes > 0
            ? Object.entries(tally).filter(([, c]) => c === maxVotes).map(([id]) => id)
            : []

        room.tiedCandidates = []
        if (tiedIds.length >= 2) {
            startTieDecision(roomCode, room, tiedIds)
            emitRoundResult(roomCode, {
                tie: true, tieDecision: true, eliminatedId: null,
                tiedNames: tiedIds.map(id => room.players[id]?.name ?? '?'),
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                voteCounts, abilityEvents,
            })
        } else {
            emitRoundResult(roomCode, {
                tie: true, eliminatedId: null,
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                abilityEvents,
            })
        }
        notifyBlockedReveal(room)
    }
}

const TIE_OPTIONS = ['revote', 'skip', 'lottery']

function tieOptions(room) {
    return TIE_OPTIONS.filter(o => o !== 'skip' || !room.skipUsed)
}

function startTieDecision(roomCode, room, candidates) {
    room.tieDecision = { candidates, choices: {} }
    room.readyVoters = {}
    io.to(roomCode).emit('TIE_DECISION', tieDecisionInfo(room))
}

function tieDecisionInfo(room, forId) {
    const d = room.tieDecision
    if (!d) return null
    const counts = {}
    for (const o of tieOptions(room)) counts[o] = 0
    for (const [pid, c] of Object.entries(d.choices)) if (room.players[pid] && c in counts) counts[c]++
    return {
        candidates: d.candidates.map(id => ({ id, name: room.players[id]?.name ?? '?' })),
        options: tieOptions(room),
        counts,
        total: tieDeciders(room).length,
        waitingIds: waitingFor(room),
        myChoice: forId ? d.choices[forId] || null : undefined,
    }
}

const tieDeciders = (room) => Object.values(room.players).filter(p => p.alive)

function tryResolveTieDecision(roomCode, room) {
    const d = room.tieDecision
    if (!d) return
    const deciders = tieDeciders(room)
    const info = tieDecisionInfo(room)
    const needed = Math.floor(deciders.length / 2) + 1
    let choice = Object.keys(info.counts).find(o => info.counts[o] >= needed)
    const chosen = deciders.filter(p => d.choices[p.id]).length
    if (!choice && (deciders.length === 0 || chosen < deciders.length)) {
        io.to(roomCode).emit('TIE_DECISION', info)
        return
    }
    if (!choice) {
        const max = Math.max(...Object.values(info.counts))
        const top = Object.keys(info.counts).filter(o => info.counts[o] === max)
        choice = top.length === 1 ? top[0] : 'revote'
    }
    applyTieDecision(roomCode, room, choice)
}

function applyTieDecision(roomCode, room, choice) {
    const candidates = room.tieDecision.candidates.filter(id => isAlivePlayer(room, id))
    room.tieDecision = null
    room.readyVoters = {}
    if (choice === 'lottery' && candidates.length > 0) {
        const loserId = getRandom(candidates)
        io.to(roomCode).emit('TIE_DECIDED', { choice, round: room.round })
        processElimination(roomCode, room, loserId, {
            abilityEvents: [{ activatorName: 'Жереб', abilityName: 'Нічия', targetName: room.players[loserId].name }],
        })
        return
    }
    if (choice === 'skip') {
        room.skipUsed = true
        room.round++
    } else {
        room.tiedCandidates = candidates.length >= 2 ? candidates : []
    }
    io.to(roomCode).emit('TIE_DECIDED', {
        choice: choice === 'lottery' ? 'revote' : choice,
        round: room.round,
        tiedNames: room.tiedCandidates.map(id => room.players[id]?.name ?? '?'),
    })
    io.to(roomCode).emit('READY_UPDATE', getReadyStatus(room))
    scheduleSave()
}

function confirmRedirect(roomCode, room, targetId) {
    const { activatorId } = room.pendingRedirectData
    room.pendingRedirectData = null
    clearRoomTimer(room, 'redirect')
    const abilityEvents = [...(room.pendingAbilityEvents || [])]
    room.pendingAbilityEvents = null
    resetRevealCounts(room)
    room.blockedRevealCurrent = room.blockedRevealNext || null
    room.blockedRevealNext = null

    if (!targetId) {
        emitRoundResult(roomCode, {
            tie: true, eliminatedId: null,
            players: room.players, revealedCards: room.revealedCards,
            round: room.round, gameOver: false, survivors: [],
            abilityEvents,
        })
        return
    }
    abilityEvents.push({
        activatorName: room.players[activatorId]?.name ?? '?',
        abilityName: 'Вето: Перенаправлення',
        targetName: room.players[targetId]?.name ?? '?',
    })
    processElimination(roomCode, room, targetId, { abilityEvents })
}

function declineRevote(roomCode, room) {
    const pendingId = room.pendingEliminatedId
    if (!pendingId) return
    room.pendingEliminatedId = null
    clearRoomTimer(room, 'revote')
    if (room.abilities?.[pendingId]) room.abilities[pendingId].used = true
    io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
    const abilityEvents = room.pendingAbilityEvents || []
    room.pendingAbilityEvents = null
    processElimination(roomCode, room, pendingId, { abilityEvents })
}

function processElimination(roomCode, room, eliminatedId, { abilityEvents = [], surrender = false } = {}) {
    if (!room.players[eliminatedId]) return
    room.players[eliminatedId].alive = false
    delete room.readyVoters[eliminatedId]
    room.tiedCandidates = []
    if (!surrender) resetRevealCounts(room)

    room.roundLog.push({
        round: room.round,
        eliminatedName: room.players[eliminatedId].name,
    })
    room.revealedCards[eliminatedId] = { ...room.cards[eliminatedId] }
    if (!surrender) room.round++

    const gameOver = isGameOver(room)
    if (gameOver) markGameEnded(room)
    else advanceStory(roomCode, room)

    emitRoundResult(roomCode, {
        tie: false, eliminatedId,
        eliminatedName: room.players[eliminatedId].name,
        eliminatedCards: room.cards[eliminatedId],
        eliminatedAbility: room.abilities?.[eliminatedId] ? { name: room.abilities[eliminatedId].name, used: room.abilities[eliminatedId].used } : null,
        players: room.players,
        revealedCards: room.revealedCards,
        round: room.round,
        midRound: surrender,
        gameOver,
        survivors: gameOver ? room.finalResult.survivors : [],
        roundLog: gameOver ? room.roundLog : undefined,
        threat: gameOver ? room.finalResult.threat : undefined,
        threatVerdict: gameOver ? room.finalResult.threatVerdict : undefined,
        epilogue: gameOver ? room.finalResult.epilogue : undefined,
        outside: gameOver ? room.finalResult.outside : undefined,
        abilityEvents,
    })
    notifyBlockedReveal(room)
    scheduleSave()
}

function notifyBlockedReveal(room) {
    if (room.blockedRevealCurrent && room.phase === 'game') io.to(playerChannel(room.blockedRevealCurrent)).emit('REVEAL_BLOCKED')
}

function isGameOver(room) {
    return Object.values(room.players).filter(p => p.alive).length <= room.targetSurvivors
}

function markGameEnded(room) {
    room.phase = 'ended'
    room.tieDecision = null
    clearRoomTimer(room, 'revote')
    clearRoomTimer(room, 'redirect')
    room.pendingEliminatedId = null
    room.pendingRedirectData = null
    for (const pid of Object.keys(room.players)) {
        room.revealedCards[pid] = { ...room.cards[pid] }
    }
    const survivors = survivorsWithCards(room)
    const outside = room.outside ? outsideVerdict(room.outside, survivors, room.bunker, room.outsideNewsShown || 0) : null
    room.finalResult = {
        survivors: Object.values(room.players).filter(p => p.alive).map(p => p.name),
        roundLog: room.roundLog,
        threat: (room.threat || getRandom(THREATS)).text,
        threatVerdict: threatVerdict(room.threat, survivors, room.bunker, room.disaster, !!outside?.allies),
        epilogue: epilogue(survivors),
        outside,
        bunker: room.bunker,
    }
}

const eliminatedSoFar = (room) =>
    (room.startPlayerCount || Object.keys(room.players).length) - Object.values(room.players).filter(p => p.alive || p.id === room.pendingEliminatedId).length

function advanceStory(roomCode, room, { beforeVote = false } = {}) {
    if (room.phase !== 'game' && room.phase !== 'vote') return false
    const plan = storySchedule((room.startPlayerCount || Object.keys(room.players).length) - room.targetSurvivors)
    const out = eliminatedSoFar(room)
    const cardsOpen = room.phase === 'game' && !room.tieDecision && !room.pendingEliminatedId && !room.pendingRedirectData
        && (beforeVote || waitingFor(room).length === 0)

    if (room.threat && !room.threatRevealed) {
        if (plan.threat !== null && out >= plan.threat) {
            room.threatRevealed = true
            io.to(roomCode).emit('THREAT_REVEALED', { text: room.threat.text })
            return true
        }
        if (room.threatSign && !room.signShown && (out > plan.sign || (out === plan.sign && (cardsOpen || !plan.signAfterCards)))) {
            room.signShown = true
            io.to(roomCode).emit('THREAT_SIGN', { text: room.threatSign })
            return true
        }
    }
    const shown = room.outsideNewsShown || 0
    if (!room.outside || !cardsOpen || room.outsideNewsRound === room.round) return false
    if (shown >= plan.news.length || out < plan.news[shown]) return false
    room.outsideNewsShown = shown + 1
    room.outsideNewsRound = room.round
    io.to(roomCode).emit('OUTSIDE_NEWS', { text: room.outside.news[shown] })
    return true
}

const survivorsWithCards = (room) =>
    Object.values(room.players).filter(p => p.alive).map(p => ({ name: p.name, cards: room.cards[p.id], gender: p.gender }))

function regenderCards(room, ...playerIds) {
    for (const id of playerIds) {
        const g = room.players[id]?.gender
        for (const cat of Object.keys(room.cards[id] || {})) room.cards[id][cat] = regender(room.cards[id][cat], g)
    }
}

const RESULT_REPLAY_MS = 60 * 1000
function emitRoundResult(roomCode, payload) {
    const room = rooms.get(roomCode)
    if (room) room.lastRoundResult = { payload, at: Date.now() }
    io.to(roomCode).emit('ROUND_RESULT', payload)
    if (room?.phase === 'game') io.to(roomCode).emit('READY_UPDATE', getReadyStatus(room))
}

function endGameIfTooFewAlive(roomCode, room) {
    if (room.phase !== 'game' && room.phase !== 'vote') return false
    if (!isGameOver(room)) return false
    room.votes = {}
    markGameEnded(room)
    emitRoundResult(roomCode, {
        tie: false, eliminatedId: null,
        players: room.players,
        revealedCards: room.revealedCards,
        round: room.round,
        gameOver: true,
        survivors: room.finalResult.survivors,
        threat: room.finalResult.threat,
        threatVerdict: room.finalResult.threatVerdict,
        epilogue: room.finalResult.epilogue,
        outside: room.finalResult.outside,
        roundLog: room.roundLog,
        abilityEvents: [],
    })
    return true
}

io.on('connection', (socket) => {
    const me = socket.data.playerId
    translateSocketEmits(socket)
    socket.join(playerChannel(me))
    socket.emit('WHOAMI', { playerId: me, isVip: !!socket.data.isVip })

    let eventCount = 0
    let warned = false
    const resetCounter = setInterval(() => { eventCount = 0; warned = false }, SOCKET_EVENTS_WINDOW_MS)

    socket.on('PING', (_payload, ack) => {
        if (++eventCount > SOCKET_EVENTS_MAX) return
        if (typeof ack === 'function') ack()
    })

    const userId = socket.data.userId
    const netKey = socket.data.netKey
    const socketKeys = netKey ? [userId, netKey] : [userId]
    for (const key of socketKeys) socketsPerUser.set(key, (socketsPerUser.get(key) || 0) + 1)
    socket.on('disconnect', () => {
        clearInterval(resetCounter)
        for (const key of socketKeys) {
            const left = (socketsPerUser.get(key) || 1) - 1
            if (left > 0) socketsPerUser.set(key, left)
            else socketsPerUser.delete(key)
        }
    })

    const on = (event, handler) => {
        socket.on(event, async (payload) => {
            if (++eventCount > SOCKET_EVENTS_MAX) {
                if (!warned) socket.emit('ACTION_ERROR', { message: 'Забагато дій — зачекай кілька секунд' })
                warned = true
                return
            }
            try {
                const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}
                await handler(data)
            } catch (err) {
                console.error(`Error in ${event}:`, err)
            }
            scheduleSave()
        })
    }

    on('SET_LANG', ({ lang }) => { socket.data.lang = cleanLang(lang) })

    on('SET_ROOM_PUBLIC', ({ roomCode, isPublic }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby') return
        room.isPublic = isPublic === true
        if (!room.isPublic) {
            room.chat = []
            io.to(roomCode).emit('CHAT_HISTORY', [])
        }
        io.to(roomCode).emit('ROOM_INFO', roomInfo(roomCode, room))
    })

    on('SET_ROOM_LANG', ({ roomCode, lang }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby' || !LANGS.has(lang)) return
        room.lang = lang
        io.to(roomCode).emit('ROOM_INFO', roomInfo(roomCode, room))
    })

    on('CREATE_ROOM', async ({ playerName, gender, lang }) => {
        const name = cleanName(playerName)
        if (!name) {
            socket.emit('JOIN_ERROR', { message: 'Введи імʼя' })
            return
        }
        if (socket.data.isGuest) {
            socket.emit('JOIN_ERROR', { message: 'Щоб створити кімнату, увійди в акаунт' })
            return
        }
        if (!allowRoomCreation(userId)) {
            socket.emit('JOIN_ERROR', { message: 'Забагато нових кімнат — спробуй за хвилину' })
            return
        }
        if (rooms.size >= MAX_ROOMS) {
            socket.emit('JOIN_ERROR', { message: 'Сервер переповнений — спробуй пізніше' })
            return
        }
        socket.data.isVip = await checkVipServer({ id: socket.data.userId, email: socket.data.email })
        leaveOtherRooms(socket, null)
        const roomCode = generateRoomCode()
        const room = createRoom(roomCode, me, name, socket.data.isVip, gender, LANGS.has(lang) ? lang : socket.data.lang)
        socket.join(roomCode)
        socket.emit('ROOM_CREATED', { roomCode })
        socket.emit('ROOM_INFO', roomInfo(roomCode, room))
        io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
    })

    on('JOIN_ROOM', ({ roomCode, playerName, gender }) => {
        const name = cleanName(playerName)
        if (!allowJoinAttempt(userId) || (netKey && !allowJoinAttempt(netKey, MAX_FAILED_JOINS * GUEST_NET_LIMIT_FACTOR))) {
            socket.emit('JOIN_ERROR', { message: 'Забагато спроб із неправильним кодом — спробуй за кілька хвилин' })
            return
        }
        const room = getRoom(roomCode)
        if (!room) {
            recordFailedJoin(userId)
            if (netKey) recordFailedJoin(netKey)
            socket.emit('JOIN_ERROR', { message: 'Кімнату не знайдено' })
            return
        }
        if (!name && !room.players[me]) { socket.emit('JOIN_ERROR', { message: 'Введи імʼя' }); return }
        joinRoom(socket, roomCode, room, name, gender)
    })

    on('LEAVE_ROOM', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || !room.players[me]) return
        socket.leave(roomCode)
        leaveByChoice(roomCode, room, me)
    })

    on('KICK_PLAYER', ({ roomCode, targetId }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || targetId === me) return
        if (typeof targetId !== 'string' || !Object.hasOwn(room.players, targetId)) return
        if (room.phase !== 'lobby' && !waitingFor(room).includes(targetId)) {
            socket.emit('ACTION_ERROR', { message: 'У грі можна прибрати лише того, на кого всі чекають' })
            return
        }
        room.kicked = [...(room.kicked || []), targetId].slice(-100)
        io.to(playerChannel(targetId)).emit('ROOM_CLOSED', { reason: 'kicked' })
        io.in(playerChannel(targetId)).socketsLeave(roomCode)
        removePlayer(roomCode, room, targetId)
    })

    const allowChat = chat.createChatLimit()
    on('CHAT_SEND', ({ roomCode, text }) => {
        const room = getRoom(roomCode)
        if (!room || !room.isPublic || !room.players[me]) return
        if ((room.phase === 'game' || room.phase === 'vote') && !room.players[me].alive) return
        const message = chat.cleanMessage(text)
        if (!message) return
        if (chat.hasLink(message)) { socket.emit('CHAT_ERROR', { message: 'Посилання в чаті заборонені' }); return }
        if (!allowChat()) { socket.emit('CHAT_ERROR', { message: 'Забагато повідомлень — зачекай кілька секунд' }); return }
        const entry = { id: crypto.randomUUID(), playerId: me, name: room.players[me].name, text: message }
        room.chat = [...(room.chat || []), entry].slice(-chat.HISTORY)
        ioTo(roomCode).emit('CHAT_MESSAGE', entry)
    })

    on('GOING_TO_PAY', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby' || room.isVip) return
        room.payingPlayerId = me
        room.payingUntil = Date.now() + PAYMENT_GRACE_MS
    })

    on('REFRESH_VIP', async ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby' || room.isVip) return
        socket.data.isVip = await checkVipServer({ id: socket.data.userId, email: socket.data.email })
        if (!socket.data.isVip || rooms.get(roomCode) !== room || room.hostId !== me) return
        room.isVip = true
        room.payingPlayerId = null
        io.to(roomCode).emit('ROOM_INFO', roomInfo(roomCode, room))
    })

    on('START_GAME', ({ roomCode, abilitiesEnabled, adultContent, gentle }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me) return
        if (room.phase !== 'lobby') return
        if (Object.keys(room.players).length < MIN_PLAYERS) {
            socket.emit('ACTION_ERROR', { message: `Потрібно мінімум ${MIN_PLAYERS} гравці` })
            return
        }

        room.adultContent = adultContent === true && !room.isPublic
        room.gentle = gentle === true
        room.tieDecision = null
        room.skipUsed = false

        room.pack = Math.random() < 0.5 ? null : getRandom(Object.keys(PACKS))
        const recent = new Set(room.recentDisasters || [])
        const fresh = (list) => (list.some(d => !recent.has(d)) ? list.filter(d => !recent.has(d)) : list)
        if (room.pack && !Object.keys(PACKS[room.pack].disasters).some(d => !recent.has(d))) room.pack = null
        room.disaster = room.pack
            ? getRandom(fresh(Object.keys(PACKS[room.pack].disasters)))
            : getRandom(fresh(room.gentle ? DISASTERS.filter(d => !SENSITIVE_DISASTERS.has(d)) : DISASTERS))
        room.recentDisasters = [...(room.recentDisasters || []), room.disaster].slice(-20)
        const { hands, dealt } = dealHands(Object.keys(room.players), {
            adult: room.adultContent, gentle: room.gentle, disaster: room.disaster, seen: room.seenCards || {}, pack: room.pack,
        })
        room.seenCards = room.seenCards || {}
        for (const [cat, list] of Object.entries(dealt)) {
            room.seenCards[cat] = [...new Set([...(room.seenCards[cat] || []), ...list])].slice(-400)
        }
        for (const [playerId, cards] of Object.entries(hands)) {
            const gender = room.players[playerId]?.gender
            for (const cat of Object.keys(cards)) cards[cat] = genderize(cards[cat], gender)
            room.cards[playerId] = cards
            room.revealedCards[playerId] = { 'Професія': cards['Професія'] }
        }

        room.abilitiesEnabled = room.isVip && abilitiesEnabled === true
        room.abilities = room.abilitiesEnabled
            ? distributeAbilities(Object.keys(room.players))
            : {}
        room.peeked = {}

        const playerCount = Object.keys(room.players).length
        room.targetSurvivors = Math.ceil(playerCount / 3)
        room.phase = 'game'
        room.round = 1
        room.blockedRevealNext = null
        room.blockedRevealCurrent = null
        room.threat = pickThreat(room.cards, Math.random, room.gentle, room.pack)
        room.threatSign = pickThreatSign(room.threat)
        room.outside = setupOutside()
        room.outsideNewsShown = 0
        room.outsideNewsRound = null
        room.signShown = false
        room.threatRevealed = false
        room.startPlayerCount = playerCount
        room.bunker = generateBunker(room.pack)
        room.votes = {}
        room.tiedCandidates = []
        room.abilityEvents = []
        room.pendingEliminatedId = null
        room.pendingRedirectData = null
        room.readyVoters = {}
        room.finalResult = null
        room.lastRoundResult = null
        resetAbilityEffects(room)
        resetRevealCounts(room)

        io.to(roomCode).emit('START_GAME', { disaster: room.disaster, bunker: room.bunker })
    })

    on('GET_GAME_STATE', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room) { socket.emit('ROOM_CLOSED'); return }
        if (!room.players[me]) { socket.emit('ROOM_CLOSED'); return }
        markConnected(socket, roomCode, room, me)
        if (room.phase === 'lobby') { socket.emit('GAME_RESTARTED'); return }
        sendChatHistory(room, me)

        const eligible = getEligibleVoters(room)
        socket.emit('GAME_STARTED', {
            myCards: room.cards[me] || {},
            myAbility: room.abilities?.[me] || null,
            peeked: room.peeked?.[me] || {},
            hints: HINTS_ALL,
            abilityStats: abilityStats(room),
            isPublic: !!room.isPublic,
            players: room.players,
            revealedCards: room.revealedCards,
            targetSurvivors: room.targetSurvivors,
            round: room.round,
            abilitiesEnabled: room.abilitiesEnabled,
            blockedReveal: room.blockedRevealCurrent === me,
            disaster: room.disaster,
            disasterDesc: disasterDescription(room.disaster),
            threat: room.threatRevealed ? { text: room.threat.text } : null,
            threatSign: room.signShown ? room.threatSign : null,
            outsideNews: room.outside ? room.outside.news.slice(0, room.outsideNewsShown || 0) : [],
            bunker: room.bunker,
            phase: room.phase,
            tiedCandidates: room.tiedCandidates,
            tieDecision: tieDecisionInfo(room, me),
            myVote: room.votes[me] || '',
            voteBlocked: room.blockedVoters.has(me),
            voteCount: room.phase === 'vote'
                ? { voted: eligible.filter(p => room.votes[p.id]).length, total: eligible.length, waitingIds: waitingFor(room) }
                : null,
            myRevealedThisRound: room.revealsThisRound[me] || [],
            lastRoundResult: !room.finalResult && room.lastRoundResult && Date.now() - room.lastRoundResult.at < RESULT_REPLAY_MS
                ? room.lastRoundResult.payload : null,
            ready: getReadyStatus(room),
            redirectChoices: room.pendingRedirectData?.activatorId === me
                ? room.pendingRedirectData.voters.map(id => ({ id, name: room.players[id]?.name }))
                : [],
            revoteAvailable: room.pendingEliminatedId === me,
            finalResult: room.phase === 'ended' ? room.finalResult : null,
        })
    })

    on('REVEAL_CARD', ({ roomCode, category }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return
        if (!isCategory(category)) return
        if (room.pendingEliminatedId || room.pendingRedirectData) {
            socket.emit('ACTION_ERROR', { message: 'Зачекай, поки завершиться поточне рішення' })
            return
        }

        if (room.blockedRevealCurrent === me) {
            socket.emit('REVEAL_BLOCKED')
            return
        }

        if (room.revealedCards[me]?.[category]) return
        const revealedNow = room.revealsThisRound[me] || []
        if (revealedNow.length >= maxRevealsPerRound(room, me)) {
            socket.emit('ACTION_ERROR', { message: 'У цьому раунді ти вже відкрив(-ла) картку' })
            return
        }

        const value = room.cards[me]?.[category]
        if (!value) return
        if (!room.revealedCards[me]) room.revealedCards[me] = {}
        room.revealedCards[me][category] = value
        room.revealsThisRound[me] = [...revealedNow, category]

        io.to(roomCode).emit('CARD_REVEALED', { playerId: me, category, value })
        io.to(roomCode).emit('READY_UPDATE', getReadyStatus(room))
        advanceStory(roomCode, room)
    })

    on('USE_ABILITY', ({ roomCode, targetId, target2Id, category }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return

        const ability = room.abilities?.[me]
        if (!ability || ability.used) return

        const error = validateAbility(room, me, ability, { targetId, target2Id, category })
        if (error) {
            socket.emit('ACTION_ERROR', { message: error })
            socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
            return
        }

        ability.used = true
        socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
        io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
        const activatorName = room.players[me]?.name ?? ''
        const targetName = targetId ? room.players[targetId]?.name ?? '' : ''

        const isSilent = [
            'spy_health', 'spy_age', 'spy_all',
            'shield_votes', 'shield_double', 'shield_redirect',
            'veto_redirect',
            'block_vote', 'block_reveal',
            'reassign_health', 'reassign_baggage', 'reassign_fact', 'reassign_hobby',
        ].includes(ability.id)

        const noTargetAbilities = ['shield_votes', 'shield_double', 'shield_redirect', 'veto_cancel', 'veto_redirect',
            'reassign_health', 'reassign_baggage', 'reassign_fact', 'reassign_hobby']
        room.abilityEvents.push({
            activatorName,
            abilityName: ability.name,
            targetName: noTargetAbilities.includes(ability.id) ? null : (targetName || null),
        })

        if (!isSilent) {
            io.to(roomCode).emit('ABILITY_USED', {
                activatorId: me,
                activatorName,
                abilityName: ability.name,
                abilityDesc: ability.desc,
                targetId,
                targetName,
                category,
            })
        }

        const sendPeek = (values) => {
            room.peeked ??= {}
            room.peeked[me] ??= {}
            room.peeked[me][targetId] = { ...room.peeked[me][targetId], ...values }
            socket.emit('PEEK_RESULT', { targetId, targetName, values })
        }

        switch (ability.id) {

            case 'spy_health':
            case 'spy_age': {
                const cat = ability.peekCat
                const val = room.cards[targetId]?.[cat]
                sendPeek(val ? { [cat]: val } : {})
                break
            }
            case 'spy_all': {
                const closedCats = shuffle(CATEGORIES.filter(cat => !room.revealedCards[targetId]?.[cat])).slice(0, 2)
                const closed = {}
                for (const cat of closedCats) closed[cat] = room.cards[targetId]?.[cat]
                sendPeek(closed)
                break
            }

            case 'reveal_health':
            case 'reveal_baggage':
            case 'reveal_fact':
            case 'reveal_hobby':
            case 'reveal_age': {
                const cat = ability.revealCat
                const val = room.cards[targetId]?.[cat]
                if (val) {
                    if (!room.revealedCards[targetId]) room.revealedCards[targetId] = {}
                    room.revealedCards[targetId][cat] = val
                    io.to(roomCode).emit('CARD_REVEALED', { playerId: targetId, category: cat, value: val })
                }
                break
            }

            case 'shield_votes':
                room.shieldedPlayer = me
                break
            case 'shield_double':
                room.doubleVoter = me
                break
            case 'shield_redirect':
                room.shieldRedirectId = me
                break

            case 'veto_cancel':
                room.vetoCancelId = me
                break
            case 'veto_redirect':
                room.vetoRedirectId = me
                break

            case 'swap_one': {
                const myVal = room.cards[me][category]
                room.cards[me][category] = room.cards[targetId][category]
                room.cards[targetId][category] = myVal
                regenderCards(room, me, targetId)
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                break
            }
            case 'swap_all': {
                for (const cat of CATEGORIES) {
                    if (room.revealedCards[me]?.[cat] || room.revealedCards[targetId]?.[cat]) continue
                    const mine = room.cards[me][cat]
                    room.cards[me][cat] = room.cards[targetId][cat]
                    room.cards[targetId][cat] = mine
                }
                regenderCards(room, me, targetId)
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                break
            }
            case 'swap_health_two':
            case 'swap_baggage_two':
            case 'swap_hobby_two': {
                const cat = ability.swapCat
                const val1 = room.cards[targetId][cat]
                room.cards[targetId][cat] = room.cards[target2Id][cat]
                room.cards[target2Id][cat] = val1
                regenderCards(room, targetId, target2Id)
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                io.to(playerChannel(target2Id)).emit('MY_CARDS_UPDATE', { myCards: room.cards[target2Id] })
                break
            }

            case 'block_vote':
                room.blockedVoters.add(targetId)
                break
            case 'block_reveal':
                room.blockedRevealNext = targetId
                break

            case 'reassign_health':
            case 'reassign_baggage':
            case 'reassign_fact':
            case 'reassign_hobby': {
                const cat = ability.reassignCat
                const deck = deckFor(cat, room.adultContent, room.gentle, room.pack)
                const available = deck.filter(v => v !== neutralOf(room.cards[me][cat]))
                room.cards[me][cat] = genderize(getRandom(available.length > 0 ? available : deck), room.players[me]?.gender)
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                break
            }

            case 'chain_reveal': {
                const val = room.cards[targetId][category]
                if (!room.revealedCards[targetId]) room.revealedCards[targetId] = {}
                room.revealedCards[targetId][category] = val
                io.to(roomCode).emit('CARD_REVEALED', { playerId: targetId, category, value: val })
                break
            }
        }
    })

    on('USE_VETO_REVOTE', ({ roomCode, openCategory }) => {
        const room = getRoom(roomCode)
        if (!room) return
        if (room.pendingEliminatedId !== me || !room.players[me]) return
        const ability = room.abilities?.[me]
        if (!ability || ability.id !== 'veto_revote' || ability.used) return
        if (!isCategory(openCategory) || room.revealedCards[me]?.[openCategory]) {
            socket.emit('ACTION_ERROR', { message: 'Обери закриту картку' })
            return
        }

        ability.used = true
        socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
        io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
        room.pendingEliminatedId = null
        room.pendingAbilityEvents = null
        clearRoomTimer(room, 'revote')

        const val = room.cards[me]?.[openCategory]
        if (val) {
            if (!room.revealedCards[me]) room.revealedCards[me] = {}
            room.revealedCards[me][openCategory] = val
            io.to(roomCode).emit('CARD_REVEALED', { playerId: me, category: openCategory, value: val })
        }

        room.players[me].alive = true

        io.to(roomCode).emit('ABILITY_USED', {
            activatorId: me,
            activatorName: room.players[me]?.name,
            abilityName: 'Вето: Перевибори',
            abilityDesc: 'Вимагає повторного голосування!',
        })

        room.phase = 'vote'
        room.votes = {}
        room.tiedCandidates = []
        resetAbilityEffects(room)
        io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
        io.to(roomCode).emit('VOTE_STARTED', { tiedCandidates: [] })
        tryResolveVote(roomCode, room)
    })

    on('REDIRECT_CONFIRM', ({ roomCode, targetId }) => {
        const room = getRoom(roomCode)
        if (!room || !room.pendingRedirectData) return
        const { activatorId, voters } = room.pendingRedirectData
        if (me !== activatorId) return
        if (typeof targetId !== 'string' || !voters.includes(targetId)) return
        confirmRedirect(roomCode, room, targetId)
    })

    on('DECLINE_REVOTE', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.pendingEliminatedId !== me) return
        declineRevote(roomCode, room)
    })

    on('TIE_CHOICE', ({ roomCode, choice }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game' || !room.tieDecision) return
        if (!isAlivePlayer(room, me) || !tieOptions(room).includes(choice)) return
        room.tieDecision.choices[me] = choice
        socket.emit('MY_TIE_CHOICE', { choice })
        tryResolveTieDecision(roomCode, room)
    })

    on('TOGGLE_READY', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return
        if (room.pendingEliminatedId || room.pendingRedirectData || room.tieDecision) return
        if (room.readyVoters[me]) {
            delete room.readyVoters[me]
        } else {
            if (mustRevealBeforeReady(room, me)) {
                socket.emit('ACTION_ERROR', { message: 'Спочатку відкрий картку цього раунду' })
                return
            }
            if (waitingFor(room).length > 0) {
                socket.emit('ACTION_ERROR', { message: 'Ще не всі відкрили картку цього раунду' })
                return
            }
            room.readyVoters[me] = true
        }
        checkReadyToVote(roomCode, room)
    })

    on('VOTE', ({ roomCode, targetId }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'vote') return
        if (!isAlivePlayer(room, me)) return
        if (room.blockedVoters.has(me)) return
        if (targetId === me || !isAlivePlayer(room, targetId)) return
        if (room.tiedCandidates?.length > 0 && !room.tiedCandidates.includes(targetId)) return

        room.votes[me] = targetId
        tryResolveVote(roomCode, room)
    })

    on('RESTART_GAME', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me) return
        if (room.phase === 'lobby') {
            io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
            return
        }
        clearRoomTimer(room, 'revote')
        clearRoomTimer(room, 'redirect')
        for (const player of Object.values(room.players)) {
            player.alive = true
            player.isHost = player.id === room.hostId
        }
        room.cards = {}
        room.revealedCards = {}
        room.votes = {}
        room.abilities = {}
        room.peeked = {}
        room.phase = 'lobby'
        room.round = 1
        room.blockedRevealNext = null
        room.blockedRevealCurrent = null
        room.abilityEvents = []
        room.pendingAbilityEvents = null
        room.pendingEliminatedId = null
        room.pendingRedirectData = null
        room.tiedCandidates = []
        room.tieDecision = null
        room.roundLog = []
        room.finalResult = null
        room.lastRoundResult = null
        room.readyVoters = {}
        resetAbilityEffects(room)
        resetRevealCounts(room)
        io.to(roomCode).emit('GAME_RESTARTED')
        io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
    })

    on('SURRENDER', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return
        if (room.pendingEliminatedId || room.pendingRedirectData || room.tieDecision) {
            socket.emit('ACTION_ERROR', { message: 'Зачекай, поки завершиться поточне рішення' })
            return
        }
        processElimination(roomCode, room, me, { surrender: true })
        if (room.phase === 'game') checkReadyToVote(roomCode, room)
    })

    socket.on('disconnect', () => {
        try {
            if (io.sockets.adapter.rooms.get(playerChannel(me))?.size) return
            for (const [roomCode, room] of [...rooms]) {
                if (room.players[me]) markDisconnected(roomCode, room, me)
            }
        } catch (err) {
            console.error('Error in disconnect:', err)
        }
    })
})

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        saveRoomsNow()
        process.exit(0)
    })
}

for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.on(event, (err) => {
        console.error(`💥 ${event}:`, err)
        saveRoomsNow()
        process.exit(1)
    })
}

loadRooms()

const PORT = process.env.PORT || 3001
server.listen(PORT, () => console.log(`Сервер запущено на порту ${PORT}`))

if (!isUnset(process.env.TELEGRAM_BOT_TOKEN)) {
    const { createBot } = require('./bot')
    createBot({
        token: process.env.TELEGRAM_BOT_TOKEN,
        adminChatId: isUnset(process.env.TELEGRAM_ADMIN_CHAT_ID) ? null : process.env.TELEGRAM_ADMIN_CHAT_ID,
        gameUrl: process.env.FRONTEND_URL,
        langFile: path.join(path.dirname(DATA_FILE), 'bot-langs.json'),
    }).start()
}

module.exports = { rooms, server, io, DISASTERS, BUNKER_AREAS, BUNKER_STAY, BUNKER_SUPPLIES, BUNKER_ROOMS, ABILITY_POOL }
