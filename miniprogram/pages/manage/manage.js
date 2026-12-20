const { call, task, notify, confirm, go, roleName, states } = require('../../lib/api')
Page({
  data:{ busy:false, item:null, roleName, states, error:'', ticket:null, replies:[] },
  onLoad({id}) { this.id=id },
  onShow() { this.load() },
  onUnload() { this.disposed=true },
  async load() {
    this.setData({error:''})
    try {
      const { item, replies } = await call('manage',{id:this.id})
      const present = replies.filter(x=>x.attending)
      const count = present.reduce((sum,r)=>sum+r.guests,0)
      const ticket = this.data.ticket
      const valid = ticket && item.slots && item.slots.some(s=>s.role===ticket.role && s.status==='issued')
      this.setData({item,replies,count,present:present.length,ticket:valid ? ticket : null})
    } catch (e) { this.setData({error:e.message,item:null,replies:[],ticket:null}) }
  },
  open() { if (this.data.item.shareId) go('invite','?id='+this.data.item.shareId) },
  edit() { go('editor','?kind=invite&id='+this.id) },
  publish() {
    task(this,async()=>{
      const {published, version}=this.data.item
      const message = published ? '暂停期间，亲友无法通过原卡片打开请帖，恢复后原链接继续有效。' :
        '收到卡片的人都能看到照片、日期和地址。请先确认新人已同意分享，且信息无误。'
      if (!await confirm(published?'暂停分享':'开放这份请帖',message)) return
      await call('publish',{id:this.id,enabled:!published,version})
      await this.load()
    })
  },
  issue(e) {
    const { role, ref }=e.currentTarget.dataset
    task(this,async()=>{
      if (!await confirm(roleName[role]+'专属绑定码','旧码立即失效，新码有效期 24 小时。请只发给本人。','生成')) return
      const {code}=await call('issue',{id:this.id,role,ref})
      this.setData({ticket:{role,code,formatted:code.match(/.{4}/g).join('-')}})
      await this.load()
    })
  },
  copy() { wx.setClipboardData({data:this.data.ticket.formatted}) },
  closeCode() { this.setData({ticket:null}) },
  qr() {
    task(this,async()=>{
      const { role, code } = this.data.ticket
      const { image } = await call('qr',{id:this.id,role,code})
      this.setData({'ticket.image':'data:image/jpeg;base64,'+image})
    })
  },
  approve(e) {
    const {role,ref}=e.currentTarget.dataset
    wx.showModal({title:'确认'+roleName[role]+'本人',editable:true,placeholderText:'输入本人私发的 6 位核对号',confirmText:'批准绑定',
      success:res=>{
        if (!res.confirm) return
        const pin=(res.content||'').trim()
        if (!/^\d{6}$/.test(pin)) return notify('请填写六位核对号')
        task(this,async()=>{await call('approve',{id:this.id,role,ref,pin});await this.load()})
      }
    })
  },
  clear(e) {
    const {role,ref,label}=e.currentTarget.dataset
    task(this,async()=>{
      if (!await confirm(label+' · '+roleName[role],'该位置将恢复为未绑定，下一次申请需要重新发码。')) return
      await call('clear',{id:this.id,role,ref})
      await this.load()
    })
  },
  removeReply(e) {
    const reply = this.data.replies[e.currentTarget.dataset.index]
    task(this,async()=>{
      if (!await confirm('删除这份回执','确定删除「'+reply.name+'」的回执吗？删除后无法找回。','删除')) return
      await call('deleteReply',{id:this.id,key:reply.key,updated:reply.updated})
      await this.load()
    })
  },
  leave() {
    task(this,async()=>{
      if (!await confirm('解除我的绑定','将失去本场婚礼的回执查看权限，重新绑定需要管理员再次确认。','解除')) return
      await call('leave',{id:this.id})
      wx.navigateBack()
    })
  },
})
