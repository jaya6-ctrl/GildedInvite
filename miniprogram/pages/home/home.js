const { go, confirm } = require('../../lib/api')
Page({
  example() { go('invite', '?sample=1') },
  desk() { this.enter(false) },
  bind() { this.enter(true) },
  async enter(bind) {
    const ok = await confirm('我的婚礼', '查询与绑定需要使用本小程序内的微信身份标识。只有通过管理员核对的新人可以管理对应婚礼，可随时解除绑定。', '继续')
    if (ok) go('studio', bind ? '?bind=1' : '')
  },
  privacy() {
    wx.showModal({ title: '使用与隐私说明', showCancel: false,
      content: '亲友请从收到的分享卡片直接查看请帖。转发后，收到卡片的人也能查看婚礼信息。\n\n新人主动绑定后，管理员会核实身份。赴宴回执自愿填写，称呼、出席意向和人数仅供本场新人及管理员安排席位。可重新提交修改、主动撤回，或联系邀请人删除。\n\n浏览示例无需绑定。静音偏好仅存在本机。' })
  },
})
