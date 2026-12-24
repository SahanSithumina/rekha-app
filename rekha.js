'use strict';
const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
document.documentElement.classList.add('js');

// Match Android's InkIntro timing and stroke paths, in the launcher's 432-unit space.
const intro = one('#intro');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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
  clearTimeout(window.startupLimit);
  document.documentElement.classList.remove('starting');
  intro.hidden = true;
}
function play(still=false, destination=null) {
  dismiss();
  let start;
  function draw(now) {
    start ??= now;
    const t = still ? (now-start<650 ? .8 : 1) : (now-start)/1480;
    // A refresh can restore a previous scroll position halfway through link navigation.
    if (destination && (still ? now-start>=500 : t>=.76)) {
      destination.scrollIntoView({behavior:'instant'});
      destination = null;
    }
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
  intro.style.opacity = 1;
  one('#settle').setAttribute('visibility','hidden');
  intro.hidden = false;
  frame = requestAnimationFrame(now => {
    one('#settle').removeAttribute('visibility');
    draw(now);
  });
}
intro.onclick = dismiss;
one('#replay').onclick = () => play();
const launchMark = new Image();
function startIntro() {
  if (!document.documentElement.classList.contains('starting')) return;
  const target = document.getElementById(location.hash.slice(1));
  if (target?.matches('section,body') && document.readyState!=='complete') {
    // In WebKit, scroll restoration can run after the first animation frame.
    window.addEventListener('load', () => requestAnimationFrame(() => {
      if (!intro.hidden && location.hash==='#'+target.id) target.scrollIntoView({behavior:'instant'});
    }), {once:true});
  }
  play(reduced.matches,target?.matches('section,body') ? target : null);
}
launchMark.onload = startIntro;
launchMark.onerror = dismiss;
launchMark.src = 'mark.png';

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
const walkthrough = one('#walkthrough');
function startVideo() {
  walkthrough.muted = true;
  walkthrough.play().catch(() => {
    // Some device settings require a gesture even for silent playback.
    if (walkthrough.paused && !walkthrough.error) {
      document.addEventListener('pointerdown',startVideo,{once:true});
    }
  });
}
function showSteps(mode) {
  all('[data-mode]').forEach(el => el.setAttribute('aria-pressed',el.dataset.mode===mode));
  all('[data-for]').forEach(el => el.hidden = el.dataset.for!==mode);
  const file = 'setup-'+mode+'.mp4';
  if (walkthrough.getAttribute('src')!==file) {
    walkthrough.src = file;
    walkthrough.setAttribute('aria-label','Animated '+(mode==='wifi'?'Wi-Fi':'USB')+' setup on Windows and Android');
    startVideo();
  }
}
all('[data-mode]').forEach(el => el.onclick = () => showSteps(el.dataset.mode));
showSteps('usb');
// WebKit can pause just after seeking back to zero at the loop boundary.
let resumeTimer;
function resumeLoop() {
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    if (document.hidden || !walkthrough.paused || walkthrough.error || walkthrough.seeking) return;
    const bounds = walkthrough.getBoundingClientRect();
    if (bounds.bottom>0 && bounds.top<innerHeight) startVideo();
  },150);
}
for (const event of ['pause','seeked','ended']) walkthrough.addEventListener(event,resumeLoop);
document.addEventListener('visibilitychange',resumeLoop);
// Let visitors see the beginning even if they spend a while trying the sketchpad.
if ('IntersectionObserver' in window) {
  let firstView = true;
  const visibility = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    if (firstView) walkthrough.currentTime = 0;
    firstView = false;
    startVideo();
  },{threshold:.35});
  visibility.observe(walkthrough);
} else startVideo();

const canvas = one('.screen canvas');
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

// A detail only needs to come into focus once, even when scrolling back up.
if (!reduced.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.remove('waiting');
      observer.unobserve(entry.target);
    }
  });
  const groups = ['.trio article', '.lesson-title', '#setup figure', '#setup li', '#download .wrap > *',
                  '#faq > div:first-child', '#faq details', '#about .split > div'];
  for (const selector of groups) {
    all(selector).forEach((item,i) => {
      if (item.getBoundingClientRect().top < innerHeight || item.closest('section:target')) return;
      item.style.setProperty('--delay', Math.min(i,3)*65+'ms');
      item.classList.add('reveal','waiting');
      observer.observe(item);
    });
  }
}

