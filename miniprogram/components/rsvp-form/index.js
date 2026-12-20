const { call, confirm, notify, task } = require('../../lib/api')

Component({
  properties: {
    shareId: String,
    preview: { type: Boolean, value: true },
    theme: String,
  },
  data: {
    loaded: false, busy: false, error: '', open: false,
    name: '', attending: 1, guests: 1, stored: false, message: '',
  },
  lifetimes: {
    attached() { this.load() },
    ready() { this.triggerEvent('layoutchange') },
    detached() { this.disposed = true },
  },
  methods: {
    renderForm(patch) {
      if (this.disposed) return
      this.setData(patch, () => {
        if (!this.disposed) this.triggerEvent('layoutchange')
      })
    },
    async load() {
      if (this.data.preview) {
        this.renderForm({ loaded: true, open: true })
        return
      }
      const id = this.data.shareId
      if (!id) return
      this.renderForm({ error: '' })
      try {
        const { reply, open } = await call('myReply', { id })
        this.renderForm({
          loaded: true, open, stored: !!reply,
          name: reply ? reply.name : '',
          attending: reply ? reply.attending : 1,
          guests: reply && reply.guests || 1,
        })
      } catch (e) {
        this.renderForm({ error: e.message })
      }
    },
    inputName(e) {
      if (this.data.message) this.renderForm({ name: e.detail.value, message: '' })
      else this.setData({ name: e.detail.value })
    },
    choose(e) {
      const attending = Number(e.currentTarget.dataset.value)
      if (attending !== this.data.attending) this.renderForm({ attending, message: '' })
    },
    adjust(e) {
      const guests = Math.max(1, Math.min(8, this.data.guests + Number(e.currentTarget.dataset.step)))
      this.renderForm({ guests, message: '' })
    },
    submit() {
      const { open, preview, shareId, name, attending, guests } = this.data
      if (!open || !this.data.loaded || this.data.busy) return
      if (!name.trim()) return notify('请留下您的称呼')
      if (preview) return notify('试填完成，未提交或保存')
      if (!shareId) return
      return task(this, async () => {
        await call('rsvp', { id: shareId, name: name.trim(), attending, guests: attending ? guests : 0 })
        this.renderForm({
          name: name.trim(), stored: true,
          message: attending ? '已记下 ' + guests + ' 位，期待相见。' : '已收到您的回执，谢谢您的祝福。',
        })
      })
    },
    withdraw() {
      const { preview, shareId, stored } = this.data
      if (preview || !shareId || !stored) return
      return task(this, async () => {
        if (!await confirm('撤回回执', '将删除您的称呼和赴宴信息。开放期间可以重新提交。', '撤回')) return
        await call('withdraw', { id: shareId })
        this.renderForm({ stored: false, name: '', attending: 1, guests: 1, message: '已撤回您的回执。' })
      })
    },
  },
})
