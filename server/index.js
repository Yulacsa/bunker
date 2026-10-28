const path = require('path')
// .env поруч із цим файлом — працює, з якої б папки не запускали сервер
require('dotenv').config({ path: path.join(__dirname, '.env') })
const express = require('express')
const http = require('http')
const { Server } = require('socket.io')
const cors = require('cors')
const crypto = require('crypto')
const fs = require('fs')
const { createClient } = require('@supabase/supabase-js')
const { DISASTER_DESCRIPTIONS, THREATS } = require('./content')

// ===== ПЕРЕВІРКА НАЛАШТУВАНЬ (.env) =====
// Заглушки з шаблону (.env.example) або порожні значення вважаємо "не заповнено"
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

// Оплата необовʼязкова: без ключів Stripe гра працює, лише купити преміум не вийде
const stripeConfigured = !isUnset(process.env.STRIPE_SECRET_KEY) && !isUnset(process.env.STRIPE_PRICE_ID)
const webhookConfigured = stripeConfigured && !isUnset(process.env.STRIPE_WEBHOOK_SECRET)
const stripe = stripeConfigured ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null
if (!stripeConfigured) console.warn('⚠ Stripe не налаштовано (STRIPE_SECRET_KEY / STRIPE_PRICE_ID) — покупка преміуму вимкнена')
else if (!webhookConfigured) console.warn('⚠ STRIPE_WEBHOOK_SECRET не заповнено — після оплати преміум не активується автоматично')

const supabaseAdmin = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
)

// Дозволені адреси фронтенду (через кому), за замовчуванням — FRONTEND_URL
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',').map(s => s.trim()).filter(Boolean)

// Довічні VIP (власник тощо) — тільки з .env, не з коду клієнта
const OWNER_EMAILS = (process.env.OWNER_EMAILS || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)

// ===== АВТОРИЗАЦІЯ / VIP =====
// Перевіряємо Supabase access token і повертаємо користувача (або null)
async function getUserFromToken(token) {
    if (typeof token !== 'string' || token.length === 0 || token.length > 4096) return null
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

// VIP шукаємо за id акаунта (переживе зміну email). Старі покупки, записані лише за email,
// теж рахуються — і при першій перевірці до них дописується user_id
async function checkVipServer(user) {
    if (!user?.email) return false
    const email = user.email.toLowerCase()
    if (OWNER_EMAILS.includes(email)) return true

    let row = null
    if (user.id) {
        const byId = await findActiveVipRow('user_id', user.id)
        row = byId.row
        // byId.error — найімовірніше, колонки user_id ще немає (SQL-міграцію не запущено)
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

// Записуємо покупку. Якщо міграцію з user_id ще не запущено — пишемо як раніше, лише email
async function activateVip({ email, userId, paymentIntent }) {
    const full = { email, user_id: userId || null, payment_intent: paymentIntent || null, is_active: true, expires_at: null }
    let { error } = await supabaseAdmin.from('vip_users').upsert(full, { onConflict: 'email' })
    if (error) {
        console.warn('VIP upsert with user_id failed, falling back to email only:', error.message)
        ;({ error } = await supabaseAdmin.from('vip_users').upsert({ email, is_active: true, expires_at: null }, { onConflict: 'email' }))
    }
    return error
}

// Повернення грошей: шукаємо покупку за платежем, потім за акаунтом і лише в крайньому разі за email
// (email людина могла змінити — тоді пошук за ним промахнувся б і преміум лишився б).
// Повертає кількість вимкнених записів або null, якщо база недоступна
async function revokeVipForPayment(paymentIntent) {
    const deactivate = async (column, value) => {
        const { data, error } = await supabaseAdmin
            .from('vip_users').update({ is_active: false }).eq(column, value).eq('is_active', true).select('email')
        return { count: data?.length ?? 0, error }
    }

    if (paymentIntent) {
        const byPayment = await deactivate('payment_intent', paymentIntent)
        if (!byPayment.error && byPayment.count > 0) return byPayment.count
        // byPayment.error — найімовірніше, колонки payment_intent ще немає (стара база)
    }

    const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent, limit: 1 })
    const session = sessions.data[0]
    if (session?.client_reference_id) {
        const byUser = await deactivate('user_id', session.client_reference_id)
        if (!byUser.error && byUser.count > 0) return byUser.count
    }
    const email = (session?.customer_email || session?.customer_details?.email || '').toLowerCase()
    if (!email) return 0
    const byEmail = await deactivate('email', email)
    if (byEmail.error) {
        console.error('Supabase refund update error:', byEmail.error)
        return null
    }
    return byEmail.count
}

// Ціна преміуму береться прямо зі Stripe — одне джерело правди, не треба дублювати в тексті.
// Кешуємо на 10 хвилин. Без налаштованого Stripe — null (клієнт просто не показує ціну)
let priceCache = { value: null, at: 0 }
async function getPremiumPrice() {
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

// ===== ОБМЕЖЕННЯ ЧАСТОТИ ЗАПИТІВ =====
// Простий лічильник у памʼяті: не більше max запитів за windowMs з однієї адреси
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
app.use(cors({ origin: ALLOWED_ORIGINS }))

// ===== STRIPE WEBHOOK (потрібен raw body — реєструємо ДО express.json) =====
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
        // async_payment_succeeded — для способів оплати, де гроші приходять пізніше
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
                    return res.status(500).send('DB error') // Stripe повторить webhook
                }
                console.log('Premium activated for:', email)
            }
        }

        // Повне повернення грошей — забираємо преміум
        if (event.type === 'charge.refunded' && event.data.object.refunded) {
            const paymentIntent = event.data.object.payment_intent
            const revoked = await revokeVipForPayment(paymentIntent)
            if (revoked === null) return res.status(500).send('DB error') // Stripe повторить webhook
            console.log(`Premium revoked after refund (${revoked} record(s)) for payment:`, paymentIntent)
        }
    } catch (err) {
        console.error('Webhook handler error:', err)
        return res.status(500).send('Server error')
    }

    res.json({ received: true })
})

// ===== JSON middleware для решти API =====
// На хостингу за проксі (Render, Railway…) задай TRUST_PROXY=1, щоб req.ip був адресою гравця.
// Без проксі не вмикай — інакше заголовок X-Forwarded-For можна підробити і обійти ліміт
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY))
app.use(express.json({ limit: '10kb' }))

