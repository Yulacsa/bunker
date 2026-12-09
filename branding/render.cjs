// PNG і JPG з SVG через встановлений Chrome. Спершу: node branding/build.cjs
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os')
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const F = path.join(__dirname, 'final'), PUB = path.join(__dirname, '..', 'bunker-game', 'public')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-'))
function render(src, out, w, h) {
  const html = path.join(tmp, 'p.html')
  const body = `<style>*{margin:0}svg{display:block;width:${w}px;height:${h}px}</style>` + fs.readFileSync(path.join(F, src), 'utf8')
  fs.writeFileSync(html, `<!doctype html><meta charset="utf-8">${body}`)
  // Вікно не менше 600: Chrome не робить вужчих, тож малі розміри — через масштаб
  const k = Math.max(1, Math.ceil(600 / w))
  if (k > 1) fs.writeFileSync(html, `<!doctype html><meta charset="utf-8">${body.replace(`${w}px`, `${w * k}px`).replace(`${h}px`, `${h * k}px`)}`)
  execFileSync(CHROME, ['--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--force-device-scale-factor=${1 / k}`, `--user-data-dir=${tmp}/u`, `--window-size=${w * k},${h * k}`, `--screenshot=${out}`, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore' })
}
render('bunker-icon.svg', path.join(F, 'bunker-icon-1024.png'), 1024, 1024)
render('icon-round.svg', path.join(F, 'telegram-avatar.png'), 1024, 1024)
render('icon-round.svg', path.join(PUB, 'icon-maskable-512.png'), 512, 512)
render('bunker-icon.svg', path.join(PUB, 'icon-512.png'), 512, 512)
render('bunker-icon.svg', path.join(PUB, 'icon-192.png'), 192, 192)
render('bunker-icon.svg', path.join(PUB, 'apple-touch-icon.png'), 180, 180)
render('og.svg', path.join(PUB, 'og.png'), 1200, 630)
for (const lang of ['uk', 'en']) {
  const [, , w, h] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(fs.readFileSync(path.join(F, `bunker-logo-${lang}.svg`), 'utf8')).slice(1).map(Number)
  render(`bunker-logo-${lang}.svg`, path.join(F, `bunker-logo-${lang}.png`), w * 3, h * 3)
}
