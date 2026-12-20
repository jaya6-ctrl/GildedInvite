const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createService, RuleError } = require('../cloudfunctions/wedding/service')
const { blank } = require('../miniprogram/lib/content')
const seed = require('../cloudfunctions/wedding/seed/data')

async function fixture() {
  // 固定在虚构演示婚期（2027-05-20）前十天，方便测试回执截止与 24 小时有效期。
  let clock = Date.parse('2027-05-10T08:00:00+08:00')
  let queue = Promise.resolve()
  const rows = new Map()
  const db = {
    async get(id) {
      if (!rows.has(id)) throw Object.assign(new Error('document.get:fail'), { errCode:-501001 })
      return structuredClone(rows.get(id))
    },
    async lookup(kind,id) {
      const row = rows.get(id)
      return row?.kind === kind ? structuredClone(row) : null
    },
    async insert(id,v) {
      if (rows.has(id)) throw new Error('duplicate document')
      await this.set(id,v)
    },
    async set(id, v) { rows.set(id,structuredClone({...v,_id:id})) },
    async remove(id) { rows.delete(id) },
    async all(query) {
      return structuredClone([...rows.values()].filter(row => Object.entries(query).every(([key,value]) =>
        key.split('.').reduce((x,k)=>x?.[k],row) === value)))
    },
    async find(q,offset,limit) { return (await this.all(q)).slice(offset,offset+limit) },
    async catalog() { return [...await this.all({kind:'template'}),...await this.all({kind:'invite'})] },
    tx(fn) {
      const next = queue.then(()=>fn(db))
      queue = next.catch(()=>{})
      return next
    }
  }
  const media = {
    seed: key => fs.readFileSync(path.join(__dirname,'../cloudfunctions/wedding/seed',key+'.jpg')),
    upload: async id => 'cloud://mock/'+id,
    urls: async ids => ids.map(id=>'https://mock/'+id.split('/').pop()),
    qr: async code => 'QR-'+code,
  }
  const handle = createService(db,media,()=>clock)
  const as = openid => (action, params={})=>handle({...params,action},{openid,admin:openid==='admin'})
  const admin=as('admin')
  const {id:source}=await admin('seed')
  const {data}=await admin('edit',{id:source,kind:'template'})
  const create = async (changes={})=>{
    const {id}=await admin('save',{kind:'invite',source,data:{...data,...changes}})
    return id
  }
  const id=await create()
  const publish=async id=>{
    await admin('publish',{id,version:1,enabled:true})
    return (await admin('manage',{id})).item.shareId
  }
  const slot=async role=>(await admin('manage',{id})).item.slots.find(s=>s.role===role)
  return {admin,as,id,source,data,create,publish,slot,db,tick:ms=>{clock+=ms}}
}

test('PG 首次绑定、错码、空回执均不对缺失文档使用单条读取',async()=>{
  const {admin,as,id,publish}=await fixture()
  const user=as('first')
  const ticket=await admin('issue',{id,role:'bride'})
  const result=await user('apply',{code:ticket.code.match(/.{4}/g).join('-')})
  assert.match(result.pin,/^\d{6}$/)
  await assert.rejects(user('apply',{code:'INVALID'}),/绑定码无效/)
  const shareId=await publish(id)
  assert.equal((await user('myReply',{id:shareId})).reply,null)
  await user('withdraw',{id:shareId})
})

test('来源 AppID 由 WEDDING_APPID 约束：未配置拒绝非 view，公开阅读不受影响',()=>{
  const { sourceAllowed } = require('../cloudfunctions/wedding/service')
  assert.equal(sourceAllowed('view','wx-any',undefined),true)
  assert.equal(sourceAllowed('view',undefined,''),true)
  const actions=['desk','apply','rsvp','myReply','withdraw','manage','leave','deleteReply','photo','seed','edit','save','publish','issue','qr','approve','clear']
  for(const action of actions){
    assert.equal(sourceAllowed(action,'wx-demo',''),false,'未配置时拒绝 '+action)
    assert.equal(sourceAllowed(action,'wx-demo','wx-demo'),true,'匹配 AppID 时允许 '+action)
    assert.equal(sourceAllowed(action,'wx-other','wx-demo'),false,'不匹配时拒绝 '+action)
    assert.equal(sourceAllowed(action,undefined,'wx-demo'),false,'缺少 AppID 时拒绝 '+action)
  }
  const entry=fs.readFileSync(path.join(__dirname,'../cloudfunctions/wedding/index.js'),'utf8')
  assert.match(entry,/process\.env\.WEDDING_APPID/)
  assert.doesNotMatch(entry,/wx[0-9a-f]{16}/i)
})

