const slots = [
  { key: 'cover', label: '封面', ratio: '竖图' },
  { key: 'glance', label: '拱窗与分享', ratio: '横图' },
  { key: 'together', label: '并肩', ratio: '竖图' },
  { key: 'hands', label: '牵手', ratio: '竖图' },
  { key: 'spring', label: '落款', ratio: '竖图' },
]
function blank() {
  return {
    name: '', bride: '', groom: '', date: '', lunar: '', venue: '', district: '', street: '',
    latitude: '', longitude: '', heading: '良辰有约', first: '我们要结婚啦。', second: '想请您来，和我们一起喝杯喜酒。',
    ending: '婚礼见', sign: '', share: '', music: true, rsvp: true, reverse: false, theme: 'wine', photos: {},
  }
}
const sample = {
  ...blank(), bride: '小满', groom: '知夏', date: '2027-05-20', venue: '花园小厅',
  street: '示例请帖 · 不对应实际宴会', rsvp: false,
}
function display(input) {
  const [year, month, day] = input.date.split('-').map(Number)
  const utc = Date.UTC(year, month - 1, day)
  const weekday = '星期' + '日一二三四五六'[new Date(utc).getUTCDay()]
  const names = input.reverse ? [input.groom, input.bride] : [input.bride, input.groom]
  const event = { ...input, year, month, day, weekday, left: names[0], right: names[1],
    latitude: Number(input.latitude), longitude: Number(input.longitude),
    mapped: !!(input.latitude && input.longitude), address: input.district + input.street,
    sign: input.sign || names.join('　') + '　敬邀', title: names.join('与') + '的婚礼',
    share: input.share || names.join('和') + '邀您来喝杯喜酒',
  }
  return {
    event, endChars: Array.from(input.ending), weddingDay: utc - 28800000,
    dateText: year + '年' + month + '月' + day + '日', coverDate: input.date.split('-').join(' . '),
  }
}
module.exports = { blank, slots, sample, display }
