# Як викласти БУНКЕР в інтернет

Гра складається з двох частин:
- **сервер** (`server/`) — Node.js + Socket.io, має працювати постійно;
- **клієнт** (`bunker-game/`) — статичний сайт (React + Vite), збирається у папку `dist`.

Нижче — безкоштовний старт: сервер на **Render**, клієнт на **Cloudflare Pages** (або Netlify). Спершу залий проєкт на GitHub — обидва сервіси беруть код звідти.

## 1. Сервер на Render

1. render.com → **New → Web Service** → обери репозиторій.
2. Налаштування:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. **Environment** — ті самі змінні, що в `server/.env` (шаблон: `server/.env.example`), плюс:
   - `TRUST_PROXY=1` — Render стоїть за проксі, без цього всі гравці «мають одну IP-адресу» і впираються в ліміти;
   - `FRONTEND_URL` і `ALLOWED_ORIGINS` — адреса клієнта з кроку 2 (наприклад `https://bunker.pages.dev`).
4. Після деплою відкрий `https://<твій-сервер>.onrender.com/health` — має бути `{"ok":true,...}`.

⚠ На безкоштовному тарифі Render:
- сервер «засинає» без гравців — перше підключення після паузи займає ~30 с;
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
4. Файл `public/_redirects` уже є — завдяки йому працюють прямі посилання на сторінки (`/join/КОД`, `/reset-password`).

## 3. Підключити адреси в Supabase й оплату

- **Supabase → Authentication → URL Configuration:**
  - Site URL — адреса клієнта;
  - Redirect URLs — додай `https://<клієнт>/reset-password`.
- **Оплата через Plata by mono** (основна): у змінних сервера заповни `MONO_TOKEN`, `MONO_PRICE_UAH` і `PUBLIC_SERVER_URL` — адресу сервера з кроку 1. Адресу для повідомлень про оплату (`/api/mono-webhook`) сервер передає monobank сам — у кабінеті нічого вписувати не треба. Перевір покупку тестовим токеном, потім заміни на бойовий.
- **Stripe** (лише якщо не mono) → Developers → Webhooks: endpoint `https://<сервер>/api/webhook`, події `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`. Секрет `whsec_…` встав у змінні сервера як `STRIPE_WEBHOOK_SECRET`.

## 4. Перевірка після запуску

- `/health` сервера відповідає `ok: true`;
- вхід, створення кімнати, гра з телефона й компʼютера;
- посилання-запрошення відкриває кімнату.
