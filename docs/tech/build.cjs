// Збирає технічний опис гри в PDF: node docs/tech/build.cjs (текст — content.cjs, схеми — schemes.cjs, скріни — shots.cjs)
const { spawn, execFileSync } = require('child_process')
const fs = require('fs'), os = require('os'), path = require('path')
const { sections, N } = require('./content.cjs')
const OUT = path.join(__dirname, 'BUNKER-yak-vlashtovana-hra.pdf')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const wait = (ms) => new Promise(r => setTimeout(r, ms))

const css = `
@page { size: A4; margin: 15mm 16mm 17mm }
* { box-sizing: border-box }
body { font: 10.4pt/1.46 'Segoe UI', Arial, sans-serif; color: #1b1b1b; margin: 0 }
h1 { font-size: 27pt; margin: 5mm 0 2mm; line-height: 1.15 }
h2 { font-size: 17pt; margin: 0 0 3mm; padding-bottom: 1.5mm; border-bottom: 2px solid #c8a84b; line-height: 1.2; break-after: avoid }
h3 { font-size: 11.6pt; margin: 3.4mm 0 1.2mm; color: #6b5212; break-after: avoid }
p { margin: 0 0 2.2mm; orphans: 3; widows: 3 }
ul, ol { margin: 0 0 2.4mm; padding-left: 5.5mm }
li { margin-bottom: .8mm; break-inside: avoid }
/* Розділ стає під попереднім, якщо вміщується цілим, інакше починає нову сторінку */
section { break-inside: avoid; margin-top: 11mm }
#s1 { break-before: page; margin-top: 0 }
section.tight { font-size: 9.7pt; line-height: 1.39 }
section.tight h3 { margin: 2.2mm 0 .8mm }
section.tight p, section.tight ul, section.tight ol { margin-bottom: 1.6mm }
section.tight li { margin-bottom: .4mm }
section.tight td, section.tight th { padding: .6mm 2mm }
section.tight table { font-size: 9.2pt }
td:first-child code { white-space: nowrap }
code { font: 9pt Consolas, monospace; background: #f4f0e2; padding: 0 1mm; border-radius: 2px; overflow-wrap: anywhere }
pre { font: 8.8pt/1.42 Consolas, monospace; background: #f7f5ee; border-left: 3px solid #c8a84b; padding: 2mm 3mm; margin: 1mm 0 2.6mm; white-space: pre-wrap; break-inside: avoid }
table { width: 100%; border-collapse: collapse; margin: 1.2mm 0 3mm; font-size: 9.5pt; line-height: 1.38 }
th { text-align: left; background: #f1e9cd; font-weight: 600 }
th, td { border: 1px solid #d8d0b8; padding: 1.1mm 2mm; vertical-align: top }
tr { break-inside: avoid }
table.keys td:first-child { width: 34% }
section.tight table.fine, table.fine { font-size: 8.5pt; line-height: 1.3 }
section.tight table.fine td { padding: .4mm 1.6mm }
table.fine td:first-child { width: 31% }
table.center td, table.center th { text-align: center }
table.center td:first-child, table.center th:first-child { text-align: left }
.side { display: flex; gap: 6mm; align-items: flex-start }
.shots { flex: 0 0 53mm; display: flex; flex-direction: column; gap: 3mm }
.text { flex: 1; min-width: 0 }
.text > h3:first-child { margin-top: 0 }
figure { margin: 0; break-inside: avoid }
.crop { position: relative; overflow: hidden; border-radius: 2.5mm; border: 1px solid #999; background: #0a0a0a }
.crop img { position: absolute; left: 0; width: 100% }
figcaption { font-size: 8.6pt; color: #555; margin-top: 1mm; text-align: center; line-height: 1.3 }
.row { display: flex; gap: 6mm; justify-content: center; margin-bottom: 3mm }
.row figure { flex: 0 0 52mm }
.scheme { display: block; width: 100%; margin: 2mm 0 3mm; font-family: 'Segoe UI', Arial, sans-serif; break-inside: avoid }
.files { font-size: 9pt; color: #555; border-top: 1px solid #ddd; padding-top: 1.6mm; margin-top: 3mm }
.small { font-size: 9.2pt; color: #555 }
.lead { font-size: 12pt; color: #444; margin-bottom: 6mm }
.logo { width: 76mm; background: #0d0d0d; padding: 6mm 8mm; border-radius: 3mm; display: block }
.toc { list-style: none; padding: 0; margin: 0 }
.toc li { margin: 0; font-size: 9.8pt; line-height: 1.35 }
.toc a { display: flex; gap: 2mm; color: inherit; text-decoration: none; padding: .55mm 0; border-bottom: 1px dotted #ccc }
.toc .n { width: 7mm; color: #8a6d1c; font-weight: 600 }
.toc .t { flex: 1 }
`
const logo = fs.readFileSync(path.join(__dirname, '../../bunker-game/public/logo-uk.svg')).toString('base64')
const html = (pages = []) => `<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>БУНКЕР: як влаштована гра</title><style>${css}</style></head><body>
<img class="logo" alt="БУНКЕР" src="data:image/svg+xml;base64,${logo}">
<h1>Як влаштована гра</h1>
<p class="lead">Як працює гра від реєстрації або входу гостем до фіналу: правила, кожна кнопка, роздача карток, зберігання даних. Без коду, зі схемами, скрінами й назвами файлів, де що шукати. Скріни гри зроблено під час однієї тестової партії на 6 гравців.</p>
<h3>Зміст</h3>
<ul class="toc">${sections.map(([t], i) => `<li><a href="#s${i + 1}"><span class="n">${i + 1}</span><span class="t">${t}</span><span>${pages[i] ?? '00'}</span></a></li>`).join('')}</ul>
${sections.map(([t, body, cls = ''], i) => `<section id="s${i + 1}" class="${cls}"><h2>${i + 1}. ${t}</h2>${body}</section>`).join('\n')}</body></html>`

