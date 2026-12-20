const { call, task, notify, confirm } = require('../../lib/api')
const { slots, blank } = require('../../lib/content')

function readImage(path) {
  return new Promise((resolve,reject) => wx.getFileSystemManager().readFile({
    filePath: path, encoding: 'base64', success: r => resolve(r.data), fail:reject,
  }))
}
async function compressed(path) {
  let data = await readImage(path)
  for (const quality of [76, 50, 30]) {
    if (data.length < 1228800) break
    const res = await wx.compressImage({ src:path, quality })
    data = await readImage(res.tempFilePath)
  }
  if (data.length >= 1228800) throw new Error('请先缩小照片至 900 KB 内')
  return data
}
Page({
  data: {
    slots, form:blank(), urls:{}, loaded:false, busy:false, tab:0,
    tabs:['婚宴','文字','照片'], upper:[
      ['name','名称',36,'仅用于后台区分'],
      ['bride','新娘',8,'姓名'],['groom','新郎',8,'姓名']
    ],
    location:[
      ['lunar','农历',18,'选填'],['venue','宴会地点',30,'酒店或宴会厅名称'],
      ['district','地区',36,'省市区县'],['street','详细地址',64,'街道、门牌号和楼层'],
      ['latitude','纬度',16,'选填'],['longitude','经度',16,'选填']
    ],
    writing:[
      ['heading','竖排题字',4,'良辰有约'],['first','邀请正文',46,'邀请语第一行'],
      ['second','第二行',46,'选填'],['ending','结尾题字',5,'婚礼见'],
      ['sign','落款',26,'留空使用新人姓名'],['share','分享标题',48,'留空自动生成']
    ],
  },
  async onLoad(options) {
    const { id = '', source = '' } = options
    const template = options.kind === 'template'
    this.setData({ id, source, template })
    wx.setNavigationBarTitle({title: (id ? '编辑' : template ? '新建' : '生成') + (template ? '模板' : '请帖')})
    try {
      if (!id && !source) {
        if (!(await call('desk')).admin) throw new Error('仅管理员可以编辑模板')
      } else {
        const result = await call('edit',{ id:id || source, kind:!id || template ? 'template':'invite' })
        if (result.published) throw new Error('请先暂停分享再编辑')
        this.version = result.version
        const form = result.data
        if (!id) form.name = form.bride && form.groom ? form.bride + '与' + form.groom : ''
        this.setData({ form, urls:result.urls })
      }
      this.setData({loaded:true})
    } catch (err) { this.setData({error:err.message}) }
  },
  onUnload() { this.disposed = true },
  tab(e) { this.setData({tab:Number(e.currentTarget.dataset.index)}) },
  change(e) {
    const key = e.currentTarget.dataset.key
    const value = e.detail.value
    const patch = { ['form.' + key]:value }
    if (this.data.form[key] !== value) {
      if (['venue','district','street'].includes(key)) {
        patch['form.latitude']=''
        patch['form.longitude']=''
      }
      if (key === 'date') patch['form.lunar']=''
      if (key === 'date') patch['form.share']=''
      if (['bride','groom'].includes(key)) {
        patch['form.sign']=''
        patch['form.share']=''
      }
      if (['bride','groom','date','venue','district','street'].includes(key)) patch['form.original']=false
    }
    this.setData(patch)
  },
  theme(e) { this.setData({'form.theme':e.currentTarget.dataset.value}) },
  async resetPeople() {
    if (!await confirm('换一对新人','清空这份草稿的姓名、照片、日期、落款与分享标题，保留主题、正文和地址。原模板不受影响。','清空')) return
    const form = { ...this.data.form, name:'', bride:'', groom:'', date:'', lunar:'', sign:'', share:'',
      photos:{}, original:false, reverse:false }
    this.setData({ form, urls:{}, tab:0 })
  },
  removePhoto(e) {
    const key=e.currentTarget.dataset.key
    this.setData({ ['form.photos.'+key]:'', ['urls.'+key]:'', ...(['cover','glance','spring'].includes(key) ? {'form.original':false} : {}) })
  },
  pick(e) {
    const key = e.currentTarget.dataset.key
    task(this,async()=>{
      let selected
      try {
        selected = await wx.chooseImage({ count:1, sizeType:['compressed'], sourceType:['album'] })
      } catch (err) {
        if (/cancel/.test(err.errMsg || '')) return
        throw new Error('未能选择照片，请检查相册权限')
      }
      const local = selected.tempFilePaths[0]
      const base64 = await compressed(local)
      const { photoId } = await call('photo',{ base64 })
      this.setData({ ['form.photos.'+key]:photoId, ['urls.'+key]:local, ...(['cover','glance','spring'].includes(key) ? {'form.original':false} : {}) })
      notify('照片已上传，保存后生效')
    })
  },
  check(complete) {
    const { form } = this.data
    if (!form.name.trim()) { this.setData({tab:0}); return notify('请填写后台名称') }
    if (!complete) return true
    if (['bride','groom','date','venue','street'].some(k=>!form[k].trim())) {
      this.setData({tab:0}); return notify('请补全姓名、婚期、地点与详细地址')
    }
    if ((form.latitude || form.longitude) && !(form.latitude.trim() && form.longitude.trim())) {
      this.setData({tab:0}); return notify('请同时填写经纬度，或全部留空')
    }
    if (['heading','first','ending'].some(k=>!form[k].trim())) {
      this.setData({tab:1}); return notify('请补全题字、正文与结尾')
    }
    return true
  },
  preview() {
    if (!this.check(true)) return
    getApp().globalData.draft = { ...this.data.form, photos:{...this.data.urls} }
    wx.navigateTo({ url:'/pages/invite/invite?preview=1' })
  },
  save() {
    task(this,async()=>{
      const { template, form, id, source } = this.data
      if (!this.check(!template)) return
      if (source && !await confirm('确认生成独立请帖','请核对两人姓名、日期、地点、文字和所用照片。生成后仅管理员可编辑，绑定与回执单独保存。','生成')) return
      const saved = await call('save',{kind:template?'template':'invite', data:form,id,source,version:this.version || 0})
      this.version = saved.version
      if (!id && !template) wx.redirectTo({ url:'/pages/manage/manage?id='+saved.id })
      else wx.navigateBack()
    })
  },
})
