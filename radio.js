const el = id => document.getElementById(id)
const weatherNames = {Clear:'晴天', Rainy:'雨天', Snowy:'雪天'}
const variants = {Clear:'Sunny', Rainy:'Rainy', Snowy:'Snowy'}
const catalogue = 'alexislours/ACNHAPI'
const revision = '6df0d7318a97ab8d0e4a5646bff57180fde1eec5'
const roots = [
  'https://raw.githubusercontent.com/' + catalogue + '/' + revision,
  'https://cdn.jsdelivr.net/gh/' + catalogue + '@' + revision
]
function stored(key) {
  try { return localStorage.getItem(key) } catch { return null }
}
function save(key,value) {
  try { localStorage.setItem(key,value) } catch {}
}
const pad = n => String(n).padStart(2,'0')
let weather = stored('islandWeather')
if (!Object.hasOwn(variants,weather)) weather = 'Clear'
const volume = el('volume')
let savedVolume = Number(stored('islandVolume') ?? 100)
volume.value = Number.isFinite(savedVolume) ? Math.max(0,Math.min(300,savedVolume)) : 100
let context, master, normalizer, source, request
let key = '', path = '', wanted = false, generation = 0
let cached = null, offset = 0, started = 0
function updateVolume() {
  el('level').textContent = volume.value + '%'
  if (master) master.gain.setTargetAtTime(Number(volume.value)/100,context.currentTime,0.025)
}
volume.oninput = () => { updateVolume(); save('islandVolume',volume.value) }
updateVolume()
function setupAudio() {
  if (context) return
  const Audio = window.AudioContext || window.webkitAudioContext
  context = new Audio()
  master = context.createGain()
  normalizer = context.createGain()
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -3
  limiter.knee.value = 3
  limiter.ratio.value = 20
  limiter.attack.value = 0.003
  limiter.release.value = 0.12
  normalizer.connect(master).connect(limiter).connect(context.destination)
  updateVolume()
}
// Estimate the average power of active passages without counting long quiet tails.
function trackGain(buffer) {
  const windowSize = Math.max(1,Math.round(buffer.sampleRate*0.4))
  const powers = new Float64Array(Math.ceil(buffer.length/windowSize))
  for (let c=0;c<buffer.numberOfChannels;c++) {
    const data = buffer.getChannelData(c)
    for (let block=0;block<powers.length;block++) {
      const start = block*windowSize, end = Math.min(start+windowSize,data.length)
      let sum = 0, count = 0
      for (let i=start;i<end;i+=4) { sum += data[i]*data[i]; count++ }
      powers[block] += sum/(count*buffer.numberOfChannels)
    }
  }
  const mean = powers.reduce((sum,p)=>sum+p,0)/powers.length
  const active = powers.filter(p=>p>Math.max(1e-7,mean*0.1))
  if (!active.length) return 1
  const rms = Math.sqrt(active.reduce((sum,p)=>sum+p,0)/active.length)
  return Math.min(12,0.15/rms)
}
function stop(keepPosition) {
  generation++
  request?.abort()
  request = null
  if (source) {
    offset = keepPosition ? (offset+context.currentTime-started)%source.buffer.duration : 0
    source.stop()
    source.disconnect()
    source = null
  } else if (!keepPosition) offset = 0
}
function controls(status) {
  el('play').textContent = wanted ? 'Ⅱ　暂停收听' : '▶　开始收听'
  el('status').textContent = status
}
async function play() {
  const version = ++generation
  controls('正在加载当前曲目…')
  try {
    setupAudio()
    await context.resume()
    if (version!==generation) return
    if (cached?.key!==key) {
      let decoded
      for (const root of roots) {
        const controller = new AbortController()
        request = controller
        const timer = setTimeout(()=>controller.abort(),16000)
        try {
          const response = await fetch(root+path,{signal:controller.signal})
          if (!response.ok) throw Error('audio')
          decoded = await context.decodeAudioData(await response.arrayBuffer())
          break
        } catch (err) {
          if (version!==generation) return
          if (root===roots[roots.length-1]) throw err
        } finally { clearTimeout(timer) }
      }
      if (version!==generation) return
      cached = {key,buffer:decoded,gain:trackGain(decoded)}
    }
    normalizer.gain.value = cached.gain
    source = context.createBufferSource()
    source.buffer = cached.buffer
    source.loop = true
    source.connect(normalizer)
    started = context.currentTime
    source.start(0,offset)
    controls('正在收听 · 已均衡音量')
  } catch {
    if (version!==generation) return
    stop(false)
    wanted = false
    controls('音频加载失败，点击「开始收听」重试。')
  }
}
function sync() {
  const now = new Date(), hour = now.getHours()
  el('time').textContent = pad(hour)+':'+pad(now.getMinutes())
  el('date').textContent = now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})
  const selected = pad(hour)+'_'+variants[weather]
  if (selected===key) return
  stop(false)
  key = selected
  path = '/music/hourly/BGM_24Hour_'+key+'.mp3'
  el('song').textContent = pad(hour)+':00 · '+weatherNames[weather]
  el('next').textContent = '下一首　'+pad((hour+1)%24)+':00 · '+weatherNames[weather]
  document.querySelectorAll('[data-w]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.w===weather))
  paint(hour,weather)
  if (wanted) play()
}
document.querySelectorAll('[data-w]').forEach(button=>button.onclick=()=>{
  weather = button.dataset.w
  save('islandWeather',weather)
  sync()
})
el('play').onclick = () => {
  sync()
  wanted = !wanted
  if (wanted) play()
  else { stop(true); controls('已暂停') }
}
sync()
setInterval(sync,500)
window.addEventListener('pageshow',sync)
document.addEventListener('visibilitychange',sync)
