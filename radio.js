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
let context, master, current
let key = '', wanted = false, generation = 0, offset = 0
let retryAfter = 0, preloadAfter = 0
const voices = new Set()
const loads = new Map()
const transitionTime = 1.4
const transitionGap = 0.9
const loopGap = 0.45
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

  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -3
  limiter.knee.value = 3
  limiter.ratio.value = 20
  limiter.attack.value = 0.003
  limiter.release.value = 0.12
  master.connect(limiter).connect(context.destination)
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
// Bake gentle edges and a short rest into the loop so background tabs keep accurate timing.
function prepareLoop(buffer) {
  const rate = buffer.sampleRate
  const channels = Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c))
  const block = Math.max(1,Math.floor(rate*0.02))
  let first = 0, end = buffer.length
  function quiet(start, limit) {
    for (const samples of channels) {
      for (let i=start;i<limit;i+=4) if (Math.abs(samples[i])>0.006) return false
    }
    return true
  }
  while (first+block<end && quiet(first,first+block)) first+=block
  while (end-block>first && quiet(end-block,end)) end-=block
  if (end-first<rate/4) { first=0; end=buffer.length }
  const frames=end-first
  const fade=Math.min(Math.round(rate*0.8),Math.floor(frames/4))
  const loop=context.createBuffer(channels.length,frames+Math.round(rate*loopGap),rate)
  for (let c=0;c<channels.length;c++) {
    const output=loop.getChannelData(c)
    output.set(channels[c].subarray(first,end))
    for (let i=0;i<fade;i++) {
      const t=i/Math.max(1,fade-1)
      const gain=0.5-0.5*Math.cos(Math.PI*t)
      output[i]*=gain
      output[frames-1-i]*=gain
    }
  }
  return {buffer:loop,first:0,loopStart:0,loopEnd:loop.duration}
}
function loadTrack(id) {
  if (loads.has(id)) return loads.get(id).promise
  const entry = {controller:null}
  entry.promise = (async()=>{
    for (const root of roots) {
      entry.controller = new AbortController()
      const timer=setTimeout(()=>entry.controller.abort(),16000)
      try {
        const response=await fetch(root+'/music/hourly/BGM_24Hour_'+id+'.mp3',{signal:entry.controller.signal})
        if (!response.ok) throw Error('audio')
        const buffer=await context.decodeAudioData(await response.arrayBuffer())
        const gain=trackGain(buffer)
        return {...prepareLoop(buffer),gain}
      } catch(err) {
        if (loads.get(id)!==entry || root===roots[roots.length-1]) throw err
      } finally { clearTimeout(timer) }
    }
  })().catch(err=>{if(loads.get(id)===entry)loads.delete(id);throw err})
  loads.set(id,entry)
  return entry.promise
}
function prune(keep) {
  for (const [id,entry] of loads) {
    if (keep.includes(id)) continue
    loads.delete(id)
    entry.controller?.abort()
  }
}
function position(voice,now) {
  const pos=voice.offset+Math.max(0,now-voice.start)
  const {loopStart,loopEnd}=voice.track
  return pos<loopEnd ? pos : loopStart+(pos-loopEnd)%(loopEnd-loopStart)
}
function retire(voice,seconds) {
  const now=context.currentTime
  const level=voice.track.gain*Math.min(1,Math.max(0,(now-voice.start)/voice.fade))
  const gain=voice.envelope.gain
  gain.cancelScheduledValues(now)
  gain.setValueAtTime(level,now)
  gain.linearRampToValueAtTime(0,now+seconds)
  voice.source.stop(now+seconds)
}
function pause() {
  generation++
  offset=current?.id===key ? position(current,context.currentTime) : 0
  for(const voice of voices) {
    if(voice===current)retire(voice,0.04)
    else voice.source.stop(context.currentTime+0.04)
  }
  current=null
  retryAfter=0
  prune([key])
}
function controls(status) {
  el('play').textContent=wanted?'Ⅱ　暂停收听':'▶　开始收听'
  el('status').textContent=status
}
async function play() {
  const version=++generation
  retryAfter=0
  controls(current?'正在准备下一首…':'正在加载当前曲目…')
  try {
    setupAudio()
    await context.resume()
    if(version!==generation)return
    const track=await loadTrack(key)
    if(version!==generation)return
    if(current?.id!==key) {
      const now=context.currentTime
      const fade=current?transitionTime:0.12
      const start=current ? now+transitionTime+transitionGap : now
      const source=context.createBufferSource(), envelope=context.createGain()
      source.buffer=track.buffer
      source.loop=true
      source.loopStart=track.loopStart
      source.loopEnd=track.loopEnd
      source.connect(envelope).connect(master)
      envelope.gain.setValueAtTime(0,start)
      envelope.gain.linearRampToValueAtTime(track.gain,start+fade)
      const voice={id:key,source,envelope,track,start,fade,offset:offset||track.first}
      source.onended=()=>{voices.delete(voice);source.disconnect();envelope.disconnect()}
      source.start(start,voice.offset)
      if(current)retire(current,fade)
      voices.add(voice)
      current=voice
    }
    controls('正在收听 · 已均衡音量')
  } catch {
    if(version!==generation)return
    if(current) {
      controls('新曲暂未加载，继续播放上一首')
      retryAfter=Date.now()+30000
    } else {
      wanted=false
      controls('音频加载失败，点击「开始收听」重试。')
    }
  }
}
function sync() {
  const now = new Date(), hour = now.getHours()
  el('time').textContent = pad(hour)+':'+pad(now.getMinutes())
  el('date').textContent = now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})
  const selected = pad(hour)+'_'+variants[weather]
  const next=pad((hour+1)%24)+'_'+variants[weather]
  if (selected===key) {
    if(wanted && retryAfter && Date.now()>=retryAfter)play()
    if(wanted && context && now.getMinutes()===59 && !loads.has(next) && Date.now()>=preloadAfter) {
      preloadAfter=Date.now()+15000
      loadTrack(next).catch(()=>{})
    }
    return
  }
  generation++
  offset=0
  retryAfter=0
  preloadAfter=0
  key=selected
  prune([key])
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
  else { pause(); controls('已暂停') }
}
sync()
setInterval(sync,500)
window.addEventListener('pageshow',sync)
document.addEventListener('visibilitychange',sync)
