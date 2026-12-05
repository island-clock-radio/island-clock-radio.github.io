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
// Seconds measured against the pinned ACNHAPI MP3 recordings.
// Period reference: github.com/animal-crossing-music-extension/ac-music-extension (LoopTimes.js).
const loopPoints = {
  '00_Sunny': [10.289917, 80.057333], '00_Rainy': [2.909917, 72.677333], '00_Snowy': [2.909917, 72.677333],
  '01_Sunny': [4.549917, 88.549917], '01_Rainy': [9.059917, 93.059917], '01_Snowy': [4.139917, 88.139917],
  '02_Sunny': [7.009917, 109.362917], '02_Rainy': [5.779917, 108.132833], '02_Snowy': [11.109917, 113.462917],
  '03_Sunny': [7.419917, 57.946250], '03_Rainy': [2.089917, 52.616250], '03_Snowy': [2.089917, 52.616250],
  '04_Sunny': [13.979917, 68.837083], '04_Rainy': [22.999917, 77.849417], '04_Snowy': [17.259917, 72.117083],
  '05_Sunny': [12.749917, 108.749917], '05_Rainy': [12.749917, 108.749917], '05_Snowy': [12.749917, 108.749917],
  '06_Sunny': [15.619917, 77.241583], '06_Rainy': [15.209917, 76.831500], '06_Snowy': [15.209917, 76.831583],
  '07_Sunny': [7.419917, 82.419917], '07_Rainy': [11.929917, 86.929917], '07_Snowy': [9.879917, 84.879917],
  '08_Sunny': [7.419917, 78.134167], '08_Rainy': [12.339917, 83.054167], '08_Snowy': [5.779917, 76.494167],
  '09_Sunny': [9.059917, 67.844000], '09_Rainy': [9.469917, 68.254000], '09_Snowy': [8.239917, 67.024000],
  '10_Sunny': [11.929917, 81.263250], '10_Rainy': [1.269917, 70.603250], '10_Snowy': [3.729917, 73.063250],
  '11_Sunny': [11.519917, 90.904583], '11_Rainy': [12.749917, 92.139583], '11_Snowy': [12.339917, 91.724583],
  '12_Sunny': [8.649917, 73.867417], '12_Rainy': [5.779917, 70.997333], '12_Snowy': [5.779917, 70.997333],
  '13_Sunny': [12.749917, 68.134500], '13_Rainy': [3.729917, 59.082917], '13_Snowy': [3.729917, 59.082917],
  '14_Sunny': [8.239917, 91.960833], '14_Rainy': [7.009917, 90.730833], '14_Snowy': [7.009917, 90.730833],
  '15_Sunny': [4.959917, 61.802000], '15_Rainy': [3.729917, 60.549417], '15_Snowy': [2.089917, 58.932000],
  '16_Sunny': [27.099917, 77.626250], '16_Rainy': [31.609917, 82.136083], '16_Snowy': [31.609917, 82.136250],
  '17_Sunny': [10.289917, 108.920083], '17_Rainy': [7.009917, 105.640083], '17_Snowy': [7.009917, 105.640083],
  '18_Sunny': [19.719917, 73.850333], '18_Rainy': [13.979917, 68.110333], '18_Snowy': [13.979917, 68.110333],
  '19_Sunny': [12.749917, 116.533667], '19_Rainy': [13.569917, 117.353667], '19_Snowy': [13.159917, 116.943667],
  '20_Sunny': [8.239917, 62.239917], '20_Rainy': [2.089917, 56.089917], '20_Snowy': [2.089917, 56.089917],
  '21_Sunny': [5.369917, 61.666250], '21_Rainy': [14.389917, 70.688917], '21_Snowy': [3.319917, 59.609417],
  '22_Sunny': [5.369917, 72.040917], '22_Rainy': [4.549917, 71.216583], '22_Snowy': [9.879917, 76.546583],
  '23_Sunny': [9.059917, 81.059917], '23_Rainy': [4.549917, 76.549917], '23_Snowy': [4.549917, 76.549917],
}

function prepareLoop(buffer,id) {
  const rate = buffer.sampleRate
  const [start,end] = loopPoints[id].map(time=>Math.round(time*rate))
  if (end >= buffer.length || start >= end) throw Error('Unexpected recording length')
  // Match the last few milliseconds to the samples immediately before loopStart.
  // This also smooths tiny phase differences introduced by MP3 decoders.
  const blend = Math.min(start,Math.round(rate*0.02))
  for (let c=0;c<buffer.numberOfChannels;c++) {
    const data=buffer.getChannelData(c)
    for (let i=0;i<blend;i++) {
      const mix=0.5-0.5*Math.cos(Math.PI*i/(blend-1))
      const tail=end-blend+i
      data[tail]+=(data[start-blend+i]-data[tail])*mix
    }
  }
  return {buffer,first:0,loopStart:start/rate,loopEnd:end/rate}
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
        return {...prepareLoop(buffer,id),gain}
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