// ===== СТАТУС ПОТОЧНОГО КОРИСТУВАЧА (VIP) =====
// Клієнт більше не читає vip_users сам — питає сервер
// Для хостингу: «сервер живий?» — якщо перестане відповідати, хостинг його перезапустить
app.get('/health', (req, res) => {
    res.json({ ok: true, rooms: rooms.size })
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

// ===== CREATE CHECKOUT SESSION =====
// Email беремо тільки з перевіреного токена, а не з тіла запиту
app.post('/api/create-checkout-session', rateLimit({ windowMs: 60 * 1000, max: 10 }), async (req, res) => {
    if (!stripe) return res.status(503).json({ error: 'Оплата поки не налаштована' })
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''

    try {
        const user = await getUserFromToken(token)
        if (!user?.email) return res.status(401).json({ error: 'Потрібно увійти в акаунт' })

        if (await checkVipServer(user)) {
            return res.status(400).json({ error: 'Преміум вже активний' })
        }

        // Хост купує преміум просто з лобі — повертаємо його назад у кімнату
        const returnTo = req.body?.returnTo === 'lobby' ? 'lobby' : 'home'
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
        console.error('Stripe checkout error:', err)
        res.status(500).json({ error: 'Помилка оплати' })
    }
})

const server = http.createServer(app)
const io = new Server(server, {
    cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 1e4, // 10 KB на повідомлення — більше грі не потрібно
})

// Скільки сокетів відкрито з кожного акаунта. Ліміт подій діє на один сокет, тож без цього
// скрипт міг би відкрити сотню підключень і обійти його (і витратити квоту Supabase).
// 8 — із запасом для гри кількома вкладками і короткого перекриття при реконекті
const MAX_SOCKETS_PER_USER = 8
const socketsPerUser = new Map() // userId → кількість відкритих сокетів

// Кожне підключення до сокета — тільки із залогіненим користувачем
io.use(async (socket, next) => {
    try {
        const user = await getUserFromToken(socket.handshake.auth?.token)
        if (!user) return next(new Error('unauthorized'))
        if ((socketsPerUser.get(user.id) || 0) >= MAX_SOCKETS_PER_USER) return next(new Error('too_many_connections'))
        // tabId — випадковий id вкладки з sessionStorage: переживає оновлення сторінки,
        // а кілька вкладок одного акаунта = різні гравці (зручно тестувати).
        // Підробити чужого гравця не вийде — у playerId входить перевірений user.id
        const tabId = socket.handshake.auth?.tabId
        if (typeof tabId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(tabId)) return next(new Error('bad_tab'))
        socket.data.playerId = opaquePlayerId(user.id, tabId)
        socket.data.userId = user.id
        socket.data.email = user.email
        socket.data.isVip = await checkVipServer(user)
        next()
    } catch (err) {
        console.error('Socket auth error:', err)
        next(new Error('unauthorized'))
    }
})

// ===== ДАНІ КАРТОК =====
const AGES = [18, 19, 20, 21, 22, 23, 24, 25, 27, 29, 30, 32, 34, 35, 37, 39, 40, 42, 44, 45, 47, 49,
    50, 52, 55, 57, 60, 63, 65, 68, 70, 73, 75, 78, 80, 83, 85, 88, 90, 93, 95, 98, 100]

// 21 рік, 22 роки, 25 років, 111 років
function formatAge(n) {
    const lastTwo = n % 100, last = n % 10
    if (last === 1 && lastTwo !== 11) return `${n} рік`
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${n} роки`
    return `${n} років`
}

const POOL = {
    // Вік — лише дорослі (18–100): діти з професією «Декан» ламали гру. Закінчення рахує formatAge
    'Вік': AGES.map(formatAge),
    'Професія': [
        'Лікар','Психолог','Вчитель','Програміст','Інженер','Будівельник','Фермер','Кухар','Водій','Пілот','Моряк','Біолог','Хімік','Фізик','Ветеринар','Пожежник','Поліцейський','Військовий','Архітектор','Дизайнер','Журналіст','Юрист','Електрик','Сантехнік','Рятувальник','Археолог','Геолог','Медсестра','Механік','Тілоохоронець','Метеоролог','Логіст','Парамедик','Токсиколог','Криміналіст','Перекладач','Фотограф',
        'Сексолог','Астронавт','Стюардеса','Декан','Бізнес-аналітик','Провідник','Клоун','Стриптизер','Фотограф диких тварин','Проститутка','Блогер','Астрофізик','Олігарх','Фізрук','Безробітний','Проктолог',
        'Сапер','Снайпер','Хакер','Контрабандист','Дресирувальник тварин','Шахтар','Лісник','Реаніматолог','Слідчий','Акробат','Підривник','Психіатр','Ворожка','Байкер','Мисливець','Гробар','Тюремний охоронець','Найманець',
        'Дегустатор отрути','Професійний плакальник на похоронах','Людина-реклама','Змієлов','Збирач павутини','Нишпорка','Дресирувальник бліх','Офіційний дегустатор піци','Криптовалютний монах','Мисливець за привидами','Найманий друг','Професійний стоятель в черзі','Астролог','Коуч з саморозвитку','Коментатор футболу','Крипто-трейдер'
    ],
    'Здоровя': [
        'Абсолютно здоровий','Відмінна фізична форма','Надзвичайна витривалість','Сильний імунітет','Може довго не їсти','Добре бачить у темряві','Ідеальна памʼять','Висока стресостійкість','Швидке загоювання ран',
        'Астма','Діабет','Серцева хвороба','Депресія','Епілепсія','Глухота','Параліч ноги','Артрит','Клаустрофобія','Залежність від алкоголю','Хронічний біль','Безсоння','Поганий зір','Ожиріння','Тривожність',
        'Аутизм','50% шкіри спалено','Травма голови','Погано зрослася кістка після перелому','Деменція','Дислексія','Цистит','Алергія на цитрус','Надлишковий целюліт','Не вимовляє «р» і «л»','Лунатик','Променева хвороба','Непереносимість лактози','Діарея','Психічні відхилення','Шизофренія',
        'Нарколепсія (засинає раптово)','Альбінізм','Дальтонізм','Тремор рук','Хронічна мігрень','Паркінсон','Розсіяний склероз','Анорексія','Булімія','Синдром Аспергера','СДУГ','Панічні атаки','Агорафобія','Акрофобія','Арахнофобія','Втратив руку','Протез ноги','Глухий на одне вухо','Заїкання','Хронічна втома',
        'Синдром Туретта','Синдром камʼяної людини','Синдром карпального каналу','Дермографізм','Аквагенна кропивʼянка','Вітіліго','Синдром чужої руки','Синдром розщепленого мозку','Синдром Урбаха-Віте (відсутній страх)','Сліпота на 50%','Не бачить на одне око','Хромає','Збільшені лімфовузли','Проблема з травленням','Часткова втрата памʼяті','Слабкий імунітет','Не чує запахи','Алергія на пил',
        'Не чує біль в руках','Порушені нервові закінчення в кінцівках','Низький апетит','Розлад харчової поведінки','ОКР','Ністагм','Метеочутливість суглобів','Теніоз (бичачий ціпʼяк)','Судома мʼязів','Часті судоми','Тахікардія','Погана координація','Часті запаморочення','Хронічна гикавка','Чутливість до яскравого світла','Непереносимість голосних звуків','Холодні кінцівки','Надмірна пітливість'
    ],
    'Хобі': [
        'Плавання','Біг','Йога','Скелелазіння','Велоспорт','Бокс','Карате','Дзюдо','Стрільба з лука','Метання ножів','Паркур','Кросфіт','Важка атлетика','Боротьба','Фехтування','Стрибки з парашутом','Рукопашний бій','Тріатлон','Вільна боротьба','Акробатика',
        'Колекціонування зброї','Нічні прогулянки цвинтарем','Сталкерінг','Дресирування тарганів','Розгадування теорій змови','Магія і фокуси','Збір інформації про людей','Підслуховування розмов','Колекціонування отруйних рослин','Гра в азартні ігри','Вивчення культів і сект','Написання анонімних листів','Розмови з уявними друзями','Нишпорення по смітниках','Фотографування незнайомців','Вивчення методів маніпуляцій','Запис снів у щоденник','Колекціонування черепів тварин','Підробка документів як хобі',
        'Вивчення серійних вбивць','Колекціонування новин про катастрофи','Написання некрологів для живих людей','Вивчення ядів і хімії','Розведення павуків','Дресирування змій','Підробка грошей як хобі','Стеження за літаками вночі','Нічна фотографія','Паркур по дахах','Злам замків','Скелелазіння без страховки','Екстремальне голодування','Купання в крижаній воді','Нічне орієнтування в незнайомих місцях','Пошук скарбів з металодетектором','Знайомства в інтернеті як спосіб життя','Написання еротичних оповідань','Відкриті стосунки як філософія',
        'Перша медична допомога','Вирощування їжі вдома','Розведення вогню без сірників','Будівництво укриттів','Очищення води підручними засобами','Ремонт електрики','Встановлення пасток на тварин','Виготовлення ліків з трав','Шиття і ремонт одягу','Знання радіозвʼязку','Будівництво з дерева','Виживання в екстремальних умовах','Знання хімії вибухових речовин','Вирощування грибів вдома','Основи військової тактики',
        'Риболовля','Садівництво','Бджільництво','Збір грибів','Готування екзотичних страв','Радіоаматорство','Столярство','Зварювання','Вивчення мов','Астрономія','Читання','Шахи','Фотографія','Написання книг','Акторство','Колекціонування пікантних фото','Збір трав','Виживання в лісі','Орієнтування без карти',
        'Збірка компʼютерів','Електроніка','Вишивання','Вʼязання','Оригамі','Малювання','Ліплення','Спів','Танці','Криптографія','Дресирування тварин','Розбирається в їстівних рослинах','Медитація','Гіпноз як хобі','Вивчення бойових мистецтв','Волонтерство в хоспісі','Догляд за людьми похилого віку','Спілкування з увʼязненими','Вивчення кримінальних справ'
    ],
    'Багаж': [
        'Аптечка','Ніж','Пістолет (з патронами)','Вода (5 л)','Їжа (7 днів)','Насіння','Інструменти','Ліхтарик','Генератор','Сонячна панель','Радіо','Карта','Компас','Спальник','Газова плитка','Медичні препарати','Антибіотики','Сокира','Лопата','Запальничка','Фільтр води','Бінокль','Протигаз','Консерви','Бронежилет',
        'Отрута від комах і мишей','Енциклопедія','Навушники','Інвентар для фокусів','Книги','Інвентар для сексу','Шахи','Продукти для перегляду ТВ','Костюм від радіації','Костюм пожежника','Настільні ігри',
        'Мотузка (20м)','Скотч','Тепловізор','Рація','Супутниковий телефон','Ноутбук з автономним живленням','Сонячна зарядка для телефону','Набір для шиття','Швейцарський ніж','Капкани на тварин','Вудка з приладдям','Антидот від отрути','Хірургічний набір','Флешка з інфо про виживання','Алкоголь (для дезінфекції)','Цигарки (для торгівлі)','Золото (для торгівлі)','Дитяча іграшка',
        'Книга з рецептами отрут','Набір для тату','Садові ножиці','Поліцейські кайданки','Детектор брехні','Кристали для медитації','Набір для злому замків','Сигнальна ракета','Ліхтарик для дискотеки','Мегафон','Надувний човен','Рибальська сітка','Самогонний апарат','Намет на 1 людину','Акваріум з рибками',
        'Масажер','Запас кока-коли на тиждень','Маска від чуми','Чай пуер','Набір для коктейлів','Ящик мандаринів','Прикраси для дому','Інкубатор з тваринами','Кіт',
        'Арбалет','Запас інсуліну','Кисневий балон','Носилки','Бронепластини','Термос з кавою','Блокнот і ручки','Портативна піч','Вугілля для обігріву','Плед','Теплий одяг на зиму','Маска для сну','Дитяче харчування','Антидепресанти','Окуляри нічного бачення','Мʼякі іграшки','Шкільні підручники','Інвентар для спортивних ігор'
    ],
    'Факт': [
        'Геній','IQ 160','Лідер','Маніпулятор','Фотографічна памʼять','Двомовний','Військовий досвід','Пережив катастрофу','Командний гравець',
        'Знає розташування ще одного бункеру','Маніяк','Тримав/ла в підвалі людей','Цькував однокласників','Таролог','Вміє орієнтуватися по зірках','Довідка про всі вакцини','Виступав в цирку','Розуміється в медикаментах','Працював/ла в дитячому будинку','Вірить що земля плоска','Фобія жуків','На ньому порча','Говорить під час сну','Жорсткий інтроверт','Пережив/ла насильство','Сидів у вʼязниці за крадіжку','Ломка за солодким','Спас людину з пожежі','Ігроман','Грамота по Доті','Закінчив школу з червоним дипломом','Вундеркінд',
        'Знає азбуку Морзе','Пройшов курс виживання в лісі','Боїться крові','Знає як очистити воду підручними засобами','Вірить в НЛО і готується до вторгнення','Має хронічний страх самотності','Колишній санітар','Знає мову жестів','Провів 30 днів на самоті в лісі','Зламав компʼютер держструктури','Ніколи не спав більше 4 годин','Носить щоденник і записує все','Вміє готувати з нічого','Перший раз вийшов з дому у 25',
        'Зрадив найкращого друга заради грошей','Ніколи не виконує обіцянок','Розповідає всі секрети що чує','Паніка при стресі — підставить весь бункер','Займався інтернет-шахрайством','Постійно перекладає відповідальність на інших','Вкрав у власної сімʼї','Не вміє мовчати навіть коли треба','Підпалив чуже майно','Продав інформацію конкурентам','Алкоголік який не визнає проблему','Панічні атаки в замкнутому просторі','Ніколи не мився більше тижня','Бреше навіть коли немає сенсу','Вкрав документи колеги',
        'Колекціонує чужі речі','Ніколи не чистить зуби','Розмовляє сам з собою вголос','Їсть тільки одну страву роками','Вірить що він обраний богом','Ніколи не вибачається','Записує все що роблять сусіди','Боїться парних чисел','Плаче від реклами','Ніколи не був тверезим','Знає всі теорії змови','Має колекцію зубів','Розмовляє з рослинами','Вважає себе вампіром','Спить у труні як хобі','Їсть землю','Нюхає чуже волосся',
        'Мав/ла клінічну смерть і повернувся','Перебував/ла в секті','Пережив/ла авіакатастрофу','Знає як зламувати замки','Одержимий/а чистотою (ОКР)','Дезертир','Продавав наркотики в школі','Вірить що бачить привидів','Виграв мільйон і програв за тиждень','Навчав/ла дітей стріляти','Любить прати чужу білизну'
    ]
}

const DISASTERS = [
    'Пожежа','Зомбіапокаліпсис','Ядерна війна','Чума','Цунамі затопило все','Землетрус','Сонячні промені більше 1000 градусів','Метеорит','Витік радіації','Голод','Глобальне потепління затопило міста','Вірус що знищує всі рослини','Радіоактивний дощ','Темрява (сонце зникло)','Нашестя щурів','Епідемія сну (всі засинають назавжди)','Вірус агресії (всі стають агресивними)','Вірус що знищує памʼять','Нашестя дронів','Хімічний завод вибухнув','Масове зникнення тварин','Апокаліпсис від грибів','Падіння астероїда в океан','Глобальні лісові пожежі','Отруєння атмосфери','Нашестя крокодилів','Вимирання бджіл і голод','Колапс економіки і голод','Епідемія сказу','Озонова діра (сонце вбиває)','Нашестя комах','Падіння супутників','Штучний інтелект захопив світ','Ядерна зима','Масове отруєння води',
    'Нашестя павуків','Токсичний туман','Глобальна засуха','Повінь','Хімічна атака','Біологічна зброя','Падіння інтернету назавжди','Інопланетне вторгнення','Магнітна буря (вся електроніка мертва)','Льодовиковий період','Супервулкан','Вірус що робить людей безумними','Магнітні полюси помінялись','Масове самогубство птахів','Токсичні гриби покрили землю','Епідемія сліпоти','Глобальний землетрус','Вулкан Єллоустоун прокинувся'
]

const CATEGORIES = ['Вік', 'Професія', 'Здоровя', 'Хобі', 'Багаж', 'Факт']

// Карти 18+ — потрапляють у гру, тільки якщо хост увімкнув режим 18+.
// Сюди ж — насильство, наркотики й жорсткі злочини, щоб без 18+ гра була мʼякою
const ADULT_CARDS = new Set([
    // сексуальне
    'Стриптизер', 'Проститутка', 'Інвентар для сексу',
    'Колекціонування пікантних фото', 'Написання еротичних оповідань', 'Відкриті стосунки як філософія',
    // насильство, наркотики, залежності
    'Маніяк', 'Тримав/ла в підвалі людей', 'Пережив/ла насильство', 'Продавав наркотики в школі',
    'Ніколи не був тверезим', 'Алкоголік який не визнає проблему',
])

// Явні плюси для бункера. Кожен гравець отримує хоча б один — у Здоровʼї або у Факті,
// інакше персонаж «мертвий» з першого раунду і сперечатися йому нема чим
const GOOD_HEALTH = new Set([
    'Абсолютно здоровий', 'Відмінна фізична форма', 'Надзвичайна витривалість', 'Сильний імунітет',
    'Може довго не їсти', 'Добре бачить у темряві', 'Ідеальна памʼять', 'Висока стресостійкість', 'Швидке загоювання ран',
])
const GOOD_FACTS = new Set([
    'Геній', 'IQ 160', 'Лідер', 'Фотографічна памʼять', 'Двомовний', 'Військовий досвід', 'Пережив катастрофу',
    'Командний гравець', 'Знає розташування ще одного бункеру', 'Вміє орієнтуватися по зірках', 'Довідка про всі вакцини',
    'Розуміється в медикаментах', 'Спас людину з пожежі', 'Закінчив школу з червоним дипломом', 'Вундеркінд',
    'Знає азбуку Морзе', 'Пройшов курс виживання в лісі', 'Знає як очистити воду підручними засобами', 'Колишній санітар',
    'Знає мову жестів', 'Провів 30 днів на самоті в лісі', 'Вміє готувати з нічого', 'Знає як зламувати замки',
])

// Колода категорії для конкретної кімнати (з урахуванням режиму 18+)
function cardPool(room, cat) {
    return room.adultContent ? POOL[cat] : POOL[cat].filter(v => !ADULT_CARDS.has(v))
}

// ===== КАРТКА БУНКЕРА =====
// Від неї залежить, хто корисний: лікар цінніший, якщо в бункері немає медпункту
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
function generateBunker() {
    const rooms = shuffle(BUNKER_ROOMS).slice(0, 3)
    return {
        area: getRandom(BUNKER_AREAS),
        stay: getRandom(BUNKER_STAY),
        supplies: getRandom(BUNKER_SUPPLIES),
        rooms,
    }
}

// ===== ЗДІБНОСТІ =====
const ABILITY_POOL = {
    'Підглядання': [
        { id: 'spy_health', category: 'Підглядання', name: 'Підглядання: Здоровʼя', desc: 'Таємно побачити Здоровʼя обраного гравця', timing: 'game', target: 'player', peekCat: 'Здоровя' },
        { id: 'spy_age',    category: 'Підглядання', name: 'Підглядання: Вік',       desc: 'Таємно побачити Вік обраного гравця',        timing: 'game', target: 'player', peekCat: 'Вік' },
        { id: 'spy_all',    category: 'Підглядання', name: 'Підглядання: Дві',       desc: 'Таємно побачити дві випадкові закриті карти обраного гравця', timing: 'game', target: 'player' },
    ],
    'Розкриття': [
        { id: 'reveal_health',   category: 'Розкриття', name: 'Розкриття: Здоровʼя', desc: 'Відкрити Здоровʼя обраного гравця для всіх', timing: 'game', target: 'player', revealCat: 'Здоровя' },
        { id: 'reveal_baggage',  category: 'Розкриття', name: 'Розкриття: Багаж',     desc: 'Відкрити Багаж обраного гравця для всіх',    timing: 'game', target: 'player', revealCat: 'Багаж' },
        { id: 'reveal_fact',     category: 'Розкриття', name: 'Розкриття: Факт',      desc: 'Відкрити Факт обраного гравця для всіх',     timing: 'game', target: 'player', revealCat: 'Факт' },
        { id: 'reveal_hobby',    category: 'Розкриття', name: 'Розкриття: Хобі',      desc: 'Відкрити Хобі обраного гравця для всіх',     timing: 'game', target: 'player', revealCat: 'Хобі' },
        { id: 'reveal_age',      category: 'Розкриття', name: 'Розкриття: Вік',       desc: 'Відкрити Вік обраного гравця для всіх',      timing: 'game', target: 'player', revealCat: 'Вік' },
    ],
    'Захист': [
        { id: 'shield_votes',    category: 'Захист', name: 'Захист: Імунітет',         desc: 'Голоси проти тебе цього раунду не рахуються',                          timing: 'game', target: 'none' },
        { id: 'shield_double',   category: 'Захист', name: 'Захист: Подвійний голос',  desc: 'Твій голос рахується двічі цього раунду',                              timing: 'game', target: 'none' },
        { id: 'shield_redirect', category: 'Захист', name: 'Захист: Перехоплення',     desc: 'Якщо тебе виключають — залишаєшся, виходить хто мав найменше голосів', timing: 'game', target: 'none' },
    ],
    'Обмін': [
        { id: 'swap_one',         category: 'Обмін', name: 'Обмін: Одна карта',     desc: 'Поміняй одну свою закриту карту з закритою картою обраного гравця (всі бачать категорію)',   timing: 'game', target: 'player_category' },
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
        { id: 'veto_revote',   category: 'Вето', name: 'Вето: Перевибори',      desc: 'Якщо тебе виключили — відкрий одну закриту карту і вимагай повторне голосування',     timing: 'post_elimination', target: 'none' },
    ],
    'Перепризначення': [
        { id: 'reassign_health',  category: 'Перепризначення', name: 'Перепризначення: Здоровʼя', desc: 'Замінити своє закрите Здоровʼя на нове рандомне', timing: 'game', target: 'none', reassignCat: 'Здоровя' },
        { id: 'reassign_baggage', category: 'Перепризначення', name: 'Перепризначення: Багаж',     desc: 'Замінити свій закритий Багаж на новий рандомний',   timing: 'game', target: 'none', reassignCat: 'Багаж' },
        { id: 'reassign_fact',    category: 'Перепризначення', name: 'Перепризначення: Факт',      desc: 'Замінити свій закритий Факт на новий рандомний',    timing: 'game', target: 'none', reassignCat: 'Факт' },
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

// Fisher–Yates: рівномірне перемішування (sort з Math.random дає перекіс)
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

// ===== СТАН КІМНАТ =====
// Map замість {} — щоб код "__proto__" / "constructor" не повертав службові обʼєкти
const rooms = new Map()

const FREE_MAX_PLAYERS = 8
const VIP_MAX_PLAYERS = 30   // "необмежено" для гравців, але захист від спаму
const MIN_PLAYERS = 4
const MAX_NAME_LENGTH = 20
const PAYMENT_GRACE_MS = 10 * 60 * 1000 // хост пішов на сторінку оплати — кімната його чекає
const LOBBY_RECONNECT_MS = 30 * 1000     // скільки чекаємо гравця після розриву в лобі
const GAME_RECONNECT_MS = 2 * 60 * 1000  // ... і під час гри
const PENDING_DECISION_MS = 30 * 1000    // час на вибір при перенаправленні / перевиборах
const MAX_ROOMS = 2000                   // захист памʼяті сервера від спаму кімнатами
const MAX_ROOMS_PER_MINUTE = 5           // нових кімнат на один акаунт
const SOCKET_EVENTS_MAX = 40             // подій від одного сокета...
const SOCKET_EVENTS_WINDOW_MS = 10 * 1000 // ...за 10 секунд
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // без 0/O, 1/I
const ROOM_CODE_LENGTH = 5               // 32^5 ≈ 33 млн кодів — перебором не вгадати
const MAX_FAILED_JOINS = 10              // невдалих спроб ввести код...
const FAILED_JOIN_WINDOW_MS = 5 * 60 * 1000 // ...за 5 хвилин

// ===== ЗБЕРЕЖЕННЯ КІМНАТ НА ДИСК =====
// Щоб перезапуск сервера не обривав ігри: стан пишемо у файл і читаємо при старті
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
        // Пишемо у тимчасовий файл і перейменовуємо — файл ніколи не буде наполовину записаним
        const tmp = `${DATA_FILE}.tmp`
        fs.writeFileSync(tmp, serializeRooms())
        fs.renameSync(tmp, DATA_FILE)
    } catch (err) {
        console.error('Save rooms error:', err)
    }
}

// Багато змін підряд → один запис
function scheduleSave() {
    if (!saveTimer) saveTimer = setTimeout(saveRoomsNow, 500)
}

function loadRooms() {
    let data
    try {
        data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    } catch (err) {
        if (err.code !== 'ENOENT') console.error('Load rooms error:', err)
        return
    }
    for (const [code, saved] of Object.entries(data)) {
        if (!isValidRoomCode(code) || !saved?.players) continue
        const room = { ...saved, blockedVoters: new Set(saved.blockedVoters || []), timers: {}, readyVoters: saved.readyVoters || {} }
        rooms.set(code, room)
        // Після перезапуску всі вважаються відключеними, поки не повернуться
        for (const playerId of Object.keys(room.players)) markDisconnected(code, room, playerId)
        // Незавершені вибори — знову даємо 30 секунд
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

// Кожен гравець має власну socket.io-кімнату — так повідомлення доходять
// після перепідключення (у нового сокета інший socket.id, але той самий playerId)
const playerChannel = (playerId) => `player:${playerId}`

// Ідентифікатор гравця бачать усі в кімнаті — тому не показуємо в ньому Supabase UUID акаунта.
// HMAC дає той самий id для того ж акаунта й вкладки (повернення після оновлення працює), але назад не розгортається
const PLAYER_ID_SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY
function opaquePlayerId(userId, tabId) {
    return crypto.createHmac('sha256', PLAYER_ID_SECRET).update(`${userId}:${tabId}`).digest('base64url').slice(0, 22)
}

// ===== ВАЛІДАЦІЯ ВХІДНИХ ДАНИХ =====
function isValidRoomCode(code) {
    return typeof code === 'string' && /^[A-Z0-9]{3,8}$/.test(code)
}

function cleanName(name) {
    if (typeof name !== 'string') return ''
    return name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME_LENGTH)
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

// Скільки карт гравець може відкрити цього раунду.
// Ідея: щоб до кінця гри відкрилися майже всі карти — ділимо закриті карти гравця
// на кількість виключень, що лишились. У малих іграх виходить 2 за раунд, у великих — 1.
// ТА САМА формула є в клієнті (GamePage.tsx, revealLimit) — міняти разом!
function maxRevealsPerRound(room, playerId) {
    const closedNow = CATEGORIES.filter(cat => !room.revealedCards[playerId]?.[cat]).length
    // Рахуємо від початку раунду: карти, відкриті цього раунду, теж були закриті
    const closedAtRoundStart = closedNow + (room.revealsThisRound[playerId] || []).length
    const alive = Object.values(room.players).filter(p => p.alive).length
    const eliminationsLeft = Math.max(1, alive - room.targetSurvivors)
    return Math.min(2, Math.max(1, Math.ceil(closedAtRoundStart / eliminationsLeft)))
}

// Чи мусить гравець відкрити карту, перш ніж натиснути «Готовий»
function mustRevealBeforeReady(room, playerId) {
    if (room.blockedRevealCurrent === playerId) return false              // йому заборонили відкривати
    if ((room.revealsThisRound[playerId] || []).length > 0) return false  // уже відкрив
    return CATEGORIES.some(cat => !room.revealedCards[playerId]?.[cat])   // є що відкривати
}

// Промахи з кодом кімнати: людина може помилитися кілька разів, скрипт-перебирач — тисячі
const failedJoins = new Map() // userId → час невдалих спроб
function recentFailedJoins(userId) {
    const now = Date.now()
    return (failedJoins.get(userId) || []).filter(t => now - t < FAILED_JOIN_WINDOW_MS)
}
function allowJoinAttempt(userId) {
    return recentFailedJoins(userId).length < MAX_FAILED_JOINS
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

// Новий раунд відкриття карт — після кожного ROUND_RESULT
// revealsThisRound[playerId] = категорії, відкриті гравцем у цьому раунді
function resetRevealCounts(room) {
    room.revealsThisRound = {}
}

// ===== ТАЙМЕРИ КІМНАТИ =====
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

// Повертає текст помилки, якщо здібність не можна застосувати, або null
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

    if (ability.revealCat && !isClosed(targetId, ability.revealCat)) return 'У гравця ця карта вже відкрита'
    if (ability.swapCat && (!isClosed(targetId, ability.swapCat) || !isClosed(target2Id, ability.swapCat))) {
        return 'В обох гравців ця карта має бути закрита'
    }
    if (ability.reassignCat && !isClosed(actorId, ability.reassignCat)) return 'Твоя карта вже відкрита'
    if (ability.id === 'spy_all' && !CATEGORIES.some(cat => isClosed(targetId, cat))) return 'У гравця вже немає закритих карт'
    if (ability.id === 'swap_all' && !CATEGORIES.some(cat => isClosed(actorId, cat) && isClosed(targetId, cat))) {
        return 'Немає карт, закритих в обох — міняти нічого'
    }
    if (ability.id === 'swap_one' && (!isClosed(actorId, category) || !isClosed(targetId, category))) {
        return 'Обидві карти мають бути закриті'
    }
    if (ability.id === 'chain_reveal') {
        if (!isCategory(category)) return 'Обери категорію'
        if (!(room.revealsThisRound[actorId] || []).includes(category)) return 'Спочатку відкрий цю картку в цьому раунді'
        if (!isClosed(targetId, category)) return 'У гравця ця карта вже відкрита'
    }
    return null
}

// Скільки здібностей у грі і скільки вже використано — бачать усі (без того, у кого саме)
function abilityStats(room) {
    const all = Object.values(room.abilities || {})
    return { total: all.length, used: all.filter(a => a.used).length }
}

function resetAbilityEffects(room) {
    room.shieldedPlayer    = null   // голоси проти не рахуються
    room.doubleVoter       = null   // голос рахується двічі
    room.shieldRedirectId  = null   // якщо виключають — redirect до least voted
    room.vetoRedirectId    = null   // якщо виключають — redirect до voter
    room.vetoCancelId      = null   // скасувати результат (нічия)
    room.blockedVoters     = new Set()
    // blockedRevealNext залишається між раундами
}

function createRoom(roomCode, hostId, hostName, isVip) {
    const room = {
        hostId,
        isVip,  // ліміти кімнати — за статусом того, хто її створив
        phase: 'lobby',
        players: { [hostId]: { id: hostId, name: hostName, isHost: true, alive: true, connected: true } },
        cards: {},
        revealedCards: {},
        votes: {},
        abilities: {},
        abilitiesEnabled: false,
        blockedRevealNext: null,
        blockedRevealCurrent: null,
        abilityEvents: [],
        pendingVoteBreakdown: null,
        pendingAbilityEvents: null,
        tiedCandidates: [],
        roundLog: [],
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
    }
}

// Видаляємо гравця з кімнати остаточно (вихід або не повернувся вчасно)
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

    // Гравець, якого чекали для рішення, пішов — не чекаємо 30 секунд
    if (room.pendingEliminatedId === playerId) {
        room.pendingEliminatedId = null
        room.pendingVoteBreakdown = null
        room.pendingAbilityEvents = null
        clearRoomTimer(room, 'revote')
    }
    if (room.pendingRedirectData?.activatorId === playerId) {
        const stillHere = room.pendingRedirectData.voters.filter(id => room.players[id])
        confirmRedirect(roomCode, room, stillHere.length ? getRandom(stillHere) : null)
    }

    if (endGameIfTooFewAlive(roomCode, room)) return
    if (room.phase === 'vote') tryResolveVote(roomCode, room)
    else checkReadyToVote(roomCode, room)
    scheduleSave()
}

// Розрив зʼєднання: не видаляємо одразу, а даємо час повернутись
function markDisconnected(roomCode, room, playerId) {
    const player = room.players[playerId]
    if (!player) return
    player.connected = false
    io.to(roomCode).emit('PLAYERS_UPDATE', room.players)

    const paying = room.phase === 'lobby' && room.payingPlayerId === playerId && Date.now() < (room.payingUntil || 0)
    const graceMs = paying ? PAYMENT_GRACE_MS : room.phase === 'lobby' ? LOBBY_RECONNECT_MS : GAME_RECONNECT_MS
    setRoomTimer(room, `reconnect:${playerId}`, graceMs, () => {
        if (rooms.get(roomCode) === room) removePlayer(roomCode, room, playerId)
    })
    // Голосування не чекає на тих, хто відключився
    if (room.phase === 'vote') tryResolveVote(roomCode, room)
    else checkReadyToVote(roomCode, room)
    scheduleSave()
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

// Виходимо з усіх інших кімнат — інакше один гравець "висить" у десятках кімнат
function leaveOtherRooms(socket, keepCode) {
    const me = socket.data.playerId
    for (const [code, room] of [...rooms]) {
        if (code !== keepCode && room.players[me]) {
            socket.leave(code)
            removePlayer(code, room, me)
        }
    }
}

const roomCreations = new Map() // userId → час останніх створень кімнат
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

// Додаємо гравця в лобі з перевіркою фази, ліміту та імені
function joinRoom(socket, roomCode, room, playerName) {
    const me = socket.data.playerId
    if (room.players[me]) {
        // Повернення після оновлення сторінки / розриву
        markConnected(socket, roomCode, room, me)
        socket.emit('ROOM_INFO', roomInfo(roomCode, room))
        socket.emit('PLAYERS_UPDATE', room.players)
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
            // Хосту — підказка, що хтось не зміг зайти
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
    leaveOtherRooms(socket, roomCode) // гравець може бути лише в одній кімнаті
    room.players[me] = { id: me, name: playerName, isHost: false, alive: true, connected: true }
    socket.join(roomCode)
    socket.emit('ROOM_INFO', roomInfo(roomCode, room))
    io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
}

// ===== ГОТОВНІСТЬ ДО ГОЛОСУВАННЯ =====
function getReadyStatus(room) {
    const eligible = Object.values(room.players).filter(p => p.alive && p.connected)
    const readyIds = eligible.filter(p => room.readyVoters[p.id]).map(p => p.id)
    return { readyIds, needed: Math.floor(eligible.length / 2) + 1 }
}

// Після кожної зміни (натиснули "Готовий", хтось вийшов чи відключився) — може, вже більшість
function checkReadyToVote(roomCode, room) {
    if (room.phase !== 'game' || room.pendingEliminatedId || room.pendingRedirectData) return
    if (room.tieDecision) { tryResolveTieDecision(roomCode, room); return }
    const status = getReadyStatus(room)
    if (status.readyIds.length > 0 && status.readyIds.length >= status.needed) {
        startVote(roomCode, room)
        return
    }
    io.to(roomCode).emit('READY_UPDATE', status)
}

function startVote(roomCode, room) {
    room.phase = 'vote'
    room.votes = {}
    room.readyVoters = {}
    // Повідомляємо заблокованих гравців
    for (const blockedId of room.blockedVoters) {
        io.to(playerChannel(blockedId)).emit('VOTE_BLOCKED')
    }
    io.to(roomCode).emit('VOTE_STARTED', { tiedCandidates: room.tiedCandidates || [] })
    tryResolveVote(roomCode, room)
}

// ===== ГОЛОСУВАННЯ =====
// Голосують живі, підключені й не заблоковані гравці
function getEligibleVoters(room) {
    return Object.values(room.players).filter(p => p.alive && p.connected && !room.blockedVoters?.has(p.id))
}

function buildVoteBreakdown(room) {
    return Object.entries(room.votes)
        .filter(([id]) => room.players[id])
        .map(([vid, tid]) => ({ voterName: room.players[vid]?.name ?? '?', targetName: room.players[tid]?.name ?? '?' }))
}

// Викликається після кожного голосу, виходу чи розриву — якщо всі, хто може, проголосували, рахуємо
function tryResolveVote(roomCode, room) {
    if (room.phase !== 'vote') return
    const eligible = getEligibleVoters(room)
    const voted = eligible.filter(p => room.votes[p.id]).length
    io.to(roomCode).emit('VOTE_COUNT', { voted, total: eligible.length })
    if (eligible.length === 0 || voted < eligible.length) return
    resolveVote(roomCode, room)
}

function resolveVote(roomCode, room) {
    // ── Підрахунок голосів ──
    const tally = {}
    for (const [voterId, vid] of Object.entries(room.votes)) {
        if (!room.players[voterId]) continue
        const weight = room.doubleVoter === voterId ? 2 : 1
        tally[vid] = (tally[vid] || 0) + weight
    }

    // Захист: голоси проти не рахуються
    if (room.shieldedPlayer) delete tally[room.shieldedPlayer]

    // Якщо звужене голосування — ігноруємо голоси не за кандидатів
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

    // Вето: скасувати — нічия (скидає звужене голосування теж)
    if (eliminatedId && room.vetoCancelId) {
        eliminatedId = null
        room.tiedCandidates = []
    }

    // Вето: перенаправлення
    if (eliminatedId && room.vetoRedirectId === eliminatedId) {
        const redirectActivatorId = room.vetoRedirectId // зберігаємо до resetAbilityEffects
        const voters = Object.entries(room.votes)
            .filter(([voter, vid]) => vid === eliminatedId && room.players[voter])
            .map(([voter]) => voter)
        if (voters.length === 1) {
            const originalId = eliminatedId
            eliminatedId = voters[0]
            // Додаємо інформацію про спрацювання redirect
            room.abilityEvents.push({
                activatorName: room.players[redirectActivatorId]?.name,
                abilityName: 'Вето: Перенаправлення',
                targetName: room.players[eliminatedId]?.name,
                note: `вийшов ${room.players[eliminatedId]?.name} замість ${room.players[originalId]?.name}`,
            })
            room.vetoRedirectId = null
        } else if (voters.length > 1) {
            // Треба вибір від активатора — зберігаємо дані для після вибору
            room.pendingRedirectData = { voters, activatorId: redirectActivatorId }
            room.pendingVoteBreakdown = buildVoteBreakdown(room)
            room.pendingAbilityEvents = [...room.abilityEvents]
            room.abilityEvents = []
            room.votes = {}
            room.phase = 'game'
            resetAbilityEffects(room)
            io.to(playerChannel(redirectActivatorId)).emit('REDIRECT_CHOICE', {
                voters: voters.map(id => ({ id, name: room.players[id]?.name })),
                timeoutSec: PENDING_DECISION_MS / 1000,
            })
            // Якщо активатор не обрав вчасно — обираємо випадково, щоб гра не застрягла
            setRoomTimer(room, 'redirect', PENDING_DECISION_MS, () => {
                if (rooms.get(roomCode) !== room || !room.pendingRedirectData) return
                const stillHere = room.pendingRedirectData.voters.filter(id => room.players[id])
                confirmRedirect(roomCode, room, stillHere.length ? getRandom(stillHere) : null)
            })
            return
        }
    }

    // Захист: перехоплення — якщо виключають активатора, виходить той, хто мав найменше голосів.
    // Рахуємо ВСІХ живих (і тих, за кого не голосували — у них 0), при рівності — жереб
    if (eliminatedId && room.shieldRedirectId === eliminatedId) {
        const others = Object.values(room.players).filter(p => p.alive && p.id !== eliminatedId)
        if (others.length > 0) {
            const minVotes = Math.min(...others.map(p => tally[p.id] || 0))
            const least = others.filter(p => (tally[p.id] || 0) === minVotes)
            eliminatedId = getRandom(least).id
        }
    }

    // Захоплюємо дані ДО скидання ефектів
    const voteBreakdown = buildVoteBreakdown(room)
    const abilityEvents = [...(room.abilityEvents || [])]
    room.abilityEvents = [] // очищаємо після захоплення — наступний раунд починається чистим

    room.votes = {}
    room.phase = 'game'
    resetAbilityEffects(room)
    resetRevealCounts(room)
    // Переносимо block_reveal на поточний раунд
    room.blockedRevealCurrent = room.blockedRevealNext || null
    room.blockedRevealNext = null

    if (eliminatedId) {
        if (!room.players[eliminatedId]) {
            // Гравець встиг вийти — просто фіксуємо нічию
            room.tiedCandidates = []
            io.to(roomCode).emit('ROUND_RESULT', {
                tie: true, eliminatedId: null,
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                voteBreakdown, abilityEvents,
            })
            return
        }
        // Перевіряємо veto_revote
        const elimAbility = room.abilities?.[eliminatedId]
        if (elimAbility && !elimAbility.used && elimAbility.id === 'veto_revote') {
            // Тимчасово виключаємо, але даємо шанс. Раунд НЕ збільшуємо — це зробить
            // processElimination, якщо виключення стане остаточним (інакше раунд стрибав на 2).
            // Карти гравця НЕ надсилаємо: він може повернутися в гру, а все, що прийшло
            // в браузер, видно в DevTools
            room.players[eliminatedId].alive = false
            room.pendingEliminatedId = eliminatedId
            room.pendingVoteBreakdown = voteBreakdown
            room.pendingAbilityEvents = abilityEvents
            io.to(roomCode).emit('ROUND_RESULT', {
                tie: false, eliminatedId,
                eliminatedName: room.players[eliminatedId].name,
                players: room.players,
                revealedCards: room.revealedCards,
                round: room.round,
                gameOver: false,
                survivors: [],
                revoteAvailable: true,
                voteBreakdown, abilityEvents,
            })
            io.to(playerChannel(eliminatedId)).emit('REVOTE_AVAILABLE', { timeoutSec: PENDING_DECISION_MS / 1000 })
            // Не вирішив вчасно — вважаємо, що відмовився
            setRoomTimer(room, 'revote', PENDING_DECISION_MS, () => {
                if (rooms.get(roomCode) === room) declineRevote(roomCode, room)
            })
            return
        }
        processElimination(roomCode, room, eliminatedId, { voteBreakdown, abilityEvents })
    } else {
        // Знаходимо гравців з максимальною кількістю голосів
        const tiedIds = maxVotes > 0
            ? Object.entries(tally).filter(([, c]) => c === maxVotes).map(([id]) => id)
            : []

        room.tiedCandidates = []
        if (tiedIds.length >= 2) {
            // Нічия — гравці самі вирішують, що далі
            startTieDecision(roomCode, room, tiedIds)
            io.to(roomCode).emit('ROUND_RESULT', {
                tie: true, tieDecision: true, eliminatedId: null,
                tiedNames: tiedIds.map(id => room.players[id]?.name ?? '?'),
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                voteBreakdown, abilityEvents,
            })
        } else {
            // Ні за кого не зарахувалось голосів (захист, вето) — просто голосуємо знову
            io.to(roomCode).emit('ROUND_RESULT', {
                tie: true, eliminatedId: null,
                players: room.players, revealedCards: room.revealedCards,
                round: room.round, gameOver: false, survivors: [],
                voteBreakdown, abilityEvents,
            })
        }
    }
}

// ===== РІШЕННЯ ПРО НІЧИЮ =====
// Варіанти: переголосування між кандидатами, пропуск раунду (раз за гру), жереб
const TIE_OPTIONS = ['revote', 'skip', 'lottery']

function tieOptions(room) {
    return TIE_OPTIONS.filter(o => o !== 'skip' || !room.skipUsed)
}

function startTieDecision(roomCode, room, candidates) {
    room.tieDecision = { candidates, choices: {} }
    room.readyVoters = {}
    io.to(roomCode).emit('TIE_DECISION', tieDecisionInfo(room))
}

// Що бачать гравці: кандидати, доступні варіанти, скільки за кожен (хто як обрав — таємно)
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
        myChoice: forId ? d.choices[forId] || null : undefined,
    }
}

const tieDeciders = (room) => Object.values(room.players).filter(p => p.alive && p.connected)

// Рішення ухвалено, коли варіант набрав більшість, або коли обрали всі (тоді — найпопулярніший;
// якщо порівну — ще раз голосуємо між кандидатами: нікого не виганяємо випадково)
function tryResolveTieDecision(roomCode, room) {
    const d = room.tieDecision
    if (!d) return
    const deciders = tieDeciders(room)
    const info = tieDecisionInfo(room)
    const needed = Math.floor(deciders.length / 2) + 1
    let choice = Object.keys(info.counts).find(o => info.counts[o] >= needed)
    const chosen = deciders.filter(p => d.choices[p.id]).length
    if (!choice && deciders.length > 0 && chosen < deciders.length) {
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
        // Перегосування: голосуємо лише між тими, хто ще в грі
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

// Перенаправлення: виключаємо обраного (активатором або таймером)
function confirmRedirect(roomCode, room, targetId) {
    const { activatorId } = room.pendingRedirectData
    room.pendingRedirectData = null
    clearRoomTimer(room, 'redirect')
    const voteBreakdown = room.pendingVoteBreakdown || []
    const abilityEvents = [...(room.pendingAbilityEvents || [])]
    room.pendingVoteBreakdown = null
    room.pendingAbilityEvents = null
    resetRevealCounts(room)
    room.blockedRevealCurrent = room.blockedRevealNext || null
    room.blockedRevealNext = null

    if (!targetId) {
        // Усі, хто голосував, уже вийшли — раунд без виключення
        io.to(roomCode).emit('ROUND_RESULT', {
            tie: true, eliminatedId: null,
            players: room.players, revealedCards: room.revealedCards,
            round: room.round, gameOver: false, survivors: [],
            voteBreakdown, abilityEvents,
        })
        return
    }
    // Додаємо подію redirect з фактичним результатом
    abilityEvents.push({
        activatorName: room.players[activatorId]?.name ?? '?',
        abilityName: 'Вето: Перенаправлення',
        targetName: room.players[targetId]?.name ?? '?',
    })
    processElimination(roomCode, room, targetId, { voteBreakdown, abilityEvents })
}

// Перевибори: гравець відмовився або не встиг — виключення остаточне
function declineRevote(roomCode, room) {
    const pendingId = room.pendingEliminatedId
    if (!pendingId) return
    room.pendingEliminatedId = null
    clearRoomTimer(room, 'revote')
    if (room.abilities?.[pendingId]) room.abilities[pendingId].used = true
    io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
    const voteBreakdown = room.pendingVoteBreakdown || []
    const abilityEvents = room.pendingAbilityEvents || []
    room.pendingVoteBreakdown = null
    room.pendingAbilityEvents = null
    processElimination(roomCode, room, pendingId, { voteBreakdown, abilityEvents })
}

function processElimination(roomCode, room, eliminatedId, { voteBreakdown = [], abilityEvents = [] } = {}) {
    if (!room.players[eliminatedId]) return // гравець встиг вийти до кінця голосування
    room.players[eliminatedId].alive = false
    room.tiedCandidates = [] // скидаємо після будь-якого виключення
    resetRevealCounts(room)

    // Лог раундів — номер раунду, в якому гравця виключили
    room.roundLog.push({
        round: room.round,
        eliminatedName: room.players[eliminatedId].name,
    })
    room.revealedCards[eliminatedId] = { ...room.cards[eliminatedId] }
    room.round++

    // Передача хоста
    if (room.hostId === eliminatedId) {
        const newHost = Object.values(room.players).find(p => p.alive && p.connected) || Object.values(room.players).find(p => p.alive)
        if (newHost) {
            room.players[eliminatedId].isHost = false
            newHost.isHost = true
            room.hostId = newHost.id
        }
    }

    const gameOver = isGameOver(room)
    if (gameOver) markGameEnded(room)
    else maybeRevealThreat(roomCode, room)

    io.to(roomCode).emit('ROUND_RESULT', {
        tie: false, eliminatedId,
        eliminatedName: room.players[eliminatedId].name,
        eliminatedCards: room.cards[eliminatedId],
        // Здібність вибулого відкривається разом із картами (використана чи ні)
        eliminatedAbility: room.abilities?.[eliminatedId] ? { name: room.abilities[eliminatedId].name, used: room.abilities[eliminatedId].used } : null,
        players: room.players,
        revealedCards: room.revealedCards,
        round: room.round,
        gameOver,
        survivors: gameOver ? room.finalResult.survivors : [],
        roundLog: gameOver ? room.roundLog : undefined,
        threat: gameOver ? room.finalResult.threat : undefined,
        threatVerdict: gameOver ? room.finalResult.threatVerdict : undefined,
        voteBreakdown,
        abilityEvents,
    })
    scheduleSave()
}

function isGameOver(room) {
    return Object.values(room.players).filter(p => p.alive).length <= room.targetSurvivors
}

// Кінець гри: відкриваємо всі карти й запамʼятовуємо результат (для тих, хто оновить сторінку)
function markGameEnded(room) {
    room.phase = 'ended' // після кінця гри дії гравців більше не приймаються
    room.tieDecision = null
    clearRoomTimer(room, 'revote')
    clearRoomTimer(room, 'redirect')
    room.pendingEliminatedId = null
    room.pendingRedirectData = null
    for (const pid of Object.keys(room.players)) {
        room.revealedCards[pid] = { ...room.cards[pid] }
    }
    room.finalResult = {
        survivors: Object.values(room.players).filter(p => p.alive).map(p => p.name),
        roundLog: room.roundLog,
        threat: (room.threat || getRandom(THREATS)).text,
        threatVerdict: threatVerdict(room),
        bunker: room.bunker,
    }
}

// Загроза відкривається, коли вибула половина тих, кому не судилося вижити
function maybeRevealThreat(roomCode, room) {
    if (room.threatRevealed || !room.threat) return
    const total = room.startPlayerCount || Object.keys(room.players).length
    const eliminated = Object.values(room.players).filter(p => !p.alive).length
    const toEliminate = total - room.targetSurvivors
    if (eliminated < Math.ceil(toEliminate / 2)) return
    room.threatRevealed = true
    io.to(roomCode).emit('THREAT_REVEALED', { text: room.threat.text })
}

// Хто з тих, хто вижив (і що в бункері), допоможе впоратися із загрозою
function threatVerdict(room) {
    const helps = new Set(room.threat?.helps || [])
    const matches = []
    for (const p of Object.values(room.players)) {
        if (!p.alive) continue
        for (const cat of CATEGORIES) {
            const card = room.cards[p.id]?.[cat]
            if (card && helps.has(card)) matches.push({ who: p.name, what: card })
        }
    }
    for (const r of room.bunker?.rooms || []) {
        if (helps.has(r)) matches.push({ who: 'Бункер', what: r })
    }
    const chance = matches.length >= 3 ? 'high' : matches.length > 0 ? 'medium' : 'low'
    return { matches, chance }
}

// Гравці вийшли самі і живих лишилось стільки, скільки має вижити — гра закінчена
function endGameIfTooFewAlive(roomCode, room) {
    if (room.phase !== 'game' && room.phase !== 'vote') return false
    if (!isGameOver(room)) return false
    room.votes = {}
    markGameEnded(room)
    io.to(roomCode).emit('ROUND_RESULT', {
        tie: false, eliminatedId: null,
        players: room.players,
        revealedCards: room.revealedCards,
        round: room.round,
        gameOver: true,
        survivors: room.finalResult.survivors,
        threat: room.finalResult.threat,
        threatVerdict: room.finalResult.threatVerdict,
        roundLog: room.roundLog,
        voteBreakdown: [],
        abilityEvents: [],
    })
    return true
}

io.on('connection', (socket) => {
    const me = socket.data.playerId
    socket.join(playerChannel(me))
    socket.emit('WHOAMI', { playerId: me, isVip: !!socket.data.isVip })

    // Ліміт подій: звичайна гра — кілька дій на хвилину, тож 40 за 10 секунд з головою
    let eventCount = 0
    let warned = false
    const resetCounter = setInterval(() => { eventCount = 0; warned = false }, SOCKET_EVENTS_WINDOW_MS)

    // Клієнт перевіряє, чи зʼєднання живе (після блокування екрана телефона)
    socket.on('PING', (_payload, ack) => {
        if (typeof ack === 'function') ack()
    })

    const userId = socket.data.userId
    socketsPerUser.set(userId, (socketsPerUser.get(userId) || 0) + 1)
    socket.on('disconnect', () => {
        clearInterval(resetCounter)
        const left = (socketsPerUser.get(userId) || 1) - 1
        if (left > 0) socketsPerUser.set(userId, left)
        else socketsPerUser.delete(userId)
    })

    // Обгортка: перевіряє, що payload — обʼєкт, і ловить будь-яку помилку,
    // щоб один кривий запит не зупинив весь сервер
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

    // Код кімнати генерує сервер — так коди не повторюються
    on('CREATE_ROOM', async ({ playerName }) => {
        const name = cleanName(playerName)
        if (!name) {
            socket.emit('JOIN_ERROR', { message: 'Введи імʼя' })
            return
        }
        // Не більше кількох нових кімнат на акаунт за хвилину і загальна межа на сервер
        if (!allowRoomCreation(socket.data.userId)) {
            socket.emit('JOIN_ERROR', { message: 'Забагато нових кімнат — спробуй за хвилину' })
            return
        }
        if (rooms.size >= MAX_ROOMS) {
            socket.emit('JOIN_ERROR', { message: 'Сервер переповнений — спробуй пізніше' })
            return
        }
        // Перевіряємо VIP саме зараз — преміум, куплений після підключення, теж врахується
        socket.data.isVip = await checkVipServer({ id: socket.data.userId, email: socket.data.email })
        leaveOtherRooms(socket, null) // гравець може бути лише в одній кімнаті
        const roomCode = generateRoomCode()
        const room = createRoom(roomCode, me, name, socket.data.isVip)
        socket.join(roomCode)
        socket.emit('ROOM_CREATED', { roomCode })
        socket.emit('ROOM_INFO', roomInfo(roomCode, room))
        io.to(roomCode).emit('PLAYERS_UPDATE', room.players)
    })

    on('JOIN_ROOM', ({ roomCode, playerName }) => {
        const name = cleanName(playerName)
        // Захист від перебору кодів: забагато промахів поспіль — тимчасово не пускаємо
        if (!allowJoinAttempt(userId)) {
            socket.emit('JOIN_ERROR', { message: 'Забагато спроб із неправильним кодом — спробуй за кілька хвилин' })
            return
        }
        const room = getRoom(roomCode)
        if (!room) {
            recordFailedJoin(userId)
            socket.emit('JOIN_ERROR', { message: 'Кімнату не знайдено' })
            return
        }
        if (!name && !room.players[me]) { socket.emit('JOIN_ERROR', { message: 'Введи імʼя' }); return }
        joinRoom(socket, roomCode, room, name)
    })

    on('LEAVE_ROOM', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || !room.players[me]) return
        socket.leave(roomCode)
        removePlayer(roomCode, room, me)
    })

    // Хост іде на сторінку оплати — кімната чекатиме його довше, ніж звичайне перепідключення
    on('GOING_TO_PAY', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby' || room.isVip) return
        room.payingPlayerId = me
        room.payingUntil = Date.now() + PAYMENT_GRACE_MS
    })

    // Хост купив преміум — перевіряємо і розширюємо кімнату
    on('REFRESH_VIP', async ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me || room.phase !== 'lobby' || room.isVip) return
        socket.data.isVip = await checkVipServer({ id: socket.data.userId, email: socket.data.email })
        if (!socket.data.isVip || rooms.get(roomCode) !== room || room.hostId !== me) return
        room.isVip = true
        room.payingPlayerId = null
        io.to(roomCode).emit('ROOM_INFO', roomInfo(roomCode, room))
    })

    on('START_GAME', ({ roomCode, abilitiesEnabled, adultContent }) => {
        const room = getRoom(roomCode)
        if (!room || room.hostId !== me) return
        if (room.phase !== 'lobby') return
        if (Object.keys(room.players).length < MIN_PLAYERS) {
            socket.emit('ACTION_ERROR', { message: `Потрібно мінімум ${MIN_PLAYERS} гравці` })
            return
        }

        // Режим 18+ — вибір хоста, за замовчуванням вимкнений
        room.adultContent = adultContent === true
        // Нічию вирішують самі гравці; пропустити раунд можна лише раз за гру
        room.tieDecision = null
        room.skipUsed = false

        // Генеруємо картки без дублікатів
        const usedPerCategory = {}
        for (const playerId of Object.keys(room.players)) {
            const cards = {}
            for (const cat of CATEGORIES) {
                if (!usedPerCategory[cat]) usedPerCategory[cat] = new Set()
                const deck = cardPool(room, cat)
                const available = deck.filter(v => !usedPerCategory[cat].has(v))
                const pool = available.length > 0 ? available : deck
                const value = getRandom(pool)
                cards[cat] = value
                usedPerCategory[cat].add(value)
            }
            // Гарантуємо хоч один плюс: якщо і Здоровʼя, і Факт погані — міняємо Факт на корисний
            if (!GOOD_HEALTH.has(cards['Здоровя']) && !GOOD_FACTS.has(cards['Факт'])) {
                const goodFacts = cardPool(room, 'Факт').filter(f => GOOD_FACTS.has(f) && !usedPerCategory['Факт'].has(f))
                if (goodFacts.length > 0) {
                    usedPerCategory['Факт'].delete(cards['Факт'])
                    cards['Факт'] = getRandom(goodFacts)
                    usedPerCategory['Факт'].add(cards['Факт'])
                }
            }
            room.cards[playerId] = cards
            room.revealedCards[playerId] = { 'Професія': cards['Професія'] }
        }

        // Роздаємо здібності — режим здібностей тільки в преміум-кімнаті
        room.abilitiesEnabled = room.isVip && abilitiesEnabled === true
        room.abilities = room.abilitiesEnabled
            ? distributeAbilities(Object.keys(room.players))
            : {}

        const playerCount = Object.keys(room.players).length
        room.targetSurvivors = Math.ceil(playerCount / 3)
        room.phase = 'game'
        room.round = 1
        room.blockedRevealNext = null
        room.blockedRevealCurrent = null
        room.disaster = getRandom(DISASTERS)
        // Загроза таємна до середини гри — клієнтам її не шлемо, щоб не підглянули в DevTools
        room.threat = getRandom(THREATS)
        room.threatRevealed = false
        room.startPlayerCount = playerCount
        room.bunker = generateBunker()
        room.votes = {}
        room.tiedCandidates = []
        room.abilityEvents = []
        room.pendingEliminatedId = null
        room.pendingRedirectData = null
        room.readyVoters = {}
        room.finalResult = null
        resetAbilityEffects(room)
        resetRevealCounts(room)

        io.to(roomCode).emit('START_GAME', { disaster: room.disaster, bunker: room.bunker })
    })

    // Повний стан гри — і для першого входу на /game, і для повернення після оновлення сторінки
    on('GET_GAME_STATE', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room) { socket.emit('ROOM_CLOSED'); return }
        if (!room.players[me]) { socket.emit('ROOM_CLOSED'); return } // стан гри — тільки учасникам
        markConnected(socket, roomCode, room, me)
        if (room.phase === 'lobby') { socket.emit('GAME_RESTARTED'); return }

        const eligible = getEligibleVoters(room)
        socket.emit('GAME_STARTED', {
            myCards: room.cards[me] || {},
            myAbility: room.abilities?.[me] || null,
            abilityStats: abilityStats(room),
            players: room.players,
            revealedCards: room.revealedCards,
            targetSurvivors: room.targetSurvivors,
            round: room.round,
            abilitiesEnabled: room.abilitiesEnabled,
            blockedReveal: room.blockedRevealCurrent === me,
            disaster: room.disaster,
            disasterDesc: DISASTER_DESCRIPTIONS[room.disaster] || '',
            // Лише назва: що допоможе — гравці вирішують самі, а гра покаже в кінці
            threat: room.threatRevealed ? { text: room.threat.text } : null,
            bunker: room.bunker,
            phase: room.phase,
            tiedCandidates: room.tiedCandidates,
            tieDecision: tieDecisionInfo(room, me),
            myVote: room.votes[me] || '',
            voteBlocked: room.blockedVoters.has(me),
            voteCount: room.phase === 'vote'
                ? { voted: eligible.filter(p => room.votes[p.id]).length, total: eligible.length }
                : null,
            myRevealedThisRound: room.revealsThisRound[me] || [],
            ready: getReadyStatus(room),
            redirectChoices: room.pendingRedirectData?.activatorId === me
                ? room.pendingRedirectData.voters.map(id => ({ id, name: room.players[id]?.name }))
                : [],
            revoteAvailable: room.pendingEliminatedId === me,
            // Гра вже закінчилась — клієнт одразу покаже фінальний екран
            finalResult: room.phase === 'ended' ? room.finalResult : null,
        })
    })

    on('REVEAL_CARD', ({ roomCode, category }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return
        if (!isCategory(category)) return

        // Перевірка блокування розкриття
        if (room.blockedRevealCurrent === me) {
            socket.emit('REVEAL_BLOCKED')
            return
        }

        if (room.revealedCards[me]?.[category]) return // вже відкрита
        const revealedNow = room.revealsThisRound[me] || []
        if (revealedNow.length >= maxRevealsPerRound(room, me)) {
            socket.emit('ACTION_ERROR', { message: 'У цьому раунді ти вже відкрив карту' })
            return
        }

        const value = room.cards[me]?.[category]
        if (!value) return
        if (!room.revealedCards[me]) room.revealedCards[me] = {}
        room.revealedCards[me][category] = value
        room.revealsThisRound[me] = [...revealedNow, category]

        io.to(roomCode).emit('CARD_REVEALED', { playerId: me, category, value })
    })

    // ===== ЗДІБНОСТІ =====
    on('USE_ABILITY', ({ roomCode, targetId, target2Id, category }) => {
        const room = getRoom(roomCode)
        if (!room || room.phase !== 'game') return
        if (!isAlivePlayer(room, me)) return

        const ability = room.abilities?.[me]
        if (!ability || ability.used) return

        // Перевіряємо все ДО того, як здібність згорить
        const error = validateAbility(room, me, ability, { targetId, target2Id, category })
        if (error) {
            socket.emit('ACTION_ERROR', { message: error })
            // Клієнт уже позначив здібність використаною — повертаємо справжній стан
            socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
            return
        }

        ability.used = true
        socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
        io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
        const activatorName = room.players[me]?.name ?? ''
        const targetName = targetId ? room.players[targetId]?.name ?? '' : ''

        // Таємні здібності — не оголошуємо live, але трекаємо для post-round reveal
        const isSilent = [
            'spy_health', 'spy_age', 'spy_all',
            'shield_votes', 'shield_double', 'shield_redirect',
            'veto_redirect', // veto_cancel — публічна: усі бачать, що вето застосовано
            'block_vote', 'block_reveal',
            'reassign_health', 'reassign_baggage', 'reassign_fact', 'reassign_hobby',
        ].includes(ability.id)

        // Трекаємо всі здібності для відображення після раунду
        // Здібності без цілі (shield, veto_cancel, reassign) — targetName null
        // Здібності з ціллю (spy, block_vote, block_reveal тощо) — показуємо після раунду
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

        switch (ability.id) {

            // ── ПІДГЛЯДАННЯ ──
            case 'spy_health':
            case 'spy_age': {
                const cat = ability.peekCat
                const val = room.cards[targetId]?.[cat]
                socket.emit('PEEK_RESULT', {
                    targetName,
                    values: val ? { [cat]: val } : {}
                })
                break
            }
            case 'spy_all': {
                // Дві випадкові закриті карти (усі одразу — надто сильно)
                const closedCats = shuffle(CATEGORIES.filter(cat => !room.revealedCards[targetId]?.[cat])).slice(0, 2)
                const closed = {}
                for (const cat of closedCats) closed[cat] = room.cards[targetId]?.[cat]
                socket.emit('PEEK_RESULT', { targetName, values: closed })
                break
            }

            // ── РОЗКРИТТЯ ──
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

            // ── ЗАХИСТ ──
            case 'shield_votes':
                room.shieldedPlayer = me
                break
            case 'shield_double':
                room.doubleVoter = me
                break
            case 'shield_redirect':
                room.shieldRedirectId = me
                break

            // ── ВЕТО ──
            case 'veto_cancel':
                room.vetoCancelId = me
                break
            case 'veto_redirect':
                room.vetoRedirectId = me
                break
            // veto_revote обробляється окремо в USE_VETO_REVOTE

            // ── ОБМІН ──
            case 'swap_one': {
                // category = яку категорію міняємо (обидві карти закриті — перевірено у validateAbility)
                const myVal = room.cards[me][category]
                room.cards[me][category] = room.cards[targetId][category]
                room.cards[targetId][category] = myVal
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                break
            }
            case 'swap_all': {
                // Міняємо лише те, що закрите в обох: відкрите вже всі бачили — воно лишається правдою
                for (const cat of CATEGORIES) {
                    if (room.revealedCards[me]?.[cat] || room.revealedCards[targetId]?.[cat]) continue
                    const mine = room.cards[me][cat]
                    room.cards[me][cat] = room.cards[targetId][cat]
                    room.cards[targetId][cat] = mine
                }
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                break
            }
            case 'swap_health_two':
            case 'swap_baggage_two':
            case 'swap_hobby_two': {
                // target2Id — другий гравець (targetId — перший); обидві карти закриті — перевірено
                const cat = ability.swapCat
                const val1 = room.cards[targetId][cat]
                room.cards[targetId][cat] = room.cards[target2Id][cat]
                room.cards[target2Id][cat] = val1
                io.to(playerChannel(targetId)).emit('MY_CARDS_UPDATE', { myCards: room.cards[targetId] })
                io.to(playerChannel(target2Id)).emit('MY_CARDS_UPDATE', { myCards: room.cards[target2Id] })
                break
            }

            // ── БЛОКУВАННЯ ──
            case 'block_vote':
                room.blockedVoters.add(targetId)
                break
            case 'block_reveal':
                room.blockedRevealNext = targetId
                break

            // ── ПЕРЕПРИЗНАЧЕННЯ ──
            case 'reassign_health':
            case 'reassign_baggage':
            case 'reassign_fact':
            case 'reassign_hobby': {
                const cat = ability.reassignCat
                const deck = cardPool(room, cat)
                const available = deck.filter(v => v !== room.cards[me][cat])
                room.cards[me][cat] = getRandom(available.length > 0 ? available : deck)
                io.to(playerChannel(me)).emit('MY_CARDS_UPDATE', { myCards: room.cards[me] })
                break
            }

            // ── ЛАНЦЮГ ──
            case 'chain_reveal': {
                const val = room.cards[targetId][category]
                if (!room.revealedCards[targetId]) room.revealedCards[targetId] = {}
                room.revealedCards[targetId][category] = val
                io.to(roomCode).emit('CARD_REVEALED', { playerId: targetId, category, value: val })
                break
            }
        }
    })

    // Veto Revote — окремий ивент бо post_elimination
    on('USE_VETO_REVOTE', ({ roomCode, openCategory }) => {
        const room = getRoom(roomCode)
        if (!room) return
        // Тільки той, кого щойно виключили, і тільки поки рішення очікується
        if (room.pendingEliminatedId !== me || !room.players[me]) return
        const ability = room.abilities?.[me]
        if (!ability || ability.id !== 'veto_revote' || ability.used) return
        if (!isCategory(openCategory) || room.revealedCards[me]?.[openCategory]) {
            socket.emit('ACTION_ERROR', { message: 'Обери закриту карту' })
            return
        }

        ability.used = true
        socket.emit('MY_ABILITY_UPDATE', { myAbility: ability })
        io.to(roomCode).emit('ABILITY_STATS', abilityStats(room))
        room.pendingEliminatedId = null
        room.pendingVoteBreakdown = null
        room.pendingAbilityEvents = null
        clearRoomTimer(room, 'revote')

        // Відкриваємо обрану категорію
        const val = room.cards[me]?.[openCategory]
        if (val) {
            if (!room.revealedCards[me]) room.revealedCards[me] = {}
            room.revealedCards[me][openCategory] = val
            io.to(roomCode).emit('CARD_REVEALED', { playerId: me, category: openCategory, value: val })
        }

        // Повертаємо гравця до живих
        room.players[me].alive = true

        // Повідомляємо всіх — повторне голосування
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

    // Redirect Confirm — активатор вибирає кого виключити
    on('REDIRECT_CONFIRM', ({ roomCode, targetId }) => {
        const room = getRoom(roomCode)
        if (!room || !room.pendingRedirectData) return
        const { activatorId, voters } = room.pendingRedirectData
        // Обирати може тільки активатор і тільки серед тих, хто голосував проти нього
        if (me !== activatorId) return
        if (typeof targetId !== 'string' || !voters.includes(targetId)) return
        confirmRedirect(roomCode, room, targetId)
    })

    on('DECLINE_REVOTE', ({ roomCode }) => {
        const room = getRoom(roomCode)
        if (!room || room.pendingEliminatedId !== me) return // відмовитись може тільки сам гравець
        declineRevote(roomCode, room)
    })

    // Голосування стартує, коли більшість живих гравців натиснула "Готовий" —
    // один гравець більше не може зірвати обговорення
    // Голос за те, що робити з нічиєю (можна передумати, поки рішення не ухвалене)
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
        // Поки чекаємо рішення про перевибори / перенаправлення — нове голосування не почати
        if (room.pendingEliminatedId || room.pendingRedirectData || room.tieDecision) return
        if (room.readyVoters[me]) {
            delete room.readyVoters[me]
        } else {
            // Правило гри: кожен раунд кожен щось про себе розкриває
            if (mustRevealBeforeReady(room, me)) {
                socket.emit('ACTION_ERROR', { message: 'Спочатку відкрий картку цього раунду' })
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
        // Голос — тільки за іншого живого гравця
        if (targetId === me || !isAlivePlayer(room, targetId)) return
        // Якщо голосування звужене — приймаємо лише голоси за кандидатів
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
        // Таймери перепідключення залишаємо, решту (перевибори, перенаправлення) скидаємо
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
        room.phase = 'lobby'
        room.round = 1
        room.blockedRevealNext = null
        room.blockedRevealCurrent = null
        room.abilityEvents = []
        room.pendingVoteBreakdown = null
        room.pendingAbilityEvents = null
        // Інакше DECLINE_REVOTE / REDIRECT_CONFIRM зі старої партії спрацюють у новій
        room.pendingEliminatedId = null
        room.pendingRedirectData = null
        room.tiedCandidates = []
        room.tieDecision = null
        room.roundLog = []
        room.finalResult = null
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
        // Поки чекаємо рішення про перевибори / перенаправлення, інакше за раунд вибуде двоє
        if (room.pendingEliminatedId || room.pendingRedirectData || room.tieDecision) {
            socket.emit('ACTION_ERROR', { message: 'Зачекай, поки завершиться поточне рішення' })
            return
        }
        processElimination(roomCode, room, me)
    })

    socket.on('disconnect', () => {
        try {
            // Та сама вкладка ще підключена іншим сокетом — гравець не зник
            if (io.sockets.adapter.rooms.get(playerChannel(me))?.size) return
            for (const [roomCode, room] of [...rooms]) {
                if (room.players[me]) markDisconnected(roomCode, room, me)
            }
        } catch (err) {
            console.error('Error in disconnect:', err)
        }
    })
})

// Зберігаємо стан перед зупинкою (Ctrl+C, рестарт на хостингу)
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        saveRoomsNow()
        process.exit(0)
    })
}

// Непередбачена помилка поза обробниками подій: зберігаємо кімнати й виходимо.
// Хостинг (Render, Railway…) сам перезапустить сервер, а гравці повернуться у свої ігри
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

// Для автотестів: доступ до стану кімнат (у грі не використовується)
module.exports = { rooms, server, io }
