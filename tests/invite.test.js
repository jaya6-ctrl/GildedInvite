// node --test tests/invite.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { track, lines, lineAt, parseLines } = require('../miniprogram/pages/invite/score')
let pageDefinition
global.Page = value => { pageDefinition = value }
require('../miniprogram/pages/invite/invite')
delete global.Page

function invite(t) {
  const saved = new Map()
  const api = {
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenHeight: 844, statusBarHeight: 47 }),
    getStorageSync: key => saved.get(key),
    setStorageSync: (key, value) => saved.set(key, value),
    pageScrollTo: options => { api.scroll = options.scrollTop },
    setNavigationBarColor: options => { api.frontColor = options.frontColor },
    openLocation: options => { api.map = options },
    addPhoneCalendar: options => { api.day = options },
    showToast: options => { api.toast = options.title },
    createInnerAudioContext() {
      const events = {}
      return {
        currentTime: 0, events,
        onPlay(fn) { events.play = fn },
        onPause(fn) { events.pause = fn },
        onError(fn) { events.error = fn },
        onTimeUpdate(fn) { events.time = fn },
        seek(t) { this.currentTime = t },
        pause() { this.playing = false; events.pause?.() },
        play() { this.playing = true; events.play?.() },
        stop() { this.playing = false },
        destroy() { this.closed = true },
      }
    },
  }
  global.wx = api
  const page = {
    ...pageDefinition,
    data: { ...pageDefinition.data },
    setData(patch, done) { Object.assign(this.data, patch); done?.() },
  }
  global.getApp = () => ({globalData:{draft:{...require('../cloudfunctions/wedding/seed/data'), photos:{}}}})
  page.onLoad({preview:'1'})
  delete global.getApp
  page.onShow()
  t.after(() => { page.onUnload(); delete global.wx })
  return { page, api, saved }
}

test('日期、左右人物、导航和全天日历', t => {
  const { page, api } = invite(t)
  const { bride, groom } = page.data.event
  assert.equal(bride, '林知遥')
  assert.equal(groom, '沈嘉树')
  assert.equal(page.data.dateText, '2027年5月20日')
  page.calendar()
  assert.equal(api.day.allDay, true)
  assert.equal(api.day.alarm, false)
  assert.equal(api.day.startTime * 1000, new Date(2027, 4, 20).getTime())
  page.navigate()
  assert.equal(api.map.name, '示例花园宴会厅')
  assert.equal(api.map.address, '示例省示例市示例区示例路 1 号（虚构演示地址）')
  assert.equal(api.map.latitude, 30)
  assert.equal(api.map.longitude, 120)
})

test('北京时间当天显示大喜，次日切换祝福', t => {
  const { page } = invite(t)
  const midnight = Date.parse('2027-05-20T00:00:00+08:00')
  const now = t.mock.method(Date, 'now', () => midnight - 1)
  page.updateDay()
  assert.equal(page.data.days, 1)
  now.mock.mockImplementation(() => midnight)
  page.updateDay()
  assert.equal(page.data.days, 0)
  now.mock.mockImplementation(() => midnight + 86400000)
  page.updateDay()
  assert.equal(page.data.days, -1)
})

test('乐句、选句、循环、切后台恢复与静音', t => {
  const { page, api, saved } = invite(t)
  assert.equal(page.data.playing, false)
  page.open()
  const music = page.music
  assert.equal(api.scroll, 844)
  assert.equal(music.src, track.source)
  assert.equal(music.loop, true)
  assert.equal(page.data.cue[0].text, '在这个温柔的日子')
  music.seek(6.83)
  music.events.time()
  assert.equal(page.data.line, 2)
  page.seekLine({ currentTarget: { dataset: { index: 12 } } })
  assert.equal(music.currentTime, lines[12].time)
  music.seek(0)
  music.events.time()
  assert.equal(page.data.line, 0)
  page.onHide()
  assert.equal(music.playing, false)
  page.onShow()
  assert.equal(music.playing, true)
  page.toggleSound()
  assert.equal(saved.get('wedding_sound'), false)
  page.onHide()
  page.onShow()
  page.beginSwipe({ touches: [{ clientY: 300 }] })
  page.endSwipe({ changedTouches: [{ clientY: 100 }] })
  assert.equal(page.data.playing, false)
})

