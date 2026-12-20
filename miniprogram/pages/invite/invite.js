const { track, forEvent, lineAt } = require('./score')
const { sample, display } = require('../../lib/content')
const { call } = require('../../lib/api')
const PAPER_SOUND = '/assets/paper.mp3'
const SOUND_KEY = 'wedding_sound'
const ONE_DAY = 86400000
const toast = message => wx.showToast({ title: message, icon: 'none' })

function read(key) {
  try { return wx.getStorageSync(key) } catch (e) { return null }
}

function save(key, value) {
  try { wx.setStorageSync(key, value) } catch (e) { /* 无法持久化时仅记住本次静音设置。 */ }
}

// 大图预览和部分机型的原生音频解码器需要用户目录内的文件。
function localFile(src) {
  return new Promise((resolve, reject) => {
    const fs = wx.getFileSystemManager()
    const filePath = wx.env.USER_DATA_PATH + '/wedding-' + src.split('/').pop()
    fs.readFile({
      filePath: src.slice(1),
      success: res => fs.writeFile({
        filePath, data: res.data, success: () => resolve(filePath), fail: reject,
      }),
      fail: reject,
    })
  })
}

// 优先直接播放包内 MP3。若当前播放器无法读取，只重试一次本地路径。
function audioSource(player, src, active, failed) {
  let triedFile = false
  player.onError(async err => {
    if (!active()) return
    if (triedFile) return failed(err)
    triedFile = true
    try {
      const file = await localFile(src)
      if (!active()) return
      player.src = file
      player.play()
    } catch (error) {
      if (active()) failed(error)
    }
  })
  player.src = src
}

function layout() {
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const status = info.statusBarHeight || 20
  const menu = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect()
  const menuTop = menu && menu.top > 0 ? menu.top : status + 5
  const menuHeight = (menu && menu.height) || 32
  const top = menuTop + menuHeight + 8
  const bottom = info.safeArea ? Math.max(0, info.screenHeight - info.safeArea.bottom) : 0
  const width = info.windowWidth
  const height = Math.max(info.windowHeight, width * 1.33)
  const unit = Math.min(width / 375, 1.4)
  // 月洞门的直径由照片里的双人站位决定，最终半径覆盖四角。
  const diameter = Math.min(height * 0.39, width * 0.78)
  const expansion = Math.sqrt(width * width + height * height) * 1.22 / diameter
  return {
    coverHeight: height,
    contrastAt: height - menuTop - menuHeight / 2,
    foldAt: height + 34 * unit,
    metrics: '--h:' + height + 'px;--top:' + top + 'px;--bottom:' + bottom +
      'px;--u:' + unit.toFixed(4) + 'px;--sound-y:' + (menuTop + menuHeight / 2 - 22) +
      'px;--diameter:' + diameter + 'px;--expand:' + expansion.toFixed(3) + ';',
  }
}

