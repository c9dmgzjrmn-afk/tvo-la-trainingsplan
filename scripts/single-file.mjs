// Packt dist-demo in eine einzige HTML-Datei: dist-demo/kraftraum-demo.html
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const dir = 'dist-demo/assets/'
const files = readdirSync(dir)
const get = (ext) => files.filter((f) => f.endsWith(ext)).map((f) => readFileSync(dir + f, 'utf8')).join('\n')
const js = get('.js').replaceAll('</script', '<\\/script')
const html = readFileSync('dist-demo/index.html', 'utf8')
  .replace(/<script[^>]*src=[^>]*><\/script>/g, '').replace(/<link[^>]*(stylesheet|icon)[^>]*>/g, '')
  .replace('</head>', () => `<style>${get('.css')}</style></head>`)
  .replace('</body>', () => `<script type="module">${js}</script></body>`)
writeFileSync('dist-demo/kraftraum-demo.html', html)
console.log(`${Math.round(html.length / 1024)} KB`)
