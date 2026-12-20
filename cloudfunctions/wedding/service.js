const crypto = require('crypto')
const digest = value => crypto.createHash('sha256').update(value).digest('hex')
const random = () => crypto.randomBytes(16).toString('hex')
const roles = ['bride', 'groom']
const slots = ['cover', 'glance', 'together', 'hands', 'spring']
const DAY = 86400000
const codeKey = code => 'code_' + digest(String(code || '').replace(/[\s-]/g, '').toUpperCase())
const idOK = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)
const identity = openid => digest('wedding:' + openid)
// 来源校验：公开阅读（view）允许在分享单页等场景调用；其余操作必须由
// 云函数环境变量 WEDDING_APPID 配置的小程序 AppID 发起。未配置时一律拒绝。
function sourceAllowed(action, appid, expected) {
  if (action === 'view') return true
  const allowed = String(expected || '').trim()
  return !!allowed && typeof appid === 'string' && appid === allowed
}
class RuleError extends Error {}
function check(valid, message = '当前账号没有此权限') {
  if (!valid) throw new RuleError(message)
}
function field(value, max, required = true) {
  const str = typeof value === 'string' ? value.trim() : ''
  check((str || !required) && str.length <= max && !/[\x00-\x1f]/.test(str), '请检查必填内容和字数')
  return str
}
function content(input, complete) {
  check(input && typeof input === 'object', '缺少请帖内容')
  const data = { name: field(input.name, 36), theme: input.theme === 'jade' ? 'jade' : 'wine' }
  const fields = { bride: 8, groom: 8, date: 10, lunar: 18, venue: 30, district: 36, street: 64,
    heading: 4, first: 46, second: 46, ending: 5, sign: 26, share: 48, latitude: 16, longitude: 16 }
  const required = ['bride','groom','date','venue','street','heading','first','ending']
  for (const [key, max] of Object.entries(fields)) {
    const value = typeof input[key] === 'string' ? input[key].replace(/[\r\n]+/g, ' ') : input[key]
    data[key] = field(value, max, complete && required.includes(key))
  }
  if (data.date) {
    const day = new Date(data.date + 'T00:00:00Z')
    check(/^\d{4}-\d\d-\d\d$/.test(data.date) && !isNaN(day) && day.toISOString().slice(0,10) === data.date, '婚礼日期不正确')
  }
  if (data.latitude || data.longitude) {
    check([data.latitude, data.longitude].every(s => /^-?\d{1,3}(\.\d+)?$/.test(s))
      && Math.abs(+data.latitude) <= 90 && Math.abs(+data.longitude) <= 180, '请同时填写正确的纬度和经度，或全部留空')
  }
  for (const key of ['rsvp', 'original', 'reverse']) data[key] = input[key] === true
  data.music = input.music !== false
  data.photos = {}
  for (const key of slots) {
    const value = input.photos && input.photos[key]
    check(!value || idOK(value), '照片编号无效，请重新上传')
    data.photos[key] = value || ''
  }
  if (data.original) {
    const seed = require('./seed/data')
    data.original = !!data.photos.cover && ['bride','groom','date','venue','district','street'].every(k => data[k] === seed[k])
  }
  return data
}