test('上滑播放，包内音频无法直接读取时使用本地文件重试', async t => {
  const { page, api } = invite(t)
  api.env = { USER_DATA_PATH: 'wxfile://usr' }
  api.getFileSystemManager = () => ({
    readFile: o => o.success({ data: Buffer.from('audio') }),
    writeFile: o => o.success(),
  })
  page.beginSwipe({ touches: [{ clientY: 430 }] })
  page.endSwipe({ changedTouches: [{ clientY: 92 }] })
  assert.equal(page.data.playing, true)
  await page.music.events.error({ errMsg: 'unsupported path' })
  assert.equal(page.music.src, 'wxfile://usr/wedding-wedding.mp3')
  assert.equal(page.data.playing, true)
})

test('按实测的收尾位置切换状态栏颜色与寄语', t => {
  const { page, api } = invite(t)
  page.createSelectorQuery = () => ({
    selectAll: () => ({ boundingClientRect() {} }),
    selectViewport: () => ({ scrollOffset() {} }),
    exec(fn) { fn([[{ id: 'closing', top: 1272, height: 738 }], { scrollTop: 844 }]) },
  })
  page.onReady()
  for (const [scrollTop, folded, color] of [[844, false, '#000000'], [1430, true, '#000000'],
    [2060, true, '#ffffff'], [2116, false, '#ffffff'], [0, false, '#ffffff']]) {
    page.onPageScroll({ scrollTop })
    assert.equal(page.data.folded, folded)
    assert.equal(api.frontColor, color)
  }
})

test('照片按可见区域进出，回滑可重新淡入，同一区域不重复渲染', t => {
  const { page } = invite(t)
  page.bounds = [{ id: 'promise', top: 1690, height: 352 }]
  const update = t.mock.method(page, 'setData')
  for (const [scrollTop, state] of [[0, 'outside'], [860, 'edge'], [960, 'inside'],
    [1930, 'edge'], [2050, 'outside'], [1930, 'edge'], [1670, 'inside']]) {
    page.onPageScroll({ scrollTop })
    assert.equal(page.data.scenes.promise, state)
  }
  const before = update.mock.callCount()
  for (let scrollTop = 1671; scrollTop < 1790; scrollTop++) page.onPageScroll({ scrollTop })
  assert.equal(update.mock.callCount(), before)
})

test('寄语按音频时间渐隐，跳转或重播后重新出现', t => {
  const { page } = invite(t)
  page.open()
  page.syncLine(lines[1].time - .29)
  assert.equal(page.data.lineEnding, true)
  page.syncLine(lines[1].time)
  assert.equal(page.data.lineEnding, false)
  page.music.duration = 58.5
  page.syncLine(58.18)
  assert.equal(page.data.lineEnding, true)
  page.syncLine(0)
  assert.equal(page.data.lineEnding, false)
})

test('编辑器和长页直接显示相同表单，不再跳转到单独的回执页', () => {
  for (const name of ['editor','invite']) {
    const file=path.join(__dirname,'../miniprogram/pages',name,name)
    assert.equal(require(file+'.json').usingComponents['rsvp-form'],'/components/rsvp-form/index')
    const markup=fs.readFileSync(file+'.wxml','utf8')
    assert.match(markup,/<rsvp-form /)
    assert.doesNotMatch(markup,/bindtap="(showReply|reply)"/)
    if(name==='invite'){
      assert.ok(markup.indexOf('id="promise"') < markup.indexOf('<rsvp-form '))
      assert.ok(markup.indexOf('<rsvp-form ') < markup.indexOf('id="closing"'))
    }
  }
  assert.ok(!require('../miniprogram/app.json').pages.includes('pages/reply/reply'))
})

