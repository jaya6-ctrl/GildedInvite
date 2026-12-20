const fs = require('fs')
const path = require('path')
const cloud = require('wx-server-sdk')
const { createService, identity, sourceAllowed, RuleError } = require('./service')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, throwOnNotFound: false })
const db = cloud.database({ throwOnNotFound: false })
const COLLECTION = 'wedding_records'
// 只记录操作类型和错误码，避免把绑定码、账号或回执内容写入日志。
function failure(stage, error) {
  const code = String(error?.errCode || error?.code || 'unknown')
  console.error('wedding', stage, /^[A-Za-z0-9_-]{1,48}$/.test(code) ? code : 'unknown')
}
async function run(stage, operation) {
  try { return await operation() }
  catch (e) {
    if (!(e instanceof RuleError)) failure(stage, e)
    throw e
  }
}
function documents(database) {
  const collection = database.collection(COLLECTION)
  return {
    async get(id) {
      return (await run('record.get', () => collection.doc(id).get())).data
    },
    async remove(id) {
      await collection.doc(id).remove()
    },
    async set(id, record) {
      const { _id, ...data } = record
      await run(data.kind + '.set', () => collection.doc(id).set({ data }))
    },
  }
}
const store = {
  ...documents(db),
  tx: fn => db.runTransaction(tr => fn(documents(tr))),
  // PG 网关的单文档 GET 在记录不存在时可能返回错误。按类型和 ID 查询时，空结果是正常状态。
  async lookup(kind, id) {
    const result = await run(kind + '.lookup', () =>
      db.collection(COLLECTION).where({ kind, _id: id }).limit(1).get())
    return result.data[0] || null
  },
  async insert(id, record) {
    await db.collection(COLLECTION).add({ data: { ...record, _id: id } })
  },
  async find(filter, offset, size) {
    return (await db.collection(COLLECTION).where(filter).orderBy('_id', 'asc').skip(offset).limit(size).get()).data
  },
  async all(filter) {
    const list = []
    let batch
    do {
      batch = await this.find(filter, list.length, 100)
      list.push(...batch)
    } while (batch.length === 100)
    return list
  },
  catalog() { return this.all({ kind: db.command.in(['invite','template']) }) },
}
const media = {
  seed: name => fs.readFileSync(path.join(__dirname, 'seed', name + '.jpg')),
  async upload(file, fileContent) {
    const res = await cloud.uploadFile({ cloudPath: 'wedding/' + file, fileContent })
    return res.fileID
  },
  async urls(fileList) {
    const result = await cloud.getTempFileURL({ fileList })
    return fileList.map(id => {
      const file = result.fileList.find(f => f.fileID === id)
      if (!file || !file.tempFileURL) throw new RuleError('照片读取失败，请联系管理员检查照片')
      return file.tempFileURL
    })
  },
  async qr(code) {
    const res = await cloud.openapi.wxacode.getUnlimited({
      page: 'pages/studio/studio', scene: code, width: 430,
      envVersion: process.env.CODE_VERSION || 'release',
    })
    if (!res.buffer) throw new RuleError('暂时无法生成小程序码，可复制绑定码')
    return res.buffer.toString('base64')
  },
}
const handle = createService(store, media)
exports.main = async event => {
  try {
    const { OPENID: openid, APPID: appid } = cloud.getWXContext()
    // 不再在代码中写死 AppID：除公开阅读（view）外，其余操作必须来自
    // 云函数环境变量 WEDDING_APPID 指定的小程序。未配置时拒绝所有非 view 操作。
    const expectedAppId = (process.env.WEDDING_APPID || '').trim()
    if (!sourceAllowed(event.action, appid, expectedAppId)) {
      throw new RuleError(expectedAppId ? '请从本小程序进入' : '服务尚未完成配置，请联系管理员设置 WEDDING_APPID')
    }
    const allow = (process.env.WEDDING_ADMINS || '').split(/[\s,]+/).filter(Boolean)
    const admin = !!openid && allow.includes(identity(openid))
    return { ok: true, ...await handle(event, { openid, admin }) }
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, message: e.message }
    failure(['apply','rsvp','myReply','withdraw','desk','approve'].includes(event?.action)
      ? event.action : 'service', e)
    return { ok: false, message: '服务暂不可用，请稍后重试或联系管理员' }
  }
}
