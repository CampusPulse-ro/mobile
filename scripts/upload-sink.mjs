/**
 * A local upload target for Profile → Native check's background upload: accepts any POST/PUT,
 * reads the body (slowly, so the upload's progress notification shows), answers how much arrived.
 *
 *   bun scripts/upload-sink.mjs [--port 8099] [--rate 256]     # rate in KB/s
 *   adb reverse tcp:8099 tcp:8099                               # the phone's 127.0.0.1:8099 is this machine
 *
 * Only a local build can reach it (plain HTTP to 127.0.0.1; see CONTRIBUTING → Calling the API).
 */
import { createServer } from 'node:http'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? Number(process.argv[i + 1]) : fallback
}
const port = arg('port', 8099)
const rate = arg('rate', 256) * 1024

createServer((req, res) => {
  let received = 0
  const started = Date.now()
  req.on('data', (chunk) => {
    received += chunk.length
    const due = (received / rate) * 1000 - (Date.now() - started)
    if (due > 0) {
      req.pause()
      setTimeout(() => req.resume(), due)
    }
  })
  req.on('end', () => {
    const seconds = (Date.now() - started) / 1000
    console.log(`${req.method} ${req.url}: ${received} bytes in ${seconds.toFixed(1)} s`)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ received, seconds }))
  })
}).listen(port, '127.0.0.1', () => console.log(`upload sink on http://127.0.0.1:${port}/upload`))
