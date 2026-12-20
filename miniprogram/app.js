App({
  globalData: {
    // 填写你的微信云开发 / CloudBase 环境 ID；留空时使用当前小程序默认的云开发环境。
    env: '',
  },
  onLaunch() {
    const env = this.globalData.env
    if (wx.cloud) wx.cloud.init(env ? { env } : {})
  },
})