test('演示模板在请帖封面标注虚构资料，真实请帖不显示', () => {
  const markup = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/invite/invite.wxml'), 'utf8')
  assert.match(markup, /<view wx:if="\{\{event\.original\}\}" class="demo-badge">示例模板 · 虚构资料<\/view>/)
  const styles = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/invite/invite.wxss'), 'utf8')
  assert.match(styles, /\.demo-badge\s*\{/)
})

test('回执试填可切换出席、修改人数，不跳转也不调用云端', async t=>{
  const {page,api,saved}=invite(t)
  assert.equal(page.data.previewReply,true)
  assert.equal(page.data.replyId,'')
  const cloudCall=t.mock.fn()
  api.cloud={callFunction:cloudCall}
  api.navigateTo=t.mock.fn()
  const form=require('./rsvp-fixture')({preview:true,shareId:'a'.repeat(32)})
  await form.load()
  form.inputName({detail:{value:'试填来宾'}})
  const tap=dataset=>({currentTarget:{dataset}})
  form.adjust(tap({step:1}))
  assert.equal(form.data.guests,2)
  form.choose(tap({value:0}))
  assert.equal(form.data.attending,0)
  await form.submit()
  await form.withdraw()
  assert.equal(form.data.stored,false)
  assert.equal(api.navigateTo.mock.callCount(),0)
  assert.equal(cloudCall.mock.callCount(),0)
  assert.equal(saved.size,0)
})

test('回执关闭时模板预览和公开示例均不提供回执入口', async t=>{
  const {page,api}=invite(t)
  global.getApp=()=>({globalData:{draft:{...page.data.event,date:'2027-05-20',rsvp:false}}})
  await page.onLoad({preview:'1'})
  delete global.getApp
  api.navigateTo=t.mock.fn()
  assert.equal(page.data.previewReply,false)
  await page.onLoad({sample:'1'})
  assert.equal(page.data.previewReply,false)
  assert.equal(api.navigateTo.mock.callCount(),0)
})

test('公开卡片和朋友圈携带同一随机后缀，预览不可分享，单页禁用回执', async t => {
  const { page, api, saved } = invite(t)
  assert.deepEqual(page.onShareAppMessage(),{title:'一纸鎏金',path:'/pages/home/home'})
  assert.equal(page.onShareTimeline().title,'一纸鎏金 · 示例喜帖')
  assert.equal(page.data.canReply,false)
  const id = 'a'.repeat(32)
  api.cloud = {callFunction: async request => {
    assert.deepEqual(request.data,{id,action:'view'})
    return {result:{ok:true,data:{...require('../cloudfunctions/wedding/seed/data'), photos:{glance:'https://example.org/img'}}}}
  }}
  await page.onLoad({id})
  assert.equal(page.onShareAppMessage().path,'/pages/invite/invite?id='+id)
  assert.equal(page.data.previewReply,false)
  assert.equal(page.onShareTimeline().query,'id='+id)
  assert.equal(page.data.canReply,true)
  assert.equal(page.data.replyId,id)
  api.getEnterOptionsSync = ()=>({scene:1154})
  await page.onLoad({id})
  assert.equal(page.data.canReply,false)
  assert.equal(page.data.previewReply,false)
  assert.equal(page.data.replyId,'')
  assert.equal(saved.size,0)
})

test('寄语时间点完整且有对应的本地音乐文件', () => {
  assert.ok(fs.statSync(path.join(__dirname, '../miniprogram', track.source)).size > 0)
  assert.equal(lines[0].time, 0)
  for (const [i, line] of lines.entries()) {
    assert.ok(line.time < 60 && line.text)
    assert.equal(lineAt(lines, line.time), i)
    assert.equal(lineAt(lines, line.time - .001), i - 1)
  }
  assert.deepEqual(parseLines('[00:01][00:02]良辰吉日'), [{ time: 1, text: '良辰吉日' }, { time: 2, text: '良辰吉日' }])
})
