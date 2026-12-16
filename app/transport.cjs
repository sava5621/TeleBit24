const WebSocket = require('ws')

function portalOrigin(input) {
  let name = String(input).trim().toLowerCase().replace(/^https:\/\//,'').split('/')[0]
  if (!name.includes('.')) name += '.bitrix24.ru'
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.bitrix24\.(ru|by|kz|com|eu|de|pl|in|fr|es|it|com\.br|com\.tr|ae|vn|cn|jp)$/.test(name))
    throw new Error('Введите адрес облачного портала, например team.bitrix24.ru')
  return 'https://' + name
}

function socketUrl(config, cursor = {}) {
  const {server, channels, clientId, jwt, api} = config
  if (!server || server.server_enabled === false || server.websocket_enabled === false)
    throw Error('WebSocket отключён на портале')
  const url = new URL(server.websocket_secure || server.websocket)
  if (url.protocol !== 'wss:' || url.username || url.password ||
    !/(^|\.)(bitrix24\.(ru|com|tech|eu|by|kz|in|de|es|fr|cn)|bitrix\.info|1c-bitrix\.ru)$/.test(url.hostname))
    throw Error('Портал не вернул доверенный сервер WebSocket')
  const query = url.searchParams
  if (jwt) query.set('token', jwt)
  else {
    if (!channels?.private?.id) throw Error('Канал пользователя недоступен')
    query.set('CHANNEL_ID', [channels.private.id, channels.shared?.id].filter(Boolean).join('/'))
    if (clientId) query.set('clientId', clientId)
  }
  if (Number(server.version) >= 4) query.set('format','json')
  if (api?.revision_web) query.set('revision', api.revision_web)
  if (cursor.mid) query.set('mid', cursor.mid)
  else if (cursor.tag && cursor.time) {
    query.set('tag',cursor.tag)
    query.set('time',cursor.time)
  }
  return url.href
}

function decodeFrames(raw) {
  const str = raw.toString().trim()
  if (!str || str === 'ping' || str === 'pong') return []
  const frames = str.startsWith('#!NGINXNMS!#')
    ? Array.from(str.matchAll(/#!NGINXNMS!#([\s\S]*?)#!NGINXNME!#/g), x => x[1])
    : [str]
  const result = []
  for (const frame of frames) {
    try {
      const data = JSON.parse(frame)
      for (const env of Array.isArray(data) ? data : [data]) {
        const payload = typeof env?.text === 'string' ? JSON.parse(env.text) : env?.text || env
        if (!payload?.command || !payload.module_id) continue
        result.push({module:payload.module_id, command:payload.command, params:payload.params || {},
          cursor:{mid:env.mid, tag:env.tag, time:env.time}})
      }
    } catch { /* skip malformed frames without logging private payloads */ }
  }
  return result
}

function expiresIn(config) {
  const dates = [config.exp, ...Object.values(config.channels || {}).map(c=>c.end)].filter(Boolean)
    .map(d=>Number(d) ? Number(d)*(Number(d)<1e11 ? 1000 : 1) : Date.parse(d)).filter(Number.isFinite)
  if (!dates.length) return null
  return Math.min(2147483000,Math.max(30000,Math.min(...dates) - Date.now() - 15000))
}

// No HTTP fallback. The socket resumes at the last envelope, not at a page number.
class Pull {
  constructor({origin, getConfig, send, open}) {
    this.origin = origin
    this.getConfig = getConfig
    this.send = send
    this.open = open || ((url,options)=>new WebSocket(url,options))
    this.seen = new Set()
    this.attempt = this.epoch = 0
    this.cursor = {}
  }
  status(state, detail='') { this.send({type:'connection',state,detail}) }
  clear() {
    this.epoch++
    clearTimeout(this.timer)
    clearTimeout(this.renew)
    clearInterval(this.heartbeat)
    this.ws?.terminate()
    this.ws = null
  }
  stop() { this.clear(); this.config = null }
  retry(refresh = false, delay) {
    this.clear()
    if (refresh) this.config = null
    this.status('retry')
    const wait = delay ?? Math.min(60000,1000 * (2 ** Math.min(this.attempt++,6)) + Math.random()*800)
    this.timer = setTimeout(()=>this.start(),wait)
  }
  async start() {
    this.clear()
    const epoch = this.epoch
    const active = () => this.epoch === epoch
    this.status('connecting')
    try {
      const config = this.config || await this.getConfig()
      if (!active()) return
      this.config = config
      const ws = this.ws = this.open(socketUrl(config,this.cursor),{
        origin:this.origin, handshakeTimeout:15000, maxPayload:8*1024*1024,
        followRedirects:false, perMessageDeflate:false
      })
      ws.on('open',()=>{
        if (!active()) return
        this.attempt = 0
        this.status('online')
        const remaining = expiresIn(config)
        if (remaining) this.renew = setTimeout(()=>this.retry(true,0),remaining)
        let alive = true
        ws.on('pong',()=>{ alive = true })
        this.heartbeat = setInterval(()=>{
          if (!alive) return ws.terminate()
          if (ws.readyState === WebSocket.OPEN) { alive = false; ws.ping() }
        },35000)
      })
      ws.on('message', raw=>{
        if (!active()) return
        for (const event of decodeFrames(raw)) {
          const {module,command,params,cursor} = event
          if (cursor.mid) {
            if (this.seen.has(cursor.mid)) continue
            this.seen.add(cursor.mid)
            if (this.seen.size>2000) this.seen.delete(this.seen.values().next().value)
          }
          if (cursor.mid || cursor.time) this.cursor = cursor
          if (module === 'pull') {
            if (/^(channel_expire|config_expire|server_restart)$/i.test(command)) {
              this.retry(true,/restart/i.test(command)?10000:1250)
              return
            }
          } else if (['im','tasks','task','online','im_v2'].includes(module) ||
                    (['ai','im_ai'].includes(module) && /^fileTranscription$/i.test(command))) {
            this.send({type:'event',module,command,params})
          }
        }
      })
      ws.on('error',()=>{}) // ws always follows with close, including handshake failures
      ws.on('close',code=>{ if (active()) this.retry(code===1008 || this.attempt===3) })
    } catch (error) {
      if (!active()) return
      if (error.code === 'NETWORK') return this.retry(true)
      this.status('blocked',error.code==='AUTH'?'Сессия истекла. Войдите снова.':'Канал Push & Pull недоступен. Проверьте доступ на портале.')
    }
  }
}
module.exports = {portalOrigin,socketUrl,decodeFrames,expiresIn,Pull}