async function print(content) {
    const file = path.join(os.tmpdir(), 'bunker-doc.html')
    fs.writeFileSync(file, content)
    const proc = spawn(CHROME, ['--headless', '--disable-gpu', '--remote-debugging-port=9335', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-'))}`, 'about:blank'], { stdio: 'ignore' })
    const exited = new Promise(r => proc.on('exit', r))
    let target
    for (let i = 0; i < 50 && !target; i++) { await wait(200); target = await fetch('http://127.0.0.1:9335/json').then(r => r.json()).then(l => l.find(p => p.type === 'page')).catch(() => null) }
    const ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise(r => { ws.onopen = r })
    let id = 0
    const pending = new Map()
    ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m.result); pending.delete(m.id) }
    const cmd = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    await cmd('Page.navigate', { url: 'file:///' + file.replace(/\\/g, '/') })
    await wait(2500)
    const { data } = await cmd('Page.printToPDF', {
        preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, generateTaggedPDF: true, generateDocumentOutline: true,
        headerTemplate: '<span></span>',
        footerTemplate: '<div style="width:100%;font:8px Segoe UI,Arial;color:#777;padding:0 16mm;display:flex;justify-content:space-between"><span>БУНКЕР: як влаштована гра</span><span class="pageNumber"></span></div>',
    })
    fs.writeFileSync(OUT, Buffer.from(data, 'base64'))
    ws.close()
    proc.kill()
    await exited
}

(async () => {
    await print(html())
    // Сторінки розділів шукаємо в готовому PDF і збираємо вдруге — вже з номерами у змісті
    const text = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', OUT, '-']).toString('utf8').split('\f')
    const pages = sections.map(([t], i) => text.findIndex((p, n) => n > 0 && p.includes(`${i + 1}. ${t}`)) + 1)
    if (pages.some(p => !p)) throw new Error('не знайдено сторінку розділу: ' + pages)
    await print(html(pages))
    console.log('Готово:', OUT, '| сторінок:', text.length - 1, '|', pages.join(' '), '|', JSON.stringify(N))
})().catch(err => { console.error(err); process.exit(1) })
