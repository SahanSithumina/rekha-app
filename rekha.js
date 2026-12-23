'use strict';
const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
document.documentElement.classList.add('js');

// Match Android's InkIntro timing and stroke paths, in the launcher's 432-unit space.
const intro = one('#intro');
const strokes = all('#trace path').map(path => ({path, length: path.getTotalLength()}));
const rings = all('#rings circle');
const tip = one('#tip');
const ease = x => {
  const u = Math.min(1, Math.max(0, x));
  return u*u*(3-2*u);
};
let frame;
function dismiss() {
  cancelAnimationFrame(frame);
  intro.hidden = true;
}
function play() {
  dismiss();
  const start = performance.now();
  function draw(now) {
    const t = (now-start)/1480;
    if (t >= 1) return dismiss();
    const settle = ease((t-.5)/.25);
    intro.style.opacity = 1-ease((t-.87)/.13);
    one('#settle').setAttribute('transform', 'translate(0 '+(-62*settle)+')');
    one('#logo').setAttribute('transform','scale('+(1.02-.12*settle)+') translate(-216 -216)');
    rings.forEach((circle,i) => {
      const u = ease((t-.061*i)/.8);
      circle.setAttribute('r',100+420*u);
      circle.setAttribute('opacity',44*u*(1-u)/255);
    });
    strokes.forEach(({path,length},i) => {
      const u = ease((t-.13*i)/(i===2?.40:.33));
      path.style.strokeDasharray = length;
      path.style.strokeDashoffset = (1-u)*length;
      path.style.visibility = u ? 'visible' : 'hidden';
      if (u || !i) {
        const p = path.getPointAtLength(u*length);
        tip.setAttribute('cx',p.x);
        tip.setAttribute('cy',p.y);
      }
    });
    tip.setAttribute('r',6*(1-ease((t-.56)/.10)));
    one('#logo image').setAttribute('mask',t<.66?'url(#trace)':'none');
    one('#intro text').setAttribute('y',244-20*settle);
    one('#intro text').setAttribute('opacity',settle);
    frame = requestAnimationFrame(draw);
  }
  draw(start);
  intro.hidden = false;
}
intro.onclick = dismiss;
one('#replay').onclick = play;
if (!location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) play();

const menu = one('#menu');
function setMenu(open) {
  one('nav').classList.toggle('open',open);
  menu.setAttribute('aria-expanded',open);
}
menu.onclick = () => setMenu(menu.getAttribute('aria-expanded')==='false');
document.addEventListener('click', e => {
  if (!menu.contains(e.target)) setMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key==='Escape') setMenu(false);
  if (['Escape','Tab','Enter',' '].includes(e.key) && !intro.hidden) dismiss();
});
function showSteps(mode) {
  all('[data-mode]').forEach(el => el.setAttribute('aria-pressed',el.dataset.mode===mode));
  all('[data-for]').forEach(el => el.hidden = el.dataset.for!==mode);
}
all('[data-mode]').forEach(el => el.onclick = () => showSteps(el.dataset.mode));
showSteps('usb');

const canvas = one('canvas');
const ctx = canvas.getContext('2d');
const undo = one('#undo-stroke');
const historyStack = [];
const base = document.createElement('canvas');
base.width = canvas.width;
base.height = canvas.height;
let color = one('.ink').dataset.color;
let pointer = null;
let current;
all('.ink').forEach(el => el.onclick = () => {
  color = el.dataset.color;
  all('.ink').forEach(b => b.setAttribute('aria-pressed',b===el));
});
function point(e) {
  // Invert the handset's rotation around the common centre of the device and screen.
  const rect = canvas.getBoundingClientRect();
  const matrix = new DOMMatrix(getComputedStyle(one('.device')).transform).inverse();
  const local = matrix.transformPoint(new DOMPoint(e.clientX-rect.left-rect.width/2,
                                                  e.clientY-rect.top-rect.height/2));
  return [(local.x/canvas.offsetWidth+.5)*canvas.width,(local.y/canvas.offsetHeight+.5)*canvas.height];
}
function paint(context,stroke,from=0) {
  context.lineWidth = 10;
  context.lineCap = context.lineJoin = 'round';
  context.strokeStyle = stroke.color;
  context.beginPath();
  const points = stroke.points;
  context.moveTo(...points[from]);
  for (let i=from;i<points.length;i++) context.lineTo(...points[i]);
  context.stroke();
}
canvas.onpointerdown = e => {
  if (pointer!==null || e.button!==0) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  one('.stage').classList.add('used');
  current = {color,points:[point(e)]};
  paint(ctx,current);
};
canvas.onpointermove = e => {
  if (pointer!==e.pointerId) return;
  const from = current.points.length-1;
  const events = e.getCoalescedEvents?.();
  for (const sample of events?.length ? events : [e]) current.points.push(point(sample));
  paint(ctx,current,from);
};
canvas.onlostpointercapture = e => {
  if (pointer!==e.pointerId) return;
  historyStack.push(current);
  if (historyStack.length>64) paint(base.getContext('2d'),historyStack.shift());
  undo.disabled = false;
  pointer = null;
};
undo.onclick = () => {
  if (pointer!==null) return;
  historyStack.pop();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(base,0,0);
  historyStack.forEach(stroke => paint(ctx,stroke));
  undo.disabled = !historyStack.length;
};
one('#reset-pad').onclick = () => {
  if (pointer!==null) return;
  historyStack.length = 0;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  base.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  undo.disabled = true;
  one('.stage').classList.remove('used');
  one('.red').click();
};
