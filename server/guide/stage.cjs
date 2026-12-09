// Сцена для скрінів: збирає сайт, запускає окремий сервер гри (порт 3101, база підроблена) і Chrome.
// Робочий сервер на 3001 і справжній Supabase не зачіпає. Використовують make-shots.cjs і docs/tech/shots.cjs
const { spawn, execSync } = require('child_process')
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http')
process.env.ALLOWED_ORIGINS = 'http://localhost:5199'
const { startServer, stopServer, connect, wait } = require('../test/helpers')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const SITE = 'http://localhost:5199'
const DIST = path.join(os.tmpdir(), 'bunker-stage-dist')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' }

async function startStage() {
    execSync(`npx vite build --outDir "${DIST}" --emptyOutDir`, {
        cwd: path.join(__dirname, '../../bunker-game'), stdio: 'ignore',
        env: { ...process.env, VITE_API_URL: 'http://localhost:3101', VITE_SUPABASE_URL: 'https://stub.supabase.co', VITE_SUPABASE_ANON_KEY: 'stub' },
    })
    const site = http.createServer((req, res) => {
        let file = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
        if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' })
        fs.createReadStream(file).pipe(res)
    }).listen(5199)
    const { url, rooms, io } = await startServer({ port: 3101, roomsFile: path.join(os.tmpdir(), `stage-rooms-${process.pid}.json`) })

    const proc = spawn(CHROME, ['--headless', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9334', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'stage-'))}`, 'about:blank'], { stdio: 'ignore' })
    let target
    for (let i = 0; i < 50 && !target; i++) { await wait(200); target = await fetch('http://127.0.0.1:9334/json').then(r => r.json()).then(l => l.find(p => p.type === 'page')).catch(() => null) }
    const ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise(r => { ws.onopen = r })
    let id = 0
    const pending = new Map()
    ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id) }
    const cmd = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    await cmd('Page.enable')
    await cmd('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 2, mobile: true })
    const run = async (expression) => {
        const { result } = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description + '\n' + expression)
        return result.result.value
    }
    const q = (s) => `document.querySelector(${JSON.stringify(s)})`
    const capture = async (file) => {
        const { result } = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 88 })
        fs.writeFileSync(file, Buffer.from(result.data, 'base64'))
    }
    const until = async (expr) => {
        for (let i = 0; i < 60; i++) { if (await run(`!!(${expr})`)) return; await wait(150) }
        await capture(path.join(os.tmpdir(), 'stage-error.jpg'))
        throw new Error('не дочекались: ' + expr)
    }
    const click = async (expr) => { await until(expr); await run(`(${expr}).click()`); await wait(400) }
    const type = async (expr, text) => { await until(expr); await run(`(${expr}).focus()`); await cmd('Input.insertText', { text }); await wait(150) }
    const open = async (p) => { await cmd('Page.navigate', { url: SITE + p }); await wait(600) }
    // Вхід в акаунт без справжнього Supabase: сесію кладемо в браузер, токен t700 знає підроблена база
    const signIn = async (email = 'player@example.com') => {
        const session = { access_token: 't700', refresh_token: 'r', token_type: 'bearer', expires_in: 360000, expires_at: Math.floor(Date.now() / 1000) + 360000, user: { id: 'p700', email, aud: 'authenticated' } }
        await run(`localStorage.setItem('sb-stub-auth-token', ${JSON.stringify(JSON.stringify(session))})`)
    }
    // Ціна в підробленій оплаті вигадана — на скрінах її не показуємо
    const hidePrice = () => run(`document.querySelectorAll('button').forEach(b => { if (b.textContent.startsWith('★')) b.textContent = b.textContent.replace(/ (за|for) .*$/, '') })`)
    const close = async () => { ws.close(); proc.kill(); site.close(); await stopServer(io) }
    return { url, rooms, cmd, run, q, until, click, type, open, capture, signIn, hidePrice, close, connect, wait }
}

module.exports = { startStage }
