const scene = document.getElementById('scene')
const sceneNames = { Clear: '晴天', Rainy: '雨天', Snowy: '雪天' }

function paint(hour, weather) {
  const src = 'weather/' + weather.toLowerCase() + '.png'
  if (scene.getAttribute('src') !== src) scene.src = src
  scene.alt = sceneNames[weather] + '的小岛灯塔、海獭和海鸟'
  scene.classList.toggle('night', hour < 6 || hour >= 19)
}