test('并发首访不能覆盖限流计数，数据库异常时不放行',async()=>{
  const {as,db,tick}=await fixture()
  const attempt=()=>as('parallel')('apply',{code:'INVALID'})
  const results=await Promise.allSettled(Array.from({length:8},attempt))
  assert.equal(results.filter(r=>r.reason?.message.includes('绑定码无效')).length,6)
  assert.equal(results.filter(r=>r.reason?.message.includes('操作频繁')).length,2)
  tick(60001)
  await assert.rejects(attempt(),/绑定码无效/)
  db.insert=async()=>{throw new Error('storage unavailable')}
  await assert.rejects(as('another')('apply',{code:'INVALID'}),/storage unavailable/)
})

test('多个模板、独立快照、随机入口与暂停分享',async()=>{
  const {admin,as,id,source,data,create,publish}=await fixture()
  const anon=as('')
  assert.equal(seed.original,true)
  assert.equal(data.original,true,'内置示例资料导入后应保留演示标记')
  const second=await create({name:'第二场',bride:'小满',groom:'知夏',venue:'花园',theme:'jade'})
  assert.equal((await admin('edit',{id:second})).data.original,false,'改动示例关键字段后演示标记失效')
  await admin('save',{kind:'template',data:{...blank(),name:'空模板'}})
  await admin('save',{kind:'template',id:source,data:{...data,venue:'新地点'},version:1})
  assert.equal((await admin('desk')).items.length,4)
  assert.equal((await admin('edit',{id})).data.venue,'示例花园宴会厅')
  assert.equal((await admin('edit',{id:second})).data.venue,'花园')
  await assert.rejects(anon('view',{id}), RuleError)
  const a=await publish(id), b=await publish(second)
  assert.notEqual(a,b)
  assert.notEqual(a,id)
  const view=(await anon('view',{id:a})).data
  assert.equal(view.name,undefined)
  assert.equal(view.groom,'沈嘉树')
  assert.ok(Object.values(view.photos).every(u=>u.startsWith('https://mock/')))
  assert.equal((await anon('view',{id:b})).data.theme,'jade')
  await assert.rejects(admin('save',{kind:'invite',id,version:2,data}),/暂停分享/)
  await admin('publish',{id,enabled:false,version:2})
  await assert.rejects(anon('view',{id:a}),/暂未开放/)
  await assert.rejects(admin('save',{kind:'invite',id,version:1,data}),/已更新/)
  await admin('publish',{id,version:3,enabled:true})
  assert.equal((await admin('manage',{id})).item.shareId,a)
})

test('两位新人独立申请和二次确认，单次绑定码、撤权、过期和跨场隔离',async()=>{
  const {admin,as,id,slot,publish,create,tick}=await fixture()
  const a=as('A'), b=as('B'), other=await create()
  const shareId=await publish(id)
  const bride={id,role:'bride'},groom={id,role:'groom'}
  const {code}=await admin('issue',bride)
  assert.equal((await admin('qr',{...bride,code})).image,'QR-'+code)
  const results=await Promise.allSettled([a('apply',{code}),b('apply',{code})])
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected'])
  const {pin}=results[0].value
  const pending=(await a('desk')).items[0]
  assert.equal(pending.pin,pin)
  assert.equal(pending.shareId,undefined)
  assert.equal(pending.bride,undefined)
  await assert.rejects(a('manage',{id,admin:true}),RuleError)
  const ref=(await slot('bride')).ref
  await assert.rejects(a('approve',{...bride,pin,ref}),RuleError)
  await assert.rejects(admin('approve',{...bride,ref,pin:'000000'}),/不匹配/)
  await admin('approve',{...bride,pin,ref})
  await assert.rejects(admin('clear',{...bride,ref}),/已更新/)
  assert.equal((await a('manage',{id})).item.shareId,shareId)
  await assert.rejects(a('manage',{id:other}),RuleError)
  const ticket=await admin('issue',groom)
  await assert.rejects(a('apply',ticket),/一个身份/)
  const r=await b('apply',ticket)
  await admin('approve',{...groom,pin:r.pin,ref:(await slot('groom')).ref})
  assert.equal((await b('manage',{id})).item.role,'groom')
  await admin('clear',{...bride,ref:(await slot('bride')).ref})
  await assert.rejects(a('manage',{id}),RuleError)
  await b('leave',{id})
  assert.equal((await b('desk')).items.length,0)
  const expired=await admin('issue',groom)
  tick(86400000)
  await assert.rejects(b('apply',expired),/过期/)
  const latest=await b('apply',await admin('issue',groom))
  tick(86400000)
  assert.equal((await b('desk')).items.length,0)
  await assert.rejects(admin('approve',{...groom,pin:latest.pin,ref:(await slot('groom')).ref}),/失效/)
})

