/**
 * Makes the whole website in economy-app/site: the start page, where a subject is chosen, and one folder for each app.
 *   in economy-app:  npm run site
 *
 * It lies in economy-app because the website is built from that folder (economy-app/vercel.json).
 * Both apps are built as usual first; the only difference is one line in their index.html that tells them where the start
 * page is, so that they show the way back to it.
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const site = path.join(root, 'economy-app/site')
const apps = { economy: path.join(root, 'economy-app'), polity: path.join(root, 'polity/polity-app') }

for (const folder of Object.values(apps)) execSync('npm run build', { cwd: folder, stdio: 'inherit' })

fs.rmSync(site, { recursive: true, force: true })
const words = {}
for (const [name, folder] of Object.entries(apps)) {
  const to = path.join(site, name)
  fs.cpSync(path.join(folder, 'dist'), to, { recursive: true })

  const page = path.join(to, 'index.html')
  const html = fs.readFileSync(page, 'utf8')
  const tagged = html.replace('<head>', '<head>\n    <meta name="start-page" content="../index.html" />')
  if (tagged === html) throw new Error(`${name}: its index.html has no <head>`)
  fs.writeFileSync(page, tagged)

  // the numbers on the start page come from the questions themselves
  const window = {}
  new Function('window', fs.readFileSync(path.join(to, 'data/bank.js'), 'utf8'))(window)
  const bank = window.__ECO_BANK__ ?? window.__POLITY_BANK__
  const count = (kind) => bank.questions.filter((q) => q.kind === kind).length.toLocaleString('en-IN')
  words[name] = { upsc: count('upsc'), new: count('new') }
}

const start = fs.readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8').replace(/\{\{(\w+)\.(\w+)\}\}/g, (_, app, what) => {
  const text = words[app]?.[what]
  if (!text || text === '0') throw new Error(`The start page asks for ${app}.${what}, which the questions do not give.`)
  return text
})
fs.writeFileSync(path.join(site, 'index.html'), start)
fs.cpSync(path.join(apps.economy, 'src/fonts'), path.join(site, 'fonts'), { recursive: true })
console.log('Website written to economy-app/site', words)
