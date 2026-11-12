# Як викласти БУНКЕР в інтернет

Гра складається з двох частин:
- **сервер** (`server/`) — Node.js + Socket.io, має працювати постійно;
- **клієнт** (`bunker-game/`) — статичний сайт (React + Vite), збирається у папку `dist`.

Нижче — безкоштовний старт: сервер на **Render**, клієнт на **Cloudflare Pages** (або Netlify). Спершу залий проєкт на GitHub — обидва сервіси беруть код звідти.

## 0. Перед стартом
- **Supabase не на паузі.** Безкоштовний проєкт засинає після ~7 днів без запитів: supabase.com/dashboard → проєкт → **Restore project**. Коли в гру грають, він не засинає.
- Репозиторій на GitHub може бути публічним: `.env` і `.env.local` у git не потрапляють. Ключі вписуєш лише в налаштуваннях Render і Cloudflare.

## 1. Сервер на Render

1. render.com → **New → Web Service** → обери репозиторій.
2. Налаштування:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. **Environment** — ті самі змінні, що в `server/.env` (шаблон: `server/.env.example`), плюс:
   - `TRUST_PROXY=1` — Render стоїть за проксі, без цього всі гравці «мають одну IP-адресу» і впираються в ліміти;
   - `FRONTEND_URL` і `ALLOWED_ORIGINS` — адреса клієнта з кроку 2 (наприклад `https://bunker.pages.dev`);
   - `TELEGRAM_BOT_TOKEN` і `TELEGRAM_ADMIN_CHAT_ID` — бот підтримки (див. `server/.env.example`). Бот працює всередині сервера, окремо його запускати не треба;
   - `NODE_ENV=production`.
4. Після деплою відкрий `https://<твій-сервер>.onrender.com/health` — має бути `{"ok":true,...}`.

⚠ На безкоштовному тарифі Render:
- сервер «засинає» через 15 хв без запитів — перше підключення після паузи займає ~30–60 с, і **Telegram-бот теж мовчить, поки сервер спить**. Безкоштовне рішення: uptimerobot.com → новий монітор HTTP на `https://<сервер>/health` кожні 5 хв — сервер не засинатиме (безкоштовних годин Render вистачає на один сервер цілий місяць);
- файлова система стирається при кожному деплої, тож `server/data/rooms.json` (збережені ігри) губиться. Щоб ігри переживали деплой — підключи платний **Disk** і вкажи `ROOMS_FILE=/шлях/на/диску/rooms.json`.

## 2. Клієнт на Cloudflare Pages

1. dash.cloudflare.com → **Workers & Pages → Create → Pages** → обери репозиторій.
2. Налаштування:
   - **Root directory:** `bunker-game`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. **Environment variables** (як у `bunker-game/.env.example`):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_URL` — адреса сервера з кроку 1 (`https://<твій-сервер>.onrender.com`)
   - `VITE_SELLER_NAME`, `VITE_SELLER_TAX_ID`, `VITE_SELLER_EMAIL`, `VITE_SELLER_CITY` — дані продавця для оферти й «Контактів» (`/legal/contacts`). Без них банк, найімовірніше, не схвалить еквайринг
4. Файл `public/_redirects` уже є — завдяки йому працюють прямі посилання на сторінки (`/join/КОД`, `/reset-password`).

## 3. Підключити адреси в Supabase й оплату

- **Supabase → Authentication → URL Configuration:**
  - Site URL — адреса клієнта;
  - Redirect URLs — додай `https://<клієнт>/reset-password`.
- **Оплата через Plata by mono** (основна): у змінних сервера заповни `MONO_TOKEN`, `MONO_PRICE_UAH` і `PUBLIC_SERVER_URL` — адресу сервера з кроку 1. Адресу для повідомлень про оплату (`/api/mono-webhook`) сервер передає monobank сам — у кабінеті нічого вписувати не треба. Перевір покупку тестовим токеном, потім заміни на бойовий.
- **Stripe** (лише якщо не mono) → Developers → Webhooks: endpoint `https://<сервер>/api/webhook`, події `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`. Секрет `whsec_…` встав у змінні сервера як `STRIPE_WEBHOOK_SECRET`.

## 4. Банк (еквайринг mono)
- У заявці на «Оплати на сайті» вкажи адресу клієнта. Банк дивиться: опис і ціну преміуму (головна), **оферту, повернення, конфіденційність і контакти** — вони внизу кожної сторінки (`/legal/offer`, `/legal/refund`, `/legal/privacy`, `/legal/contacts`).
- Тексти документів — шаблон (`bunker-game/src/legal/documents.ts`). Бажано, щоб їх один раз переглянув юрист.

## 5. Перевірка після запуску

- `/health` сервера відповідає `ok: true`;
- вхід, створення кімнати, гра з телефона й компʼютера;
- посилання-запрошення відкриває кімнату;
- перемикач UA / EN, англійська кімната в лобі;
- бот відповідає на `/start`, звернення доходить до тебе;
- тестова покупка преміуму (тестовий токен mono) вмикає преміум.
