const { call, confirm, notify, task, go, roleName, states } = require('../../lib/api')
Page({
  data: { busy:false, loaded:false, admin:false, code:'', bind:false, roleName, states, items:[], list:[], tab:'invite' },
  onLoad(options) {
    const code = /^[a-z2-9]{16}$/i.test(options.scene || '') ? options.scene.toUpperCase() : ''
    this.setData({ bind: !!(code || options.bind), code })
  },
  onShow() {
    if (wx.hideShareMenu) wx.hideShareMenu({ menus:['shareAppMessage','shareTimeline'] })
    if (!this.data.bind) this.load()
  },
  onUnload() { this.disposed = true },
  async load() {
    this.setData({ error:'' })
    try {
      const { admin, items, account } = await call('desk')
      if (this.disposed) return
      const pending = items.reduce((n,row) => n + (row.slots || []).filter(s => s.status === 'pending').length,0)
      const tab = !admin ? 'invite' : !this.data.loaded && !items.some(x => x.kind === 'invite') ? 'template' : this.data.tab
      this.setData({ admin, items, account, pending, loaded:true })
      this.filter(tab)
    } catch (err) { this.setData({ error:err.message, loaded:false, items:[], list:[] }) }
  },
  filter(tab) {
    const list = this.data.items.filter(row => tab === 'pending'
      ? row.slots && row.slots.some(s => s.status === 'pending') : row.kind === tab)
    this.setData({ tab, list })
  },
  switchTab(e) { this.filter(e.currentTarget.dataset.tab) },
  toggleBind() {
    const bind = !this.data.bind
    this.setData({ bind, code:'' })
    if (!bind) this.load()
  },
  input(e) { this.setData({ code:e.detail.value.toUpperCase() }) },
  apply() {
    task(this, async () => {
      const code = this.data.code.replace(/[\s-]/g,'')
      if (!/^[A-Z2-9]{16}$/.test(code)) return notify('请填写 16 位绑定码')
      if (!await confirm('申请绑定当前微信', '提交后会使用当前微信在本小程序内的身份标识。请确认本码由管理员私发给你本人，每份码仅可申请一次。', '申请绑定')) return
      const { pin, role } = await call('apply',{ code })
      this.setData({ bind:false, code:'', tab:'invite' })
      wx.showModal({ title:roleName[role] + ' · 等待确认', showCancel:false,
        content:'你的核对号为 ' + pin + '。请从与管理员的原有私聊发送此号码，24 小时内由管理员核实后生效。' })
      await this.load()
    })
  },
  copyId() { wx.setClipboardData({ data:this.data.account }) },
  newTemplate() { go('editor','?kind=template') },
  seed() {
    task(this,async () => {
      if (!await confirm('导入示例请帖', '将五张演示插画和虚构的婚宴资料导入私有模板。生成请帖并开放分享后，亲友才能查看。','导入')) return
      const {id} = await call('seed')
      go('editor','?kind=template&id=' + id)
    })
  },
  select(e) {
    const row = this.data.list[e.currentTarget.dataset.index]
    if (row.kind === 'template') return go('editor', '?kind=template&id='+row.id)
    if (!this.data.admin && row.status === 'pending') return this.cancel(row)
    go('manage','?id='+row.id)
  },
  async cancel(row) {
    if (!await confirm('撤回申请', '撤回后，如需重新申请请联系管理员生成新码。','撤回')) return
    task(this,async()=>{await call('leave',{id:row.id});await this.load()})
  },
  generate(e) { go('editor','?kind=invite&source='+e.currentTarget.dataset.id) },
})
