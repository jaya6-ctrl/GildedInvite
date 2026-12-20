async function call(action, params = {}) {
  if (!wx.cloud) throw new Error('当前微信版本不支持云开发')
  let res
  try {
    res = await wx.cloud.callFunction({ name: 'wedding', data: { ...params, action } })
  } catch (error) {
    throw new Error('暂时连不上喜帖服务，请稍后再试')
  }
  if (!res.result || !res.result.ok) throw new Error(res.result && res.result.message || '操作未完成')
  return res.result
}

function notify(message) {
  wx.showToast({ title: message, icon: 'none', duration: 2300 })
}
function confirm(title, content, confirmText = '确认') {
  return new Promise(resolve => wx.showModal({
    title, content, confirmText, confirmColor: '#842128',
    success: result => resolve(result.confirm), fail: () => resolve(false),
  }))
}
// 阻止连续点按引起的重复写入。
async function task(page, fn) {
  if (page.data.busy) return
  page.setData({ busy: true })
  try { await fn() } catch (error) { notify(error.message || '操作未完成，请重试') }
  finally { if (!page.disposed) page.setData({ busy: false }) }
}

const roleName = { bride: '新娘', groom: '新郎' }
const states = { issued: '已发码', pending: '待确认', approved: '已绑定', empty: '未绑定' }
function go(page, query = '') {
  wx.navigateTo({
    url: '/pages/' + page + '/' + page + query,
    fail(error) {
      const reason = String(error && error.errMsg || '')
      console.warn('页面跳转失败', page, reason.split('?')[0])
      if (/page .*not found/i.test(reason) && wx.getAccountInfoSync &&
          wx.getAccountInfoSync().miniProgram.envVersion === 'develop') {
        wx.showModal({
          title: '预览包缺少页面',
          content: '请在微信开发者工具中切换到「普通编译」，重新编译后再扫码预览。',
          showCancel: false,
        })
        return
      }
      notify('页面未能打开，请重新进入小程序后再试')
    },
  })
}
module.exports = { call, confirm, notify, task, go, roleName, states }
