let definition
global.Component = value => { definition = value }
require('../miniprogram/components/rsvp-form/index')
delete global.Component

module.exports = props => ({
  ...definition.methods,
  data: { ...definition.data, ...props },
  setData(patch, done) { Object.assign(this.data, patch); done?.() },
  triggerEvent() {},
})