// Sample the curves once. Vary nib pressure along each stroke and leave
// a few fine trails along the edges, like bristles on a nearly dry brush.
function makeBrush(surface) {
  const width = surface.width, height = surface.height;
  const density = Math.min(devicePixelRatio,2);
  surface.width = Math.round(width*density);
  surface.height = Math.round(height*density);
  const ink = surface.getContext('2d');
  ink.scale(surface.width/width,surface.height/height);
  ink.lineCap = 'round';
  ink.strokeStyle = getComputedStyle(surface).color;
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  const segments = [];
  const nib = Math.min(30,Math.max(6,height*.12));
  for (const curve of surface.dataset.ink.split('M').slice(1)) {
    path.setAttribute('d','M'+curve);
    const count = Math.ceil(path.getTotalLength()/3);
    const step = path.getTotalLength()/count;
    let prev = path.getPointAtLength(0);
    for (let i=1;i<=count;i++) {
      const p = path.getPointAtLength(i*step);
      const t = i/count;
      const pressure = Math.pow(Math.sin(Math.PI*t),.55);
      const angle = Math.atan2(p.y-prev.y,p.x-prev.x);
      const size = nib*(.05+pressure*(.48+.52*Math.abs(Math.cos(angle+.7))))*(1+.08*Math.sin(i*.51));
      segments.push({a:prev,b:p,size});
      prev = p;
    }
  }
  let painted = 0;
  function paint(progress) {
    const end = Math.round(progress*segments.length);
    if (end < painted) {
      ink.clearRect(0,0,width,height);
      painted = 0;
    }
    for (;painted<end;painted++) {
      const {a,b,size} = segments[painted];
      function strand(offset,weight) {
        ink.lineWidth = weight;
        ink.beginPath();
        ink.moveTo(a.x+offset*.43,a.y+offset);
        ink.lineTo(b.x+offset*.43,b.y+offset);
        ink.stroke();
      }
      strand(0,size*.77);
      strand(size*.43,Math.max(.55,size*.085));
      if (painted%13>1) strand(-size*.51,Math.max(.45,size*.048));
      if (painted%19>5) strand(size*.61,.65);
    }
  }
  return {surface,paint,value:0,target:0};
}

const brushes = all('.brush').map(makeBrush);
let pending = false;
let measure = true;
let previousFrame;
function updateInk(now) {
  const elapsed = previousFrame===undefined ? 16 : now-previousFrame;
  const blend = 1-Math.exp(-elapsed/76);
  if (measure) {
    const remaining = document.documentElement.scrollHeight-innerHeight-scrollY;
    for (const brush of brushes) {
      const rect = brush.surface.getBoundingClientRect();
      const distance = innerHeight-rect.top;
      // The last flourish has less room to travel before the page ends.
      const travel = Math.min(innerHeight*.55, Math.max(1,distance+remaining));
      const progress = ease(distance/travel);
      brush.target = reduced.matches ? 1 : progress;
      if (reduced.matches || rect.bottom<0 || distance<0) brush.value = brush.target;
    }
    measure = false;
  }
  pending = false;
  for (const brush of brushes) {
    const delta = brush.target-brush.value;
    brush.value = Math.abs(delta)<.001 ? brush.target : brush.value+delta*blend;
    brush.paint(brush.value);
    if (brush.value!==brush.target) pending = true;
  }
  previousFrame = pending ? now : undefined;
  if (pending) requestAnimationFrame(updateInk);
}
function scheduleInk() {
  measure = true;
  if (!pending) requestAnimationFrame(updateInk);
  pending = true;
}
addEventListener('scroll',scheduleInk,{passive:true});
addEventListener('resize',scheduleInk);
reduced.addEventListener('change',scheduleInk);
if ('ResizeObserver' in window) new ResizeObserver(scheduleInk).observe(one('main'));
scheduleInk();
