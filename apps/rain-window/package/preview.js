const video = document.querySelector('#rain');
const poster = document.querySelector('#poster');
const play = document.querySelector('#play');
const light = document.querySelector('#light');
const dark = document.querySelector('#dark');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let hostTheme;
let choice;
let paused = false;
let failed = false;
let language = navigator.language.startsWith('zh') ? 'zh' : 'en';
const words = {
  zh: ['白天', '夜晚', '播放', '暂停', '静态封面', '雨窗', '壁纸预览'],
  en: ['Day', 'Night', 'Play', 'Pause', 'Still image', 'Rain Window', 'Wallpaper preview'],
};

function render() {
  const theme = choice ?? hostTheme ?? (systemDark.matches ? 'dark' : 'light');
  const [dayName, nightName, start, stop, still, title, previewLabel] = words[language];
  document.documentElement.lang = language;
  document.title = title;
  document.querySelector('main').setAttribute('aria-label', title);
  document.querySelector('nav').setAttribute('aria-label', previewLabel);
  light.textContent = dayName;
  dark.textContent = nightName;
  light.setAttribute('aria-pressed', String(theme === 'light'));
  dark.setAttribute('aria-pressed', String(theme === 'dark'));
  if (video.dataset.theme !== theme) {
    failed = false;
    video.dataset.theme = theme;
    poster.src = 'wallpapers/' + theme + '.jpg';
    video.poster = poster.src;
    video.removeAttribute('src');
    video.load();
  }
  const staticOnly = reduced.matches || failed;
  const playing = !paused && !document.hidden && !staticOnly;
  play.disabled = staticOnly;
  play.textContent = staticOnly ? still : paused ? start : stop;
  video.hidden = staticOnly || !video.hasAttribute('src') && !playing;
  if (playing) {
    if (!video.hasAttribute('src')) video.src = 'wallpapers/' + theme + '.mp4';
    video.play().catch((error) => {
      if (error.name === 'NotAllowedError') { paused = true; render(); }
    });
  } else video.pause();
}

light.onclick = () => { choice = 'light'; render(); };
dark.onclick = () => { choice = 'dark'; render(); };
play.onclick = () => { paused = !paused; render(); };
video.addEventListener('error', () => { if (video.hasAttribute('src')) { failed = true; render(); } });
reduced.addEventListener('change', render);
systemDark.addEventListener('change', render);
document.addEventListener('visibilitychange', render);
window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== new URL(document.baseURI).origin || event.data?.__xyzos !== 1) return;
  const { event: name, data } = event.data;
  if (name === 'init' || name === 'theme') {
    const theme = name === 'init' ? data?.theme?.theme : data?.theme;
    if (theme === 'light' || theme === 'dark') hostTheme = theme;
  }
  const locale = name === 'init' ? data?.locale : name === 'locale' ? data : null;
  if (typeof locale === 'string') language = locale.startsWith('zh') ? 'zh' : 'en';
  if (name === 'init' || name === 'locale' || name === 'theme') render();
});
render();
