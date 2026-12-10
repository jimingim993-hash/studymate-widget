// <div class="crop" data-src data-x data-y data-w data-h data-full="400" style="width:..px"> — 논리 좌표(앱 400px 기준)로 잘라 보여 준다
document.querySelectorAll('.crop').forEach(el => {
  const W = el.clientWidth, x = +el.dataset.x, y = +el.dataset.y, w = +el.dataset.w, h = +el.dataset.h;
  const full = +(el.dataset.full || 400), s = W / w;
  el.style.height = (h * s) + 'px';
  const img = document.createElement('img'); img.src = el.dataset.src;
  img.style.cssText = `display:block;width:${full * s}px;max-width:none;margin-left:${-x * s}px;margin-top:${-y * s}px`;
  el.appendChild(img);
});