function createService(store, media, now = Date.now) {
  async function get(db, id, kind) {
    check(idOK(id), '请帖编号无效')
    const row = await db.get(id)
    check(row && row.kind === kind, '记录不存在或已失效')
    return row
  }
  async function files(data) {
    const ids = [...new Set(Object.values(data.photos).filter(Boolean))]
    const entries = await Promise.all(ids.map(id => get(store, id, 'photo')))
    return entries.map(r => r.file)
  }
  async function pictures(data) {
    const ids = Object.values(data.photos).filter(Boolean)
    if (!ids.length) return {}
    const urls = await media.urls(await files(data))
    const lookup = new Map([...new Set(ids)].map((id, i) => [id, urls[i]]))
    const result = {}
    for (const slot of slots) result[slot] = lookup.get(data.photos[slot]) || ''
    return result
  }
  async function photo(buffer) {
    const jpeg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
    const png = buffer.slice(0, 8).toString('hex') === '89504e470d0a1a0a'
    check((jpeg || png) && buffer.length < 900 * 1024, '请选用小于 900 KB 的 JPG 或 PNG 照片')
    const id = random()
    const file = await media.upload(id + (jpeg ? '.jpg' : '.png'), buffer)
    await store.set(id, { kind: 'photo', file, created: now() })
    return id
  }
  async function throttle(user, scope, max) {
    const key = 'limit_' + scope + '_' + user
    // 首次请求用唯一 ID 插入，不能用 set 覆盖另一并发请求已更新的计数。
    if (!await store.lookup('limit', key)) {
      try {
        await store.insert(key, { kind: 'limit', count: 1, until: now() + 60000 })
        return
      } catch (err) {
        if (!await store.lookup('limit', key)) throw err
      }
    }
    await store.tx(async db => {
      let state = await db.get(key)
      check(state && state.kind === 'limit', '请稍后重试')
      if (now() >= state.until) state = { kind: 'limit', count: 0, until: now() + 60000 }
      check(state.count < max, '操作频繁，请稍后再试')
      state.count++
      await db.set(key, state)
    })
  }
  const valid = slot => slot && (slot.status === 'approved' || slot.until > now())
  const member = (row, user) => roles.find(key => row[key] && row[key].user === user && valid(row[key]))
  function summary(row, user, admin) {
    const { bride, groom, name, date, theme } = row.data
    const item = { id: row._id, kind: row.kind, bride, groom, name, date, theme, version: row.version }
    if (row.kind === 'template') return item
    const role = member(row, user)
    const approved = role && row[role].status === 'approved'
    if (!admin && !approved) return {
      id: row._id, kind: 'invite', name: '婚礼绑定申请', role, status: 'pending', pin: row[role].pin,
    }
    if (!admin) item.name = bride + '与' + groom + '的婚礼'
    item.published = row.published
    item.role = role || ''
    item.status = role ? row[role].status : ''
    if (admin && item.status === 'pending') item.pin = row[role].pin
    if (row.published && (approved || admin)) item.shareId = row.shareId
    if (admin) item.slots = roles.map(key => {
      const s = row[key]
      return { role: key, status: valid(s) ? s.status : 'empty', ref: s ? s.ref : '' }
    })
    return item
  }
  async function view(row) {
    const { name, photos, ...data } = row.data
    return { data: { ...data, photos: await pictures(row.data) } }
  }
  async function listed(id) {
    check(idOK(id), '请帖链接无效')
    const [row] = await store.find({ kind: 'invite', shareId: id, published: true }, 0, 1)
    check(row, '这份请帖暂未开放')
    return row
  }
  async function handle(event, context) {
    const { action, id, role } = event
    const { openid, admin } = context
    if (action === 'view') return view(await listed(id))
    check(openid, '请在完整小程序中使用此功能')
    const user = identity(openid)
    if (action === 'desk') {
      let rows
      if (admin) {
        rows = await store.catalog()
      } else {
        const pairs = await Promise.all(roles.map(r => store.all({ kind: 'invite', [r + '.user']: user })))
        rows = pairs.flat().filter(r => member(r, user))
      }
      return { admin, account: user, items: rows.sort((a,b) => b.updated - a.updated).map(row => summary(row, user, admin)) }
    }
    if (action === 'apply') {
      await throttle(user, 'apply', 6)
      const key = codeKey(event.code)
      const invalid = '绑定码无效、已使用或已过期'
      const ticket = await store.lookup('code', key)
      check(ticket && roles.includes(ticket.role) && ticket.until > now(), invalid)
      const pin = String(crypto.randomInt(100000, 1000000))
      return store.tx(async db => {
        // 在同一事务内复核当前角色的码、有效期、状态，再写入申请。
        const row = await get(db, ticket.invite, 'invite')
        const slot = row[ticket.role]
        check(valid(slot) && slot.status === 'issued' && slot.key === key, invalid)
        check(!member(row, user), '同一场婚礼只能绑定一个身份')
        row[ticket.role] = { status: 'pending', user, pin, ref: random(), until: now() + DAY }
        row.updated = now()
        await db.set(row._id, row)
        return { pin, role: ticket.role }
      })
    }
    if (['rsvp','myReply','withdraw'].includes(action)) {
      const parent = await listed(id)
      const key = 'reply_' + digest(parent._id + ':' + user)
      if (action === 'myReply') {
        const reply = await store.lookup('reply', key)
        const { bride, groom, date, rsvp } = parent.data
        return { bride, groom, date, open: rsvp && now() < Date.parse(date + 'T00:00:00+08:00') + DAY,
          reply: reply ? {name: reply.name, attending: reply.attending, guests: reply.guests} : null }
      }
      if (action === 'withdraw') {
        if (!await store.lookup('reply', key)) return {}
        return store.tx(async db => {
          if (await db.get(key)) await db.remove(key)
          return {}
        })
      }
      await throttle(user, 'rsvp', 5)
      const name = field(event.name, 16)
      check([0, 1].includes(event.attending), '请选择出席意向')
      const guests = event.attending ? event.guests : 0
      check(!event.attending || (Number.isInteger(guests) && guests >= 1 && guests <= 8), '人数应为 1 至 8 人')
      return store.tx(async db => {
        const row = await get(db, parent._id, 'invite')
        const end = Date.parse(row.data.date + 'T00:00:00+08:00') + DAY
        check(row.published && row.shareId === id && row.data.rsvp && now() < end, '赴宴回执已关闭')
        if (!row.hasReplies) await db.set(row._id, { ...row, hasReplies: true })
        await db.set(key, { kind: 'reply', invite: row._id, name, attending: event.attending, guests, updated: now() })
        return {}
      })
    }
    if (action === 'manage') {
      const row = await get(store, id, 'invite')
      const own = member(row, user)
      check(admin || (own && row[own].status === 'approved'))
      const replies = (await store.all({ kind: 'reply', invite: id }))
        .map(({ _id, name, guests, attending, updated }) => ({ name, guests, attending, updated, ...(admin ? {key:_id} : {}) }))
        .sort((a,b) => b.updated - a.updated)
      return { item: summary(row, user, admin), replies }
    }
    if (action === 'leave') {
      return store.tx(async db => {
        const row = await get(db, id, 'invite')
        const own = member(row, user)
        check(own)
        row[own] = null
        await db.set(id, row)
        return {}
      })
    }
    check(admin)
    if (action === 'deleteReply') {
      await get(store, id, 'invite')
      const key = event.key
      check(typeof key === 'string' && /^reply_[0-9a-f]{64}$/.test(key))
      return store.tx(async db => {
        const reply = await db.get(key)
        check(reply && reply.invite === id && reply.updated === event.updated, '回执已变更，请刷新')
        await db.remove(key)
        return {}
      })
    }
    if (action === 'photo') {
      check(typeof event.base64 === 'string' && event.base64.length < 1228800, '照片过大，请压缩后重试')
      return { photoId: await photo(Buffer.from(event.base64, 'base64')) }
    }
    if (action === 'seed') {
      const data = { ...require('./seed/data'), photos: {} }
      for (const key of slots) data.photos[key] = await photo(media.seed(key))
      const template = random()
      await store.set(template, { kind: 'template', data: content(data, true), version: 1, updated: now() })
      return { id: template }
    }
    if (action === 'edit') {
      const row = await get(store, id, event.kind === 'template' ? 'template' : 'invite')
      return { data: row.data, version: row.version, urls: await pictures(row.data), published: !!row.published }
    }
    if (action === 'save') {
      const kind = event.kind
      check(['template','invite'].includes(kind))
      const data = content(event.data, kind === 'invite')
      await files(data)
      if (!id && kind === 'invite') await get(store, event.source, 'template')
      const target = id || random()
      return store.tx(async db => {
        const row = id ? await get(db, id, kind) : { kind, version: 0 }
        check(!row.published, '请先暂停分享再编辑')
        check(!id || row.version === event.version, '资料已更新，请返回后重新编辑')
        if (!id && kind === 'invite') Object.assign(row, {
          source: event.source, shareId: random(), published: false, bride: null, groom: null,
        })
        if (id && kind === 'invite' && (row.data.bride !== data.bride || row.data.groom !== data.groom)) {
          check(!roles.some(key => valid(row[key])) && !row.hasReplies, '已有绑定码、申请或回执，请从模板另生成请帖')
          // 换人后不能让曾收到旧卡片的亲友打开另一场婚礼。
          row.shareId = random()
        }
        row.data = data
        row.updated = now()
        row.version++
        await db.set(target, row)
        return { id: target, version: row.version }
      })
    }
    if (action === 'publish') {
      return store.tx(async db => {
        const row = await get(db, id, 'invite')
        check(row.version === event.version, '版本变化，请刷新')
        row.published = event.enabled === true
        row.updated = now()
        row.version++
        await db.set(id, row)
        return {}
      })
    }
    check(roles.includes(role))
    if (action === 'issue') {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      const code = Array.from(crypto.randomBytes(16), n => alphabet[n % 32]).join('')
      const key = codeKey(code)
      await store.tx(async db => {
        const row = await get(db, id, 'invite')
        const old = row[role]
        check(!valid(old) || (old.status === 'issued' && old.ref === event.ref), '当前身份已有申请或已绑定，请刷新')
        const until = now() + DAY
        row[role] = { key, until, status: 'issued', ref: random() }
        await db.set(key, { kind: 'code', invite: id, role, until })
        await db.set(id, row)
      })
      return { code }
    }
    if (action === 'qr') {
      const row = await get(store, id, 'invite')
      const slot = row[role]
      check(valid(slot) && slot.status === 'issued' && slot.key === codeKey(event.code), '请重新生成绑定码')
      return { image: await media.qr(event.code) }
    }
    if (action === 'approve' || action === 'clear') {
      return store.tx(async db => {
        const row = await get(db, id, 'invite')
        const slot = row[role]
        check(slot && slot.ref === event.ref, '申请已更新，请刷新')
        if (action === 'approve') {
          check(valid(slot) && slot.status === 'pending', '申请已失效')
          check(slot.user !== user, '本人申请需由另一位管理员确认')
          check(slot.pin === event.pin, '核对号不匹配，请向本人核实')
          row[role] = { user: slot.user, ref: random(), status: 'approved', approvedAt: now() }
        } else row[role] = null
        row.updated = now()
        await db.set(id, row)
        return {}
      })
    }
    throw new RuleError('未知操作')
  }
  return handle
}
module.exports = { createService, identity, sourceAllowed, RuleError }