test('管理员不能自批，游客不能伪造身份、上传图片或修改模板',async()=>{
  const {admin,as,id,source,create}=await fixture()
  const role='bride', user=as('stranger')
  const {pin}=await admin('apply',await admin('issue',{id,role}))
  const ref=(await admin('manage',{id})).item.slots[0].ref
  await assert.rejects(admin('approve',{id,role,ref,pin}),/另一位管理员/)
  for (const action of ['save','edit','seed','photo','issue','clear','publish','manage','deleteReply']) {
    await assert.rejects(user(action,{id,role,admin:true,openid:'admin',source}),RuleError)
  }
  await assert.rejects(as('')('desk'),RuleError)
  await assert.rejects(admin('photo',{base64:'YWJj'}),/照片/)
  await assert.rejects(create({photos:{cover:'https://example.org/x.jpg'}}),/照片/)
  const empty=await create({photos:{}})
  assert.equal((await admin('edit',{id:empty})).data.original,false)
  await assert.rejects(create({date:'2027-02-29'}),/日期/)
  await assert.rejects(create({latitude:'-110'}),/经度/)
  const {photoId}=await admin('photo',{base64:'/9j/AA=='})
  assert.match(photoId,/^[a-f0-9]{32}$/)
  for(let i=0;i<6;i++) await assert.rejects(user('apply',{code:'fake'}),/无效/)
  await assert.rejects(user('apply',{code:'fake'}),/频繁/)
})

test('同一微信每场一份回执，可修改、撤回，管理员按场删除，截止日按北京时间',async()=>{
  const {admin,as,id,create,publish,tick,data}=await fixture()
  const u=as('guest'), other=await create()
  const one=await publish(id),two=await publish(other)
  const args={id:one,name:'访客',attending:1,guests:3}
  await u('rsvp',args)
  await u('rsvp',{...args,attending:0})
  assert.deepEqual((await u('myReply',{id:one})).reply,{name:'访客',attending:0,guests:0})
  assert.equal((await as('other')('myReply',{id:one})).reply,null)
  await u('rsvp',{...args,id:two})
  const {replies}=await admin('manage',{id})
  assert.equal(replies.length,1)
  assert.equal((await admin('manage',{id:other})).replies[0].guests,3)
  await assert.rejects(admin('deleteReply',{...replies[0],id:other}),RuleError)
  await admin('deleteReply',{id,...replies[0]})
  await u('withdraw',{id:two})
  assert.equal((await admin('manage',{id:other})).replies.length,0)
  await assert.rejects(u('rsvp',{...args,guests:9}),/人数/)
  await admin('publish',{id,enabled:false,version:2})
  await assert.rejects(admin('save',{kind:'invite',id,version:3,data:{...data,groom:'其他人'}}),/另生成/)
  const disabled=await publish(await create({rsvp:false}))
  await assert.rejects(u('rsvp',{...args,id:disabled}),/关闭/)
  tick(17*86400000)
  await assert.rejects(u('rsvp',{...args,id:two}),/关闭/)
})


test('首页确认后进入我的婚礼或绑定页，取消不跳转，缺页时区分预览与正式版',async t=>{
  let home, modal, toast, envVersion='develop'
  const routes=[]
  global.Page=definition=>{home=definition}
  global.wx={
    showModal:options=>{modal=options},
    showToast:options=>{toast=options.title},
    navigateTo:options=>routes.push(options),
    getAccountInfoSync:()=>({miniProgram:{envVersion}}),
  }
  const file=require.resolve('../miniprogram/pages/home/home')
  t.after(()=>{delete global.wx;delete global.Page;delete require.cache[file]})
  delete require.cache[file]
  require(file)
  home.desk()
  assert.equal(modal.confirmText,'继续')
  modal.success({confirm:false})
  await Promise.resolve()
  assert.equal(routes.length,0)
  home.desk()
  modal.success({confirm:true})
  await Promise.resolve()
  home.bind()
  modal.success({confirm:true})
  await Promise.resolve()
  assert.deepEqual(routes.map(r=>r.url),['/pages/studio/studio','/pages/studio/studio?bind=1'])
  assert.ok(require('../miniprogram/app.json').pages.includes('pages/studio/studio'))
  t.mock.method(console,'warn',()=>{})
  const missing={errMsg:'navigateTo:fail page "pages/studio/studio" is not found'}
  routes[0].fail(missing)
  assert.match(modal.content,/普通编译/)
  envVersion='release'
  modal=null
  routes[1].fail(missing)
  assert.equal(modal,null)
  assert.match(toast,/未能打开/)
})