Page({
  data: {
    event: null, ready: false, error: '', single: false, demo: false,
    metrics: '',
    reading: false,
    folded: false,
    darkPaper: false,
    scenes: {},
    turning: false,
    leaving: false,
    sound: true,
    playing: false,
    musicPanel: false,
    captions: true,
    trackTitle: track.title,
    lines: [],
    line: -1,
    lineEnding: false,
    cue: [],
    days: null,
  },

  async onLoad(options = {}) {
    this.inviteId = ''
    const single = !!(wx.getEnterOptionsSync && wx.getEnterOptionsSync().scene === 1154)
    const back = typeof getCurrentPages === 'function' && getCurrentPages().length > 1
    this.setData(Object.assign(layout(), { sound: read(SOUND_KEY) !== false, single, back }))
    if (!single && wx.hideShareMenu) wx.hideShareMenu({ menus:['shareAppMessage','shareTimeline'] })
    try {
      let data
      if (options.id) {
        const response = await call('view',{id:options.id})
        data = response.data
        this.inviteId = options.id
      } else if (options.preview === '1') {
        const state = getApp().globalData
        data = state.draft
        delete state.draft
        if (!data) throw new Error('本次预览已结束，请返回编辑页')
      } else if (options.sample === '1') {
        data = sample
      } else throw new Error('请从新人分享的卡片打开喜帖')
      if (this.disposed) return
      const values = display(data)
      values.lines = forEvent(values.event)
      values.ready = true
      values.demo = data === sample
      values.canReply = !!this.inviteId && !single && data.rsvp
      values.previewReply = !this.inviteId && !single && !values.demo && data.rsvp
      values.replyId = values.canReply ? this.inviteId : ''
      this.setData(values, () => this.measureScenes())
      if (this.visible) this.updateDay()
      if (this.inviteId && !single && wx.showShareMenu) wx.showShareMenu({menus:['shareAppMessage','shareTimeline']})
    } catch (err) {
      if (!this.disposed) this.setData({ error:err.message || '无法打开请帖，请稍后重试' })
    }
  },

  onReady() {
    if (this.data.ready) this.measureScenes()
  },

  onResize() {
    this.setData(layout(), () => this.measureScenes())
  },

  // 回执内容改变高度时也要重测，保证落款动画和状态栏颜色跟随实际位置。
  measureScenes() {
    if (!this.createSelectorQuery || !this.data.ready || this.disposed) return
    const query = this.createSelectorQuery()
    query.selectAll('.scene').boundingClientRect()
    query.selectViewport().scrollOffset()
    query.exec(([sections, viewport]) => {
      if (!sections || !viewport || this.disposed) return
      this.bounds = sections.map(({ id, top, height }) => ({
        id, top: top + viewport.scrollTop, height,
      }))
      const closing = this.bounds.find(section => section.id === 'closing')
      if (closing) {
        this.redAt = closing.top - (this.data.coverHeight - this.data.contrastAt)
        this.farewellAt = closing.top - 28
      }
      this.onPageScroll(viewport)
    })
  },

  onPageScroll({ scrollTop }) {
    const { coverHeight, contrastAt, foldAt } = this.data
    const barCenter = coverHeight - contrastAt
    const reading = scrollTop >= contrastAt
    const darkPaper = scrollTop >= (this.redAt || Infinity)
    const folded = scrollTop > foldAt && scrollTop < (this.farewellAt || Infinity)
    const turning = scrollTop > coverHeight * .14
    const leaving = scrollTop > coverHeight * .58
    const changeBar = reading !== this.data.reading || darkPaper !== this.data.darkPaper
    const next = {}
    if (changeBar) Object.assign(next, { reading, darkPaper })
    if (folded !== this.data.folded) next.folded = folded
    if (turning !== this.data.turning) next.turning = turning
    if (leaving !== this.data.leaving) next.leaving = leaving

    // 每段仅在进出视口、越过边缘时切换状态。中间帧由 WXSS 补间。
    for (const { id, top, height } of this.bounds || []) {
      // 收尾照片上方是留红。等留红进入屏幕后，再让合影随人物出现。
      const enter = scrollTop + coverHeight - top - (id === 'portrait' ? .20 * height : 0)
      const remaining = Math.min(top + height - scrollTop - barCenter, enter)
      const state = remaining <= 0 ? 'outside' : remaining < Math.min(height * .19, 86) ? 'edge' : 'inside'
      if (state !== this.data.scenes[id]) {
        if (!next.scenes) next.scenes = Object.assign({}, this.data.scenes)
        next.scenes[id] = state
      }
    }
    if (Object.keys(next).length) this.setData(next)
    if (!changeBar || this.data.single) return
    const lightPaper = reading && !darkPaper
    wx.setNavigationBarColor({
      frontColor: lightPaper ? '#000000' : '#ffffff',
      backgroundColor: lightPaper ? '#f9f6ee' : '#55151b',
    })
  },

  onShow() {
    this.visible = true
    if (this.data.ready) this.updateDay()
    if (this.resumeMusic) {
      this.resumeMusic = false
      this.startMusic()
    }
  },

  updateDay() {
    clearTimeout(this.midnight)
    const { weddingDay } = this.data
    const now = Date.now()
    const days = Math.ceil((weddingDay - now) / ONE_DAY)
    const showReply = this.data.days !== null && this.data.days >= 0
    const crossedDeadline = this.data.canReply && showReply !== (days >= 0)
    this.setData({ days }, () => { if (crossedDeadline) this.measureScenes() })
    if (days >= 0) {
      const next = weddingDay - (days - 1) * ONE_DAY
      this.midnight = setTimeout(() => this.updateDay(), next - now + 200)
    }
  },

  onHide() {
    this.visible = false
    clearTimeout(this.midnight)
    if (this.paperSound) this.paperSound.stop()
    if (this.music && this.wantsMusic) {
      this.resumeMusic = true
      this.music.pause()
    }
  },

  onUnload() {
    this.onHide()
    clearTimeout(this.opening)
    this.disposed = true
    if (this.music) this.music.destroy()
    if (this.paperSound) this.paperSound.destroy()
  },

  playPaper() {
    if (!this.visible || !this.data.sound || !this.data.event.music || !wx.createInnerAudioContext) return
    try {
      if (!this.paperSound) {
        const clip = wx.createInnerAudioContext()
        clip.obeyMuteSwitch = true
        clip.volume = 0.46
        this.paperSound = clip
        audioSource(clip, PAPER_SOUND,
          () => !this.disposed && this.visible && this.data.sound,
          err => console.warn('音效未播放', err.errMsg || err.message))
      } else {
        this.paperSound.stop()
      }
      this.paperSound.play()
    } catch (err) {
      console.warn('音效不可用', err)
    }
  },

  // 只在乐句进入尾声和换句时更新文字，不用定时器猜测播放进度。
  syncLine(seconds) {
    if (this.disposed) return
    const { lines } = this.data
    const line = lineAt(lines, seconds)
    const next = lines[line + 1]
    const end = next ? next.time : this.music && this.music.duration
    const lineEnding = end > 0 && end - seconds <= .43
    if (line !== this.data.line) {
      this.setData({ line, lineEnding, cue: line >= 0 && lines[line].text ? [lines[line]] : [] })
    } else if (this.data.lineEnding !== lineEnding) {
      this.setData({ lineEnding })
    }
  },

  startMusic() {
    if (!this.visible || !this.data.sound || !this.data.event.music || !wx.createInnerAudioContext) return
    this.wantsMusic = true
    if (!this.music) {
      const music = wx.createInnerAudioContext()
      this.music = music
      music.loop = true
      music.obeyMuteSwitch = true
      music.volume = 0.42
      music.onPlay(() => {
        if (!this.visible || !this.wantsMusic) return music.pause()
        this.syncLine(music.currentTime || 0)
        this.setData({ playing: true })
      })
      music.onTimeUpdate(() => {
        if (this.visible && this.wantsMusic) this.syncLine(music.currentTime || 0)
      })
      music.onPause(() => {
        if (!this.disposed) this.setData({ playing: false })
      })
      const active = () => !this.disposed && this.visible && this.wantsMusic && this.music === music
      audioSource(music, track.source, active, err => {
        this.wantsMusic = false
        this.setData({ playing: false })
        console.warn('音乐播放失败', err.errMsg || err.message)
        if (this.visible) toast('音乐暂时无法播放，请点左上角重试')
        music.destroy()
        this.music = null
      })
    }
    this.music.play()
  },

  toggleSound() {
    const sound = !this.wantsMusic
    this.wantsMusic = sound
    this.setData({ sound })
    save(SOUND_KEY, sound)
    if (sound) {
      this.startMusic()
    } else {
      if (this.music) this.music.pause()
      if (this.paperSound) this.paperSound.stop()
    }
  },

  showMusic() { this.setData({ musicPanel: true }) },
  closeMusic() { this.setData({ musicPanel: false }) },
  toggleCaptions() {
    this.setData({ captions: !this.data.captions, musicPanel: false })
  },
  seekLine(e) {
    const cue = this.data.lines[e.currentTarget.dataset.index]
    if (!cue || !this.music) return
    this.music.seek(cue.time)
    this.syncLine(cue.time)
    if (!this.wantsMusic) this.toggleSound()
  },

  open() {
    if (this.opening) return
    this.opening = setTimeout(() => { this.opening = null }, 1050)
    this.playPaper()
    if (!this.wantsMusic) this.startMusic()
    wx.pageScrollTo({ scrollTop: this.data.coverHeight, duration: 1050 })
  },

  beginSwipe(e) { this.startY = e.touches[0].clientY },
  endSwipe(e) {
    if (this.startY - e.changedTouches[0].clientY > 32 && !this.wantsMusic) this.startMusic()
    this.startY = null
  },
  noop() {},

  top() { wx.pageScrollTo({ scrollTop: 0, duration: 800 }) },

  async preview(e) {
    if (this.preparing || this.data.demo || !e.currentTarget.dataset.src || this.data.single) return
    this.preparing = true
    const src = e.currentTarget.dataset.src
    const failed = () => toast('暂时无法放大，请稍后重试')
    try {
      const url = src.startsWith('/assets/') ? await localFile(src) : src
      if (this.visible) wx.previewImage({ current: url, urls: [url], fail: failed })
    } catch (err) {
      console.warn('无法生成预览', err.errMsg || err.message)
      if (this.visible) failed()
    } finally {
      this.preparing = false
    }
  },

  back() {
    if (this.data.back) wx.navigateBack()
    else wx.reLaunch({url:'/pages/home/home'})
  },
  navigate() {
    const { latitude, longitude, venue, address, mapped } = this.data.event
    if (!mapped) return this.copyAddress()
    wx.openLocation({
      latitude, longitude, name: venue,
      address,
      scale: 18,
      fail: err => {
        if (/cancel/.test(err.errMsg || '')) return
        wx.showModal({
          title: '请在地图中搜索' + venue,
          content: address,
          confirmText: '复制地址',
          success: res => { if (res.confirm) this.copyAddress() },
        })
      },
    })
  },
  copyAddress() {
    const { venue, address } = this.data.event
    wx.setClipboardData({
      data: venue + '（' + address + '）',
      success: () => toast('已复制婚宴地址'),
      fail: () => toast('未能复制，可长按地址选择文字'),
    })
  },
  calendar() {
    if (!wx.addPhoneCalendar) return toast('当前版本无法添加日历，请截图保存')
    // 仅有日期，使用设备当地的全天事件，不设置半夜响铃的提醒。
    const { dateText, event } = this.data
    const { year, month, day, title, venue, address } = event
    const start = new Date(year, month - 1, day)
    wx.addPhoneCalendar({
      title, location: venue + ' · ' + address, allDay: true,
      startTime: Math.floor(start.getTime() / 1000),
      alarm: false,
      description: dateText + (event.lunar ? '，'+event.lunar : '') + '。诚邀您来喝杯喜酒！',
      success: () => toast('已加入日历'),
      fail: err => {
        if (!/cancel/.test(err.errMsg || '')) toast('未能添加日历，请检查日历权限或截图保存')
      },
    })
  },

  onShareAppMessage() {
    if (!this.inviteId) return { title:'一纸鎏金', path:'/pages/home/home' }
    const { share, photos } = this.data.event
    return { title:share, path:'/pages/invite/invite?id='+this.inviteId, imageUrl:photos.glance || photos.cover || '/assets/title.png' }
  },
  onShareTimeline() {
    if (!this.inviteId) return { title:'一纸鎏金 · 示例喜帖', query:'sample=1' }
    const { share, photos } = this.data.event
    return { title:share, query:'id='+this.inviteId, imageUrl:photos.glance || photos.cover || '/assets/title.png' }
  },
})
