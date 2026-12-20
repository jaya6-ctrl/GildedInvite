// 门德尔松《婚礼进行曲》主题。按钢琴和大提琴版的乐句标记请帖寄语。
// 歌词为通用的虚构文案，不含真实姓名、地名或具体婚期；如更换音源请同步调整时间点。
const track = {
  title: '门德尔松 · 婚礼进行曲',
  source: '/assets/wedding.mp3',
  text: `[00:00.00]在这个温柔的日子
[00:03.48]我们把两个名字
[00:06.82]写在同一张喜帖上
[00:10.15]两个人，一家人
[00:13.48]往后，春夏秋冬
[00:16.82]都有人一起过了
[00:20.15]提笔写这封请帖
[00:23.48]就想起您的笑脸
[00:26.82]想和您坐在一桌
[00:30.15]聊聊从前，说说以后
[00:33.48]也想借这一杯喜酒
[00:36.82]谢谢您一路的陪伴
[00:40.15]往后的日子
[00:43.48]也常来家里坐坐
[00:46.82]这一回，在花开的地方
[00:50.15]我们等您来
[00:53.48]当面道一声
[00:54.73]谢谢您`,
}

function parseLines(lrc) {
  const offset = /\[offset:([+-]?\d+)\]/i.exec(lrc)
  const shift = offset ? Number(offset[1]) / 1000 : 0
  const result = []
  lrc.split(/\r?\n/).forEach(line => {
    const stamp = /\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g
    const text = line.replace(stamp, '').trim()
    let match
    while ((match = stamp.exec(line))) {
      const time = Math.max(0, Number(match[1]) * 60 + Number(match[2]) - shift)
      result.push({ time, text })
    }
  })
  return result.sort((a, b) => a.time - b.time)
}

function lineAt(lines, seconds) {
  let start = 0
  let end = lines.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (lines[middle].time <= seconds) start = middle + 1
    else end = middle
  }
  return start - 1
}

function forEvent(event) {
  const lines = parseLines(track.text)
  const phrases = event.original ? {} : {
    0: '在这个好日子', 14: '这一回，换我们做东', 16: '一起举杯', 17: '见证幸福',
  }
  phrases[3] = event.left + '与' + event.right
  return lines.map((item, i) => ({ ...item, text: phrases[i] || item.text }))
}
module.exports = { track, lines: parseLines(track.text), lineAt, parseLines, forEvent }