test('工作室页面串联模板生成、照片上传、开通、核对绑定和来宾回执',async t=>{
  const {as,source}=await fixture()
  let caller=as('admin'), next='', pin='', toast=''
  const tick=()=>new Promise(resolve=>setImmediate(resolve))
  const tap=dataset=>({currentTarget:{dataset}})
  const state={globalData:{}}
  global.getApp=()=>state
  global.wx={
    cloud:{callFunction:async({name,data})=>{
      assert.equal(name,'wedding')
      const result=await caller(data.action,data)
      return {result:{...result,ok:true}}
    }},
    setNavigationBarTitle(){},
    showModal:opts=>opts.success?.({confirm:true,content:pin}),
    showToast:opts=>{toast=opts.title},
    navigateTo:opts=>{next=opts.url},
    redirectTo:opts=>{next=opts.url},
    navigateBack(){},
    chooseImage:async()=>({tempFilePaths:['wxfile://picked.jpg']}),
    getFileSystemManager:()=>({readFile:opts=>opts.success({data:'/9j/AA=='})}),
  }
  t.after(()=>{delete global.wx;delete global.Page;delete global.getApp})
  function page(name){
    let instance
    global.Page=def=>{instance=def}
    const file=require.resolve('../miniprogram/pages/'+name+'/'+name)
    delete require.cache[file]
    require(file)
    instance.setData=values=>{
      for (const [path,value] of Object.entries(values)) {
        const keys=path.split('.'),key=keys.pop()
        keys.reduce((obj,k)=>obj[k],instance.data)[key]=value
      }
    }
    return instance
  }
  const studio=page('studio')
  studio.onLoad({})
  await studio.load()
  studio.filter('template')
  assert.equal(studio.data.list[0].id,source)
  studio.generate(tap({id:source}))
  assert.equal(next,'/pages/editor/editor?kind=invite&source='+source)
  const editor=page('editor')
  await editor.onLoad({kind:'invite',source})
  await editor.resetPeople()
  assert.deepEqual(editor.data.form.photos,{})
  editor.change({...tap({key:'rsvp'}),detail:{value:false}})
  assert.equal(editor.data.form.rsvp,false)
  editor.change({...tap({key:'rsvp'}),detail:{value:true}})
  assert.equal(editor.data.form.rsvp,true)
  for(const [key,value] of Object.entries({name:'新请帖',bride:'甲',groom:'乙',date:'2027-05-20',street:'新地址'})){
    editor.change({...tap({key}),detail:{value}})
  }
  assert.equal(editor.data.form.latitude,'')
  editor.pick(tap({key:'cover'}))
  await tick()
  assert.equal(toast,'照片已上传，保存后生效')
  assert.equal(editor.data.form.original,false)
  editor.preview()
  assert.equal(state.globalData.draft.photos.cover,'wxfile://picked.jpg')
  editor.save()
  await tick()
  assert.match(next,/^\/pages\/manage\/manage\?id=[0-9a-f]{32}$/)
  const id=next.split('=')[1]
  const manage=page('manage')
  manage.onLoad({id})
  await manage.load()
  manage.publish()
  await tick()
  manage.open()
  const share=manage.data.item.shareId
  assert.equal(next,'/pages/invite/invite?id='+share)
  manage.issue(tap({role:'bride'}))
  await tick()
  const member=page('studio')
  caller=as('bride')
  member.onLoad({scene:manage.data.ticket.code})
  member.apply()
  await tick()
  pin=member.data.list[0].pin
  assert.match(pin,/^\d{6}$/)
  caller=as('admin')
  await manage.load()
  manage.approve(tap(manage.data.item.slots[0]))
  await tick()
  assert.equal(manage.data.item.slots[0].status,'approved')
  caller=as('visitor')
  const createForm=require('./rsvp-fixture')
  const reply=createForm({shareId:share,preview:false})
  await reply.load()
  reply.inputName({detail:{value:'来宾'}})
  reply.adjust(tap({step:1}))
  await reply.submit()
  caller=as('bride')
  const own=page('manage')
  own.onLoad({id})
  await own.load()
  assert.equal(own.data.count,2)
  assert.equal(own.data.item.slots,undefined)
  assert.equal(own.data.replies[0].key,undefined)
  caller=as('visitor')
  const reopened=createForm({shareId:share,preview:false})
  await reopened.load()
  assert.equal(reopened.data.name,'来宾')
  assert.equal(reopened.data.guests,2)
  assert.equal(reopened.data.stored,true)
  reopened.choose(tap({value:0}))
  await reopened.submit()
  assert.equal((await caller('myReply',{id:share})).reply.guests,0)
  await reopened.withdraw()
  assert.equal(reopened.data.name,'')
  assert.equal(reopened.data.stored,false)
  caller=as('bride')
  await own.load()
  assert.equal(own.data.count,0)
})
