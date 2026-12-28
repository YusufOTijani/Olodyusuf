/* ------------------------------------------------------------
   PHYS1034 Applied Physics: Mathematical Modelling
   Interactive slides - shared runtime
   ------------------------------------------------------------
   Load at the end of <body>, after the slides and before the deck's
   own widget script.  Provides the global PHYS:

     PHYS.widget(name, factory)   register a demonstration; the factory
                                  returns {draw, onEnter, onLeave}
     PHYS.Plot                    small canvas plotting helper
     PHYS.bind(ids, fn)           call fn on input from each control
     PHYS.val(id)                 numeric value of a control
     PHYS.chips(el, fn)           single-select button group
     PHYS.drag(canvas, handlers)  pointer dragging in CSS pixels
     PHYS.css(name)               current value of a CSS custom property
     PHYS.fmt(x, d)               number with thin-space digit groups
     PHYS.typeset(el)             re-typeset maths inside el

   A slide declares its demonstrations with data-widget="a b".  Each
   is drawn once at start-up, again on resize and theme change, and
   onEnter/onLeave start and stop any animation.

   P switches on the pen for writing on the slides (see "Pen" below).

   A container with class "steps" reveals its children one at a time
   on the forward key, like beamer's \pause.
   ------------------------------------------------------------ */
(function(){
'use strict';

// ------------------------------------------------------------
// MathJax - configured here and loaded once for every deck
// ------------------------------------------------------------
window.MathJax = {
  tex:{
    inlineMath:[['$','$'],['\\(','\\)']],
    displayMath:[['$$','$$'],['\\[','\\]']],
    processEscapes:true,
    macros:{
      dd:'\\mathrm{d}',
      RR:'\\mathbb{R}', NN:'\\mathbb{N}', ZZ:'\\mathbb{Z}',
      tdiff:['\\left(\\frac{\\mathrm{d}#1}{\\mathrm{d}#2}\\right)',2],
      tdiffn:['\\left(\\frac{\\mathrm{d}^{#1}#2}{\\mathrm{d}#3^{#1}}\\right)',3],
      tdiffop:['\\frac{\\mathrm{d}}{\\mathrm{d}#1}',1]
    }
  },
  chtml:{scale:1,matchFontHeight:false},
  options:{renderActions:{addMenu:[]}},
  startup:{
    ready(){
      MathJax.startup.defaultReady();
      MathJax.startup.promise.then(() => {
        document.body.classList.add('math-ready');
        redrawAll();
      });
    }
  }
};
const mj = document.createElement('script');
// Bundled locally, so the decks work offline (assets/mathjax is MathJax 3.2.2, es5).
mj.src = new URL('mathjax/tex-chtml.js', document.currentScript.src).href;
mj.async = true;
document.head.appendChild(mj);

// ------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------
const $ = id => document.getElementById(id);
function css(name){
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function fmt(x, d = 2){
  if (!Number.isFinite(x)) return x > 0 ? '∞' : (x < 0 ? '−∞' : '—');
  const neg = x < 0;
  let s = Math.abs(x).toFixed(d);
  let [i, f] = s.split('.');
  if (i.length > 4) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  s = f ? i + '.' + f : i;
  return (neg ? '−' : '') + s;
}
function val(id){ return parseFloat($(id).value); }
function bind(ids, fn){
  (Array.isArray(ids) ? ids : [ids]).forEach(id => {
    const el = typeof id === 'string' ? $(id) : id;
    if (el) el.addEventListener('input', fn);
  });
}
function chips(container, fn){
  const el = typeof container === 'string' ? $(container) : container;
  el.addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b || !el.contains(b)) return;
    el.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === b));
    fn(b.dataset.value, b);
  });
}
function typeset(el){
  if (window.MathJax && MathJax.typesetPromise){
    try { MathJax.typesetClear && MathJax.typesetClear([el]); } catch(e){}
    return MathJax.typesetPromise([el]).then(() => {
      const s = el.closest && el.closest('.slide');
      if (s) settle(s);
    }).catch(() => {});
  }
  return Promise.resolve();
}
function drag(canvas, h){
  let active = false;
  // Keyboard: a draggable plot takes focus, and the arrow keys move the
  // point being dragged in 2 % steps (Shift for 10 %).
  let kx = null, ky = null;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-roledescription', 'draggable plot');
  if (!canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label', 'plot');
  canvas.setAttribute('aria-label', canvas.getAttribute('aria-label') + ' (arrow keys move the point)');
  canvas.addEventListener('keydown', e => {
    const d = {ArrowLeft:[-1, 0], ArrowRight:[1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1]}[e.key];
    if (!d) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), f = e.shiftKey ? 0.1 : 0.02;
    if (kx === null){ kx = r.width / 2; ky = r.height / 2; }
    kx = Math.max(0, Math.min(r.width, kx + d[0] * f * r.width));
    ky = Math.max(0, Math.min(r.height, ky + d[1] * f * r.height));
    h.down && h.down(kx, ky);
    h.up && h.up();
  });
  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', e => {
    active = true;
    kx = e.clientX - canvas.getBoundingClientRect().left; ky = e.clientY - canvas.getBoundingClientRect().top;
    canvas.setPointerCapture(e.pointerId);
    h.down && h.down(...pos(e));
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (active) h.move && h.move(...pos(e));
    else h.hover && h.hover(...pos(e));
  });
  const end = () => { if (active){ active = false; h.up && h.up(); } };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => h.leave && h.leave());
}

// ------------------------------------------------------------
// Plot - axes, grid and marks on a canvas, in the deck's colours
// ------------------------------------------------------------
function niceStep(range, n){
  const raw = range / Math.max(1, n);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}
function tickLabel(v, step){
  const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const s = fmt(v, Math.min(d, 6));
  return s === '−0' ? '0' : s;
}

class Plot {
  constructor(canvas, opts = {}){
    this.c = typeof canvas === 'string' ? $(canvas) : canvas;
    this.ctx = this.c.getContext('2d');
    this.o = Object.assign({
      xmin:0, xmax:1, ymin:0, ymax:1,
      xlabel:'', ylabel:'',
      xticks:null, yticks:null,       // arrays of values, or [[value,label],...]
      xfmt:null, yfmt:null,           // tick formatters
      grid:true, pad:null, axes:true
    }, opts);
    this.readColors();
  }
  set(opts){ Object.assign(this.o, opts); return this; }
  // The theme's colours; refreshed by begin(), so valid before and after it.
  readColors(){
    this.colors = {
      bg:css('--panel'), ink:css('--ink'), soft:css('--ink-soft'), muted:css('--muted'),
      rule:css('--rule'), grid:css('--grid'), blue:css('--blue'), red:css('--red'), gold:css('--gold'),
      s:[css('--s1'), css('--s2'), css('--s3'), css('--s4'), css('--s5')], paper:css('--paper')
    };
    return this.colors;
  }

  // Size the backing store, clear, and draw the frame.  Returns ctx.
  begin(){
    const c = this.c, ctx = this.ctx;
    const r = c.getBoundingClientRect();
    const W = Math.max(50, r.width), H = Math.max(50, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)){
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = W; this.H = H;
    this.fs = Math.max(13, Math.min(20, W / 40));
    const p = this.o.pad || {};
    this.L = p.l ?? (this.o.axes ? this.fs * 4.2 : 12);
    this.R = W - (p.r ?? 16);
    this.T = p.t ?? 14;
    // room below for tick labels, and for the axis title when there is one
    this.B = H - (p.b ?? (this.o.axes ? this.fs * (this.o.xlabel ? 3.1 : 1.9) : 12));
    this.readColors();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = this.colors.bg;
    ctx.fillRect(0, 0, W, H);
    if (this.o.axes) this.frame();
    return ctx;
  }
  X(x){ const o = this.o; return this.L + (x - o.xmin) / (o.xmax - o.xmin) * (this.R - this.L); }
  Y(y){ const o = this.o; return this.B - (y - o.ymin) / (o.ymax - o.ymin) * (this.B - this.T); }
  invX(px){ const o = this.o; return o.xmin + (px - this.L) / (this.R - this.L) * (o.xmax - o.xmin); }
  invY(py){ const o = this.o; return o.ymin + (this.B - py) / (this.B - this.T) * (o.ymax - o.ymin); }
  font(size = 1, style = ''){ return `${style} ${Math.round(this.fs * size)}px Inter, system-ui, sans-serif`; }
  serif(size = 1, style = 'italic'){ return `${style} ${Math.round(this.fs * size * 1.12)}px 'Charis SIL', Georgia, serif`; }

  ticks(axis){
    const o = this.o;
    const given = axis === 'x' ? o.xticks : o.yticks;
    if (given) return given.map(t => Array.isArray(t) ? t : [t, null]);
    const lo = axis === 'x' ? o.xmin : o.ymin, hi = axis === 'x' ? o.xmax : o.ymax;
    const px = axis === 'x' ? (this.R - this.L) : (this.B - this.T);
    const step = niceStep(hi - lo, Math.max(2, Math.round(px / (axis === 'x' ? 80 : 52))));
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step){
      out.push([Math.abs(v) < step * 1e-9 ? 0 : v, null, step]);
    }
    return out;
  }
  frame(){
    const ctx = this.ctx, o = this.o, C = this.colors;
    const xt = this.ticks('x'), yt = this.ticks('y');
    ctx.save();
    ctx.lineWidth = 1;
    if (o.grid){
      ctx.strokeStyle = C.grid;
      ctx.beginPath();
      xt.forEach(([v]) => { const x = Math.round(this.X(v)) + .5; ctx.moveTo(x, this.T); ctx.lineTo(x, this.B); });
      yt.forEach(([v]) => { const y = Math.round(this.Y(v)) + .5; ctx.moveTo(this.L, y); ctx.lineTo(this.R, y); });
      ctx.stroke();
    }
    // zero line, if the range crosses it
    ctx.strokeStyle = C.rule;
    if (o.ymin < 0 && o.ymax > 0){ ctx.beginPath(); ctx.moveTo(this.L, this.Y(0)); ctx.lineTo(this.R, this.Y(0)); ctx.stroke(); }
    if (o.xmin < 0 && o.xmax > 0){ ctx.beginPath(); ctx.moveTo(this.X(0), this.T); ctx.lineTo(this.X(0), this.B); ctx.stroke(); }
    // axes
    ctx.strokeStyle = C.muted;
    ctx.beginPath();
    ctx.moveTo(this.L + .5, this.T); ctx.lineTo(this.L + .5, this.B + .5); ctx.lineTo(this.R, this.B + .5);
    ctx.stroke();
    // tick labels
    ctx.fillStyle = C.muted;
    ctx.font = this.font(.9);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    xt.forEach(([v, lab, step]) => {
      const s = lab ?? (o.xfmt ? o.xfmt(v) : tickLabel(v, step || 1));
      ctx.fillText(s, this.X(v), this.B + this.fs * .45);
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    yt.forEach(([v, lab, step]) => {
      const s = lab ?? (o.yfmt ? o.yfmt(v) : tickLabel(v, step || 1));
      ctx.fillText(s, this.L - this.fs * .45, this.Y(v));
    });
    // axis labels, italic serif like the notes
    ctx.fillStyle = C.soft;
    if (o.xlabel){
      ctx.font = this.serif(1);
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(o.xlabel, (this.L + this.R) / 2, this.H - 3);
    }
    if (o.ylabel){
      ctx.save();
      ctx.font = this.serif(1);
      ctx.translate(this.fs * .95, (this.T + this.B) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(o.ylabel, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  clip(){
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.L, this.T - 1, this.R - this.L + 1, this.B - this.T + 2);
    ctx.clip();
  }
  unclip(){ this.ctx.restore(); }
  stroke(st = {}){
    const ctx = this.ctx;
    ctx.strokeStyle = st.color || this.colors.blue;
    ctx.lineWidth = st.width || 2;
    ctx.setLineDash(st.dash || []);
    ctx.globalAlpha = st.alpha ?? 1;
  }
  // polyline through [[x,y],...]
  line(pts, st = {}){
    const ctx = this.ctx;
    this.clip(); this.stroke(st);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (const [x, y] of pts){
      if (!Number.isFinite(y)){ pen = false; continue; }
      const px = this.X(x), py = this.Y(y);
      if (pen) ctx.lineTo(px, py); else { ctx.moveTo(px, py); pen = true; }
    }
    ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    this.unclip();
  }
  fn(f, st = {}){
    const o = this.o, n = st.n || Math.ceil(this.R - this.L);
    const a = st.from ?? o.xmin, b = st.to ?? o.xmax;
    const span = o.ymax - o.ymin;
    const pts = [];
    for (let i = 0; i <= n; i++){
      const x = a + (b - a) * i / n;
      let y = f(x);
      if (Number.isFinite(y)) y = Math.max(o.ymin - 4 * span, Math.min(o.ymax + 4 * span, y));
      pts.push([x, y]);
    }
    this.line(pts, st);
  }
  // markers: shape circle | square | diamond | triangle | plus | cross
  points(pts, st = {}){
    const ctx = this.ctx, r = st.r || Math.max(3.2, this.fs * .3);
    const color = st.color || this.colors.blue;
    this.clip();
    ctx.lineWidth = st.lw || 1.6;
    ctx.globalAlpha = st.alpha ?? 1;
    for (const [x, y] of pts){
      if (!Number.isFinite(y)) continue;
      const px = this.X(x), py = this.Y(y);
      ctx.beginPath();
      switch (st.shape){
        case 'square':   ctx.rect(px - r * .9, py - r * .9, r * 1.8, r * 1.8); break;
        case 'diamond':  ctx.moveTo(px, py - r * 1.25); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r * 1.25); ctx.lineTo(px - r, py); ctx.closePath(); break;
        case 'triangle': ctx.moveTo(px, py - r * 1.2); ctx.lineTo(px + r * 1.1, py + r * .8); ctx.lineTo(px - r * 1.1, py + r * .8); ctx.closePath(); break;
        case 'plus':     ctx.moveTo(px - r, py); ctx.lineTo(px + r, py); ctx.moveTo(px, py - r); ctx.lineTo(px, py + r); break;
        case 'cross':    ctx.moveTo(px - r * .8, py - r * .8); ctx.lineTo(px + r * .8, py + r * .8); ctx.moveTo(px + r * .8, py - r * .8); ctx.lineTo(px - r * .8, py + r * .8); break;
        default:         ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      if (st.shape === 'plus' || st.shape === 'cross' || st.hollow){
        ctx.strokeStyle = color; ctx.stroke();
      } else {
        ctx.fillStyle = color; ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    this.unclip();
  }
  hline(y, st = {}){
    this.line([[this.o.xmin, y], [this.o.xmax, y]], Object.assign({color:this.colors.muted, width:1.2, dash:[5, 4]}, st));
    if (st.label){
      const left = st.labelAt === 'left';
      this.text(left ? this.o.xmin : this.o.xmax, y, st.label, {align:left ? 'left' : 'right', base:'bottom',
        color:st.labelColor || st.color || this.colors.muted, dy:-3, dx:left ? 4 : -4, halo:true});
    }
  }
  vline(x, st = {}){
    this.line([[x, this.o.ymin], [x, this.o.ymax]], Object.assign({color:this.colors.muted, width:1.2, dash:[5, 4]}, st));
  }
  text(x, y, s, st = {}){
    const ctx = this.ctx;
    ctx.save();
    ctx.font = st.font || (st.serif ? this.serif(st.size || 1) : this.font(st.size || .9, st.weight || ''));
    ctx.fillStyle = st.color || this.colors.soft;
    ctx.textAlign = st.align || 'left';
    ctx.textBaseline = st.base || 'middle';
    const px = (st.px ? x : this.X(x)) + (st.dx || 0), py = (st.px ? y : this.Y(y)) + (st.dy || 0);
    if (st.halo){
      ctx.lineWidth = 4; ctx.strokeStyle = this.colors.bg; ctx.lineJoin = 'round';
      ctx.strokeText(s, px, py);
    }
    ctx.fillText(s, px, py);
    ctx.restore();
  }
  // filled rectangle in data coordinates
  rect(x0, y0, x1, y1, st = {}){
    const ctx = this.ctx;
    this.clip();
    ctx.globalAlpha = st.alpha ?? 1;
    ctx.fillStyle = st.color || this.colors.blue;
    const a = this.X(x0), b = this.Y(y1), w = this.X(x1) - a, h = this.Y(y0) - b;
    ctx.fillRect(a, b, w, h);
    ctx.globalAlpha = 1;
    this.unclip();
  }
  dot(x, y, st = {}){
    const ctx = this.ctx, r = st.r || this.fs * .42;
    ctx.save();
    ctx.beginPath(); ctx.arc(this.X(x), this.Y(y), r, 0, Math.PI * 2);
    ctx.fillStyle = st.color || this.colors.red; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = this.colors.bg; ctx.stroke();
    ctx.restore();
  }
}

// ------------------------------------------------------------
// Widgets
// ------------------------------------------------------------
const widgets = {};
function widget(name, factory){
  try { widgets[name] = factory() || {}; }
  catch(err){ console.error('widget ' + name, err); widgets[name] = {}; }
}
function slideWidgets(s){
  return (s.dataset.widget || '').split(/\s+/).filter(Boolean).map(n => widgets[n]).filter(Boolean);
}
// ------------------------------------------------------------
// Fit the slide to the screen.
//   Too tall: the whole slide is scaled down (never below 60 %) rather
//     than scrolled, so nothing drops below the footline.
//   Room to spare: first the slide body - everything below the eyebrow
//     and title, so headings stay one size throughout - is enlarged by
//     up to 25 % (40 % on a demonstration), for the back of a large
//     theatre.  It is laid out at a proportionally narrower width and
//     scaled up, so it reflows and still fills the width; a transform
//     keeps pointer positions on the canvases exact in every browser.
//     Then whatever height is left is shared out between the blocks
//     and list items, like beamer's \vfill, so the content spreads down
//     the slide instead of leaving its lower half empty; a body that is a
//     single table or figure is centred instead, like a [c] frame.
// Phones scroll instead.
// ------------------------------------------------------------
const GROW_MAX = 1.25, GROW_MAX_DEMO = 1.4, GROW_MAX_SINGLE = 1.4, GROW_BELOW = 0.86, GROW_TO = 0.88, GROW_TO_DEMO = 0.93;
const SHRINK_MIN = 0.6;
const SPREAD_MAX = 0.07;   // at most this fraction of the height per gap

// Wrap each content slide's body so it can be scaled on its own.
document.querySelectorAll('.slide.top > .slide-inner').forEach(inner => {
  const kids = Array.from(inner.children).filter(c => !c.matches('.eyebrow, .title'));
  if (!kids.length) return;
  const body = document.createElement('div');
  body.className = 'slide-body';
  kids[0].before(body);
  kids.forEach(c => body.appendChild(c));
});

// Section dividers become a roadmap of the deck: every section, the
// current one highlighted with its subsections beneath.
(function roadmaps(){
  const secs = Array.from(document.querySelectorAll('.slide.section-slide'));
  if (secs.length < 2) return;
  const names = secs.map(s => s.querySelector('h2')?.textContent.trim() || '');
  secs.forEach((s, i) => {
    const inner = s.querySelector('.slide-inner');
    const subs = inner.querySelector('.subs');
    const ol = document.createElement('ol');
    ol.className = 'roadmap';
    names.forEach((n, j) => {
      const li = document.createElement('li');
      li.textContent = n;
      li.className = j < i ? 'done' : j === i ? 'now' : '';
      if (j === i && subs) li.appendChild(subs);
      ol.appendChild(li);
    });
    inner.appendChild(ol);
  });
})();

function scaleBody(body, k){
  if (k === 1){
    body.style.width = body.style.transform = body.style.marginBottom = '';
    return;
  }
  body.style.width = (100 / k).toFixed(3) + '%';
  body.style.transform = `scale(${k.toFixed(4)})`;
  body.style.marginBottom = (body.offsetHeight * (k - 1)).toFixed(1) + 'px';
}
// Anything in el wider than its box: the box itself, or any element that
// would scroll sideways (an equation, a table, a row of cells...)
function clipped(el){
  if (el.scrollWidth > el.clientWidth + 1) return true;
  return Array.from(el.querySelectorAll('*')).some(e => {
    if (e.scrollWidth <= e.clientWidth + 2) return false;
    const o = getComputedStyle(e).overflowX;
    return o === 'auto' || o === 'scroll';
  });
}
// Spread: add space px (on screen) to a style property, remembering the
// original so the next fit starts clean.
function widen(s, el, prop, px){
  (s._spread = s._spread || []).push([el, prop, el.style[prop]]);
  el.style[prop] = ((parseFloat(getComputedStyle(el)[prop]) || 0) + px).toFixed(1) + 'px';
}
function unspread(s){
  (s._spread || []).reverse().forEach(([el, prop, v]) => el.style[prop] = v);
  s._spread = [];
}
function spread(s, body, k, free, avail){
  if (free < 16) return;
  // the steps of a derivation count as blocks in their own right
  const kids = Array.from(body.children)
    .flatMap(c => c.matches('.steps:not(.list)') ? Array.from(c.children) : [c])
    .filter(c => c.offsetHeight > 0);
  const lists = Array.from(body.querySelectorAll(':scope > .list, :scope > .desc'));
  const items = lists.flatMap(l => l.matches('.desc')
    ? Array.from(l.querySelectorAll(':scope > dt')).slice(1)
    : Array.from(l.children).slice(1));
  // list items weigh half a gap between blocks
  const weight = (kids.length - 1) + 0.5 * items.length;
  // a single block (a table or figure) is centred, as beamer's [c] frames are
  if (weight <= 0){ if (kids.length === 1) widen(s, kids[0], 'marginTop', free / 2 / k); return; }
  const per = Math.min(free / (weight + 1), avail * SPREAD_MAX);
  kids.slice(1).forEach(c => widen(s, c, 'marginTop', per / k));
  items.forEach(it => {
    if (it.tagName === 'DT'){
      // a description list is a grid: open up its rows instead
      const dl = it.parentElement;
      if (!dl._spreadDone){ widen(s, dl, 'rowGap', 0.5 * per / k); dl._spreadDone = true; }
    } else widen(s, it, 'marginTop', 0.5 * per / k);
  });
  lists.forEach(l => delete l._spreadDone);
}
// MathJax lays out a numbered equation as a full-width table whose
// fractional widths can round up a pixel past its box, and a box that
// scrolls sideways (a safety net for a genuinely long equation) then
// shows a scrollbar across the middle of the slide for nothing.  A box
// over by no more than 2 px is only rounding: stop it scrolling.
function settle(s){
  // Code and printed output never wrap (a wrapped line of code misleads):
  // shrink the text of a box just enough that its longest line fits.
  s.querySelectorAll('.m-code, .m-out pre').forEach(pre => {
    pre.style.fontSize = '';
    if (pre.clientWidth === 0) return;
    let size = parseFloat(getComputedStyle(pre).fontSize);
    for (let i = 0; i < 40 && pre.scrollWidth > pre.clientWidth && size > 9; i++){
      size *= 0.97;
      pre.style.fontSize = size.toFixed(2) + 'px';
    }
  });
  s.querySelectorAll('.eq, .table-wrap').forEach(e => {
    e.style.overflowX = '';
    const over = e.scrollWidth - e.clientWidth;
    if (over > 0 && over <= 2) e.style.overflowX = 'hidden';
  });
}
function fit(s){
  fitLayout(s);
  settle(s);
}
function fitLayout(s){
  const inner = s.querySelector('.slide-inner');
  if (!inner) return;
  const body = inner.querySelector(':scope > .slide-body');
  unspread(s);
  inner.classList.remove('fitted');
  inner.style.transform = ''; inner.style.marginBottom = '';
  if (body) scaleBody(body, 1);
  if (window.innerWidth < 700) return;
  const cs = getComputedStyle(s);
  const avail = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const mt = parseFloat(getComputedStyle(inner).marginTop) || 0;
  const height = () => inner.offsetHeight + mt;
  const h = height();
  // any overhang at all, even a fraction of a pixel, rounds up to a scrollbar
  if (h > avail - 0.5 || s.scrollHeight > s.clientHeight){
    // only the inner block scales; its top margin does not
    const k = Math.max(SHRINK_MIN, (avail - mt - 2) / inner.offsetHeight);
    const shrink = k => {
      inner.classList.add('fitted');
      inner.style.transform = `scale(${k.toFixed(4)})`;
      inner.style.marginBottom = `${-(inner.offsetHeight * (1 - k)).toFixed(1)}px`;
    };
    // measured, not estimated: step down until nothing overhangs
    for (let kk = k; ; kk -= 0.01){
      shrink(Math.max(SHRINK_MIN, kk));
      if (s.scrollHeight <= s.clientHeight || kk <= SHRINK_MIN) break;
    }
    return;
  }
  if (!body) return;
  let k = 1;
  if (h < avail * GROW_BELOW){
    const demo = !!s.dataset.widget;
    // a body that is one table or figure may grow as far as a demonstration
    const single = body.children.length === 1 && !body.firstElementChild.matches('.steps');
    const target = avail * (demo ? GROW_TO_DEMO : GROW_TO);
    const max = demo ? GROW_MAX_DEMO : single ? GROW_MAX_SINGLE : GROW_MAX;
    for (k = Math.min(max, target / h); k > 1.02; k -= 0.03){
      scaleBody(body, k);
      if (height() <= target && !clipped(body)) break;
    }
    if (k <= 1.02){ k = 1; scaleBody(body, 1); }
  }
  spread(s, body, k, avail - height() - 4, avail);
  if (k !== 1) scaleBody(body, k);   // re-reserve the enlarged height
  // Measured, not estimated: pixel rounding can leave the slide a pixel
  // or two taller than the screen, which would show a scrollbar.  Give
  // back spreading, then enlargement, until nothing overhangs.
  for (let i = 0; i < 12; i++){
    const over = s.scrollHeight - s.clientHeight;
    if (over <= 0) break;
    unspread(s);
    if (k !== 1) scaleBody(body, k);
    const room = avail - height() - 4 - over - 2 * i;
    if (room < 16 && k > 1.02){ k = Math.max(1, k - 0.03); scaleBody(body, k); }
    spread(s, body, k, avail - height() - 4 - over - 2 * i, avail);
    if (k !== 1) scaleBody(body, k);
  }
}
function fitAll(){ slides.forEach(fit); }

function redrawAll(){
  for (const k in widgets){ try { widgets[k].draw && widgets[k].draw(); } catch(e){} }
  fitAll();
  for (const k in widgets){ try { widgets[k].draw && widgets[k].draw(); } catch(e){ console.error(k, e); } }
  if (inkHookFn) inkHookFn();
}

// ------------------------------------------------------------
// Navigation
// ------------------------------------------------------------
const slides = Array.from(document.querySelectorAll('.slide'));
const total = slides.length;
let idx = -1;

// Section of each slide: the most recent section divider
let sec = '';
const secOf = slides.map(s => {
  if (s.classList.contains('section-slide')) sec = s.dataset.section || s.querySelector('h2')?.textContent.trim() || sec;
  if (s.classList.contains('cover')) return '';
  return s.dataset.section || sec;
});

function stepsOf(s){ return Array.from(s.querySelectorAll('.steps > *')); }
// A "predict" card over a demonstration is the slide's first step: the
// forward key (or a click) lifts it, and stepping back puts it back.
function predictOf(s){ return s.querySelector('.predict'); }
// all: show every step (arriving backwards).  lifted: also lift the
// predict card - only when stepping back from the next slide, so a slide
// opened from the outline or a link still poses its question.
function setSteps(s, all, lifted = all){
  stepsOf(s).forEach((el, i) => el.classList.toggle('hidden-step', !all && i > 0));
  const p = predictOf(s);
  if (p) p.classList.toggle('done', lifted);
}
function nextStep(s){
  const p = predictOf(s);
  if (p && !p.classList.contains('done')){ p.classList.add('done'); return true; }
  const h = stepsOf(s).find(el => el.classList.contains('hidden-step'));
  if (h){ h.classList.remove('hidden-step'); return true; }
  return false;
}
function prevStep(s){
  const shown = stepsOf(s).filter((el, i) => i > 0 && !el.classList.contains('hidden-step'));
  if (shown.length){ shown[shown.length - 1].classList.add('hidden-step'); return true; }
  const p = predictOf(s);
  if (p && p.classList.contains('done')){ p.classList.remove('done'); return true; }
  return false;
}
document.addEventListener('click', e => {
  const p = e.target.closest('.predict');
  if (p) p.classList.add('done');
});

function show(i, opts = {}){
  i = Math.max(0, Math.min(total - 1, i));
  const prevIdx = idx;
  if (i === prevIdx) return;
  if (prevIdx >= 0) slideWidgets(slides[prevIdx]).forEach(w => w.onLeave && w.onLeave());
  idx = i;
  slides.forEach((s, k) => {
    s.classList.toggle('active', k === idx);
    s.setAttribute('aria-hidden', k === idx ? 'false' : 'true');
  });
  const s = slides[idx];
  // Moving forward starts a step sequence at the beginning; moving back shows it whole.
  setSteps(s, opts.back === true, opts.stepBack === true);
  s.scrollTop = 0;
  $('cur').textContent = idx + 1;
  $('prog').style.width = (idx / Math.max(1, total - 1) * 100) + '%';
  $('section-name').textContent = secOf[idx];
  const hash = '#' + (idx + 1);
  if (location.hash !== hash && slideFromHash() !== idx) history.replaceState(null, '', hash);
  // A demonstration fills in its text when drawn, which can change the
  // slide's height: draw, fit to the result, then draw at the fitted size.
  const ws = slideWidgets(s);
  ws.forEach(w => w.draw && w.draw());
  fit(s);
  ws.forEach(w => { w.draw && w.draw(); w.onEnter && w.onEnter(); });
  if (outlineEl.classList.contains('open')) markOutline();
  inkShow();
}
function next(){ const s = slides[idx]; if (!nextStep(s)) show(idx + 1); }
function prev(){ const s = slides[idx]; if (!prevStep(s)) show(idx - 1, {back:true, stepBack:true}); }

document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.matches && t.matches('input, select, textarea, canvas[tabindex]')){
    if (e.key === 'Escape') t.blur();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  switch (e.key){
    case 'ArrowRight': case 'PageDown': case ' ': case 'Enter':
      e.preventDefault(); if (outlineEl.classList.contains('open')) return; next(); break;
    case 'ArrowLeft': case 'PageUp':
      e.preventDefault(); if (outlineEl.classList.contains('open')) return; prev(); break;
    case 'Home': e.preventDefault(); show(0); break;
    case 'End': e.preventDefault(); show(total - 1, {back:true}); break;
    case 'Escape': case 'o': case 'O': e.preventDefault(); toggleOutline(); break;
    case 't': case 'T': cycleTheme(); break;
    case 'f': case 'F': toggleFullscreen(); break;
  }
});

// Swipe on touch screens - ignored inside demonstrations
let touch = null;
document.addEventListener('touchstart', e => {
  if (e.target.closest('canvas, input, .controls, .chips, button, .table-wrap')){ touch = null; return; }
  touch = [e.touches[0].clientX, e.touches[0].clientY];
}, {passive:true});
document.addEventListener('touchend', e => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)){ dx < 0 ? next() : prev(); }
  touch = null;
}, {passive:true});

// The address names a slide by number (#12) or by the id of a slide or
// anything on it (#continuous-supply-demand), so links survive renumbering.
function slideFromHash(){
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return -1;
  if (/^\d+$/.test(h)) return parseInt(h, 10) - 1;
  const el = document.getElementById(h);
  const s = el && (el.classList.contains('slide') ? el : el.closest('.slide'));
  return s ? slides.indexOf(s) : -1;
}
window.addEventListener('hashchange', () => {
  const i = slideFromHash();
  if (i >= 0 && i !== idx) show(i, {back:true});
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(redrawAll, 80);
});
window.addEventListener('beforeprint', redrawAll);

// ------------------------------------------------------------
// Theme: auto -> dark -> light -> auto
// ------------------------------------------------------------
function applyTheme(t){
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const b = $('theme');
  if (b) b.textContent = t ? t : 'auto';
  requestAnimationFrame(redrawAll);
}
function cycleTheme(){
  const cur = document.documentElement.dataset.theme || '';
  const nxt = cur === '' ? 'dark' : cur === 'dark' ? 'light' : '';
  try { localStorage.setItem('phys1034-theme', nxt); } catch(e){}
  applyTheme(nxt);
}
try { applyTheme(localStorage.getItem('phys1034-theme') || ''); } catch(e){ applyTheme(''); }
if (window.matchMedia){
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener && mq.addEventListener('change', () => requestAnimationFrame(redrawAll));
}

function toggleFullscreen(){
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}

// ------------------------------------------------------------
// Chrome and outline
// ------------------------------------------------------------
const chrome = document.createElement('div');
chrome.className = 'chrome';
chrome.innerHTML =
  '<span class="section-name" id="section-name"></span>' +
  '<button class="nav-btn" id="nav-prev" aria-label="Previous slide">‹</button>' +
  '<div class="progress"><div class="progress-bar" id="prog"></div></div>' +
  '<button class="nav-btn" id="nav-next" aria-label="Next slide">›</button>' +
  '<span class="counter"><span id="cur">1</span>&thinsp;/&thinsp;<span id="tot"></span></span>' +
  '<button id="pen-btn" title="Write on the slides (P)" aria-pressed="false">pen</button>' +
  '<button id="outline-btn" title="Outline (Esc)">outline</button>' +
  '<button id="theme" title="Theme (T)">auto</button>';
document.body.appendChild(chrome);
$('tot').textContent = total;
$('nav-prev').addEventListener('click', prev);
$('nav-next').addEventListener('click', next);
$('theme').addEventListener('click', cycleTheme);
$('outline-btn').addEventListener('click', toggleOutline);
applyTheme(document.documentElement.dataset.theme || '');

const hint = document.createElement('aside');
hint.className = 'hint';
hint.innerHTML = '<kbd>←</kbd><kbd>→</kbd> navigate · <kbd>Esc</kbd> outline · <kbd>P</kbd> pen · <kbd>F</kbd> full screen';
document.body.appendChild(hint);

const home = document.createElement('a');
home.className = 'home-link';
home.href = 'index.html';
home.textContent = '← all decks';
document.body.appendChild(home);

const outlineEl = document.createElement('div');
outlineEl.className = 'outline';
outlineEl.setAttribute('role', 'dialog');
outlineEl.setAttribute('aria-label', 'Outline');
document.body.appendChild(outlineEl);
(function buildOutline(){
  const title = document.title;
  let html = `<h2>${title} — outline · Esc to close</h2><div class="grid">`;
  let cur = null;
  slides.forEach((s, k) => {
    const secName = s.classList.contains('cover') ? 'Title' : secOf[k] || 'Opening';
    if (secName !== cur){
      if (cur !== null) html += '</div>';
      html += `<div class="sec"><div class="sec-title">${secName}</div>`;
      cur = secName;
    }
    const t = s.dataset.title
      || s.querySelector('.title, h1, h2')?.textContent.trim()
      || 'Slide ' + (k + 1);
    const demo = s.dataset.widget ? '<span class="demo-dot" title="Interactive">◆</span>' : '';
    html += `<button data-go="${k}"><span class="n">${k + 1}</span><span>${t.replace(/</g, '&lt;')}</span>${demo}</button>`;
  });
  html += '</div></div>';
  outlineEl.innerHTML = html;
  outlineEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-go]');
    if (!b) return;
    toggleOutline(false);
    show(+b.dataset.go, {back:true});
  });
})();
function markOutline(){
  outlineEl.querySelectorAll('button[data-go]').forEach(b => b.classList.toggle('current', +b.dataset.go === idx));
}
function toggleOutline(force){
  const open = typeof force === 'boolean' ? force : !outlineEl.classList.contains('open');
  outlineEl.classList.toggle('open', open);
  if (open){
    markOutline();
    outlineEl.querySelector('button.current')?.scrollIntoView({block:'center'});
  }
}

// ------------------------------------------------------------
// Pen: write on the slides with a graphics tablet, touch screen or mouse
//   P toggles pen mode (or the "pen" button in the footline).  While it is
//   on, the slide does not react to clicks: the pen writes instead, and
//   the arrow keys still move between slides.
//     1-4 colour · H highlighter · E eraser · S pen size · Z undo
//     C clear this slide · B blank board · Esc or P leave pen mode
//   Each slide keeps its own writing, so it is still there when you come
//   back to it; each slide also has its own blank board.  Writing survives
//   a reload of the page and is forgotten when the browser tab is closed.
//   A tablet pen's pressure sets the line width (on Windows, tick "Use
//   Windows Ink" in the Wacom settings); the eraser end of the pen, or the
//   pen's side button held while drawing, erases.  Once a pen has been
//   used, a resting palm on a touch screen is ignored.
// ------------------------------------------------------------
const INK_COLOURS = {ink:'--ink', blue:'--blue', red:'--red', green:'--s4'};
const INK_ORDER = ['ink', 'blue', 'red', 'green'];
const INK_SIZES = [{name:'S', w:2}, {name:'M', w:3.2}, {name:'L', w:5}];   // px at 1440 wide
const HL_WIDTH = 22, HL_ALPHA = 0.35, ERASE_R = 14;
const INK_KEY = 'phys1034-ink:' + location.pathname;

var inkHookFn = null;   // a var, so redrawAll can test it before this section has run
const ink = {
  on:false, board:false, tool:'pen', colour:'red', size:1,
  pages:{},            // page key -> {strokes:[], undo:[]}
  cur:null,            // stroke being drawn
  erasing:false, lastPen:0
};

const inkBoard = document.createElement('div');
inkBoard.className = 'ink-board';
inkBoard.innerHTML = '<span class="ink-board-label"></span>';
const inkBase = document.createElement('canvas');
inkBase.className = 'ink-layer';
const inkLive = document.createElement('canvas');
inkLive.className = 'ink-layer ink-live';
inkLive.setAttribute('aria-label', 'Writing surface');
const inkBar = document.createElement('div');
inkBar.className = 'ink-bar';
inkBar.setAttribute('role', 'toolbar');
inkBar.setAttribute('aria-label', 'Pen');
inkBar.innerHTML =
  INK_ORDER.map((c, i) => `<button class="ink-swatch" data-colour="${c}" title="${c === 'ink' ? 'black' : c} (${i + 1})" aria-label="${c === 'ink' ? 'black' : c} pen"><span></span></button>`).join('') +
  '<span class="ink-sep"></span>' +
  '<button data-tool="hl" title="Highlighter (H)">highlight</button>' +
  '<button data-tool="eraser" title="Eraser (E)">eraser</button>' +
  '<button data-act="size" title="Pen size (S)">size M</button>' +
  '<span class="ink-sep"></span>' +
  '<button data-act="undo" title="Undo (Z)">undo</button>' +
  '<button data-act="clear" title="Clear this slide (C)">clear</button>' +
  '<button data-act="board" title="Blank board for this slide (B)">board</button>' +
  '<button data-act="done" class="ink-done" title="Leave pen mode (Esc or P)">done</button>';
document.body.append(inkBoard, inkBase, inkLive, inkBar);

function inkPageKey(){ return (ink.board ? 'b' : 's') + idx; }
function inkPage(){
  const k = inkPageKey();
  return ink.pages[k] || (ink.pages[k] = {strokes:[], undo:[]});
}
function inkSave(){
  clearTimeout(inkSave.t);
  inkSave.t = setTimeout(() => {
    const out = {};
    for (const k in ink.pages) if (ink.pages[k].strokes.length) out[k] = ink.pages[k].strokes;
    try { sessionStorage.setItem(INK_KEY, JSON.stringify(out)); } catch(e){}
  }, 300);
}
try {
  const saved = JSON.parse(sessionStorage.getItem(INK_KEY) || '{}');
  for (const k in saved) if (Array.isArray(saved[k])) ink.pages[k] = {strokes:saved[k], undo:[]};
} catch(e){}

// Strokes are kept in fractions of the window, so they follow a change of
// window size or going full screen.
function inkSize(){
  const dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
  [inkBase, inkLive].forEach(c => {
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    c.style.width = W + 'px'; c.style.height = H + 'px';
    c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  });
}
function inkColour(s){
  if (s.h) return document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches) ? '#e9c430' : '#ffd400';
  return css(INK_COLOURS[s.c] || '--ink');
}
function inkDraw(ctx, s){
  const W = innerWidth, H = innerHeight, p = s.p, n = p.length;
  if (!n) return;
  const X = i => p[i][0] * W, Y = i => p[i][1] * H;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = inkColour(s);
  if (s.h){
    // one path at one width, so the highlighter does not darken where it overlaps itself
    ctx.globalAlpha = HL_ALPHA;
    ctx.lineWidth = s.w * W;
    ctx.beginPath(); ctx.moveTo(X(0), Y(0));
    if (n === 1) ctx.lineTo(X(0) + 0.1, Y(0));
    for (let i = 1; i < n; i++) ctx.lineTo(X(i), Y(i));
    ctx.stroke(); ctx.restore(); return;
  }
  const lw = i => s.w * W * (0.35 + 1.3 * p[i][2]);
  if (n === 1){ ctx.beginPath(); ctx.arc(X(0), Y(0), lw(0) / 2, 0, 2 * Math.PI); ctx.fill(); ctx.restore(); return; }
  // smooth through the midpoints; each piece takes the pressure at its control point
  const mx = i => (X(i - 1) + X(i)) / 2, my = i => (Y(i - 1) + Y(i)) / 2;
  ctx.beginPath(); ctx.lineWidth = lw(0); ctx.moveTo(X(0), Y(0)); ctx.lineTo(mx(1), my(1)); ctx.stroke();
  for (let i = 1; i < n - 1; i++){
    ctx.beginPath(); ctx.lineWidth = lw(i);
    ctx.moveTo(mx(i), my(i)); ctx.quadraticCurveTo(X(i), Y(i), mx(i + 1), my(i + 1)); ctx.stroke();
  }
  ctx.beginPath(); ctx.lineWidth = lw(n - 1); ctx.moveTo(mx(n - 1), my(n - 1)); ctx.lineTo(X(n - 1), Y(n - 1)); ctx.stroke();
  ctx.restore();
}
function inkRedraw(){
  const ctx = inkBase.getContext('2d');
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const pg = ink.pages[inkPageKey()];
  if (pg) pg.strokes.forEach(s => inkDraw(ctx, s));
  inkLiveRedraw();
}
function inkLiveRedraw(){
  const ctx = inkLive.getContext('2d');
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  if (ink.cur) inkDraw(ctx, ink.cur);
}
let inkFrame = 0;
function inkLiveSoon(){ if (!inkFrame) inkFrame = requestAnimationFrame(() => { inkFrame = 0; inkLiveRedraw(); }); }

function inkUi(){
  document.body.classList.toggle('ink-on', ink.on);
  document.body.classList.toggle('ink-erase', ink.on && ink.tool === 'eraser');
  inkBoard.classList.toggle('open', ink.board);
  inkBoard.querySelector('.ink-board-label').textContent = 'Board · slide ' + (idx + 1);
  inkBar.querySelectorAll('.ink-swatch').forEach(b => {
    b.querySelector('span').style.background = css(INK_COLOURS[b.dataset.colour]);
    b.classList.toggle('active', ink.tool === 'pen' && b.dataset.colour === ink.colour);
  });
  inkBar.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', ink.tool === b.dataset.tool));
  inkBar.querySelector('[data-act="size"]').textContent = 'size ' + INK_SIZES[ink.size].name;
  inkBar.querySelector('[data-act="board"]').classList.toggle('active', ink.board);
  const pb = $('pen-btn');
  if (pb){ pb.classList.toggle('active', ink.on); pb.setAttribute('aria-pressed', ink.on); }
}
function inkSetMode(on){
  ink.on = on;
  if (!on){ ink.cur = null; ink.erasing = false; if (ink.board){ ink.board = false; inkRedraw(); } }
  inkUi(); inkLiveRedraw();
}
function inkSetBoard(on){
  ink.board = on;
  if (on && !ink.on) ink.on = true;
  inkRedraw(); inkUi();
}
// Called by show() whenever the slide changes.
function inkShow(){
  ink.cur = null;
  if (ink.board) ink.board = false;
  inkRedraw(); inkUi();
}

function inkPoint(e){
  const pr = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
  return [+(e.clientX / innerWidth).toFixed(5), +(e.clientY / innerHeight).toFixed(5), +Math.min(1, Math.max(0.05, pr)).toFixed(3)];
}
function inkDist2(px, py, ax, ay, bx, by){
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx - px, qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}
function inkEraseAt(e){
  const pg = inkPage(), W = innerWidth, H = innerHeight, x = e.clientX, y = e.clientY;
  const gone = [];
  pg.strokes = pg.strokes.filter((s, k) => {
    const r = ERASE_R + s.w * W / 2, r2 = r * r, p = s.p;
    let hit = false;
    for (let i = 0; i < p.length && !hit; i++){
      const a = p[i], b = p[Math.min(i + 1, p.length - 1)];
      hit = inkDist2(x, y, a[0] * W, a[1] * H, b[0] * W, b[1] * H) <= r2;
    }
    if (hit) gone.push([k, s]);
    return !hit;
  });
  if (gone.length){ pg.undo.push({erase:gone}); inkRedraw(); inkSave(); }
}
function inkUndo(){
  const pg = inkPage(), a = pg.undo.pop();
  if (!a) return;
  if (a.add) pg.strokes.splice(pg.strokes.indexOf(a.add), 1);
  else if (a.erase) a.erase.slice().sort((u, v) => u[0] - v[0]).forEach(([k, s]) => pg.strokes.splice(k, 0, s));
  else if (a.clear) pg.strokes = a.clear;
  inkRedraw(); inkSave();
}
function inkClear(){
  const pg = inkPage();
  if (!pg.strokes.length) return;
  pg.undo.push({clear:pg.strokes});
  pg.strokes = [];
  inkRedraw(); inkSave();
}

function inkWantsErase(e){
  return ink.tool === 'eraser' || (e.pointerType === 'pen' && (e.buttons & 32 || e.buttons & 2 || e.button === 5));
}
inkLive.addEventListener('pointerdown', e => {
  if (!ink.on) return;
  if (e.pointerType === 'pen') ink.lastPen = Date.now();
  else if (e.pointerType === 'touch' && Date.now() - ink.lastPen < 3000) return;   // a palm resting while the pen writes
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  try { inkLive.setPointerCapture(e.pointerId); } catch(err){}
  if (inkWantsErase(e)){ ink.erasing = true; inkEraseAt(e); return; }
  const hl = ink.tool === 'hl';
  ink.cur = {c:ink.colour, h:hl ? 1 : 0, w:+((hl ? HL_WIDTH : INK_SIZES[ink.size].w) / 1440).toFixed(5), p:[inkPoint(e)], id:e.pointerId};
  inkLiveSoon();
});
inkLive.addEventListener('pointermove', e => {
  if (!ink.on) return;
  if (e.pointerType === 'pen') ink.lastPen = Date.now();
  if (ink.erasing){ inkEraseAt(e); return; }
  if (!ink.cur || ink.cur.id !== e.pointerId) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  (evs.length ? evs : [e]).forEach(ev => {
    const q = inkPoint(ev), last = ink.cur.p[ink.cur.p.length - 1];
    if (Math.abs(q[0] - last[0]) * innerWidth + Math.abs(q[1] - last[1]) * innerHeight >= 0.75) ink.cur.p.push(q);
  });
  inkLiveSoon();
});
function inkEnd(e){
  if (ink.erasing){ ink.erasing = false; return; }
  if (!ink.cur || ink.cur.id !== e.pointerId) return;
  const s = ink.cur; delete s.id; ink.cur = null;
  const pg = inkPage();
  pg.strokes.push(s); pg.undo.push({add:s});
  inkDraw(inkBase.getContext('2d'), s);
  inkLiveRedraw(); inkSave();
}
inkLive.addEventListener('pointerup', inkEnd);
inkLive.addEventListener('pointercancel', inkEnd);
inkLive.addEventListener('contextmenu', e => { if (ink.on) e.preventDefault(); });

inkBar.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.colour){ ink.colour = b.dataset.colour; ink.tool = 'pen'; }
  else if (b.dataset.tool) ink.tool = ink.tool === b.dataset.tool ? 'pen' : b.dataset.tool;
  else if (b.dataset.act === 'size') ink.size = (ink.size + 1) % INK_SIZES.length;
  else if (b.dataset.act === 'undo') inkUndo();
  else if (b.dataset.act === 'clear') inkClear();
  else if (b.dataset.act === 'board') inkSetBoard(!ink.board);
  else if (b.dataset.act === 'done') inkSetMode(false);
  b.blur();
  inkUi();
});

// Pen keys are read before the deck's own keys, so Esc leaves pen mode
// rather than opening the outline.
window.addEventListener('keydown', e => {
  const t = e.target;
  if (t.matches && t.matches('input, select, textarea, canvas[tabindex]')) return;
  if (outlineEl.classList.contains('open')) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && k === 'z' && ink.on){ e.preventDefault(); inkUndo(); return; }
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (k === 'p'){ e.preventDefault(); inkSetMode(!ink.on); return; }
  if (k === 'b'){ e.preventDefault(); inkSetBoard(!ink.board); return; }
  if (!ink.on) return;
  let hit = true;
  if (k === 'Escape'){ if (ink.board) inkSetBoard(false); else inkSetMode(false); }
  else if (k >= '1' && k <= '4'){ ink.colour = INK_ORDER[+k - 1]; ink.tool = 'pen'; }
  else if (k === 'h') ink.tool = ink.tool === 'hl' ? 'pen' : 'hl';
  else if (k === 'e') ink.tool = ink.tool === 'eraser' ? 'pen' : 'eraser';
  else if (k === 's') ink.size = (ink.size + 1) % INK_SIZES.length;
  else if (k === 'z' || k === 'Backspace') inkUndo();
  else if (k === 'c') inkClear();
  else hit = false;
  if (hit){ e.preventDefault(); e.stopImmediatePropagation(); inkUi(); }
}, true);

window.addEventListener('resize', () => { inkSize(); inkRedraw(); });
$('pen-btn').addEventListener('click', e => { inkSetMode(!ink.on); e.currentTarget.blur(); });
inkSize();
inkHookFn = () => { inkRedraw(); inkUi(); };   // redrawAll: theme change, fonts, resize

// ------------------------------------------------------------
// Public API; start once the deck's widget script has run
// ------------------------------------------------------------
window.PHYS = {widget, Plot, bind, val, chips, drag, css, fmt, typeset, $, redrawAll, fit,
  get index(){ return idx; }, show};

// ------------------------------------------------------------
// Reset: each demonstration slide gets a button that returns it to the
// state it opened in (the source figure's), recorded once at start-up.
// ------------------------------------------------------------
function setupDemos(){
  slides.filter(s => s.dataset.widget).forEach(s => {
    const inputs = Array.from(s.querySelectorAll('input, select'));
    const init = inputs.map(el => el.type === 'checkbox' ? el.checked : el.value);
    // on/off buttons (regime cards are left out: they follow the slider)
    const toggles = Array.from(s.querySelectorAll('button[aria-pressed]:not(.regime-card)'));
    const pressed = toggles.map(b => b.getAttribute('aria-pressed'));
    const groups = Array.from(s.querySelectorAll('.chips')).map(g => g.querySelector('.chip.active')).filter(Boolean);
    const btn = document.createElement('button');
    btn.className = 'reset-btn';
    btn.type = 'button';
    btn.title = 'Return this demonstration to its starting state';
    btn.textContent = '↺ reset';
    btn.addEventListener('click', () => {
      toggles.forEach((b, i) => { if (b.getAttribute('aria-pressed') !== pressed[i]) b.click(); });
      groups.forEach(c => { if (!c.hasAttribute('aria-pressed')) c.click(); });
      inputs.forEach((el, i) => {
        if (el.type === 'checkbox'){ if (el.checked !== init[i]){ el.checked = init[i]; el.dispatchEvent(new Event('change', {bubbles:true})); } }
        else { el.value = init[i]; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true})); }
      });
      slideWidgets(s).forEach(w => w.draw && w.draw());
      fit(s);
    });
    const eb = s.querySelector('.eyebrow');
    if (eb) eb.appendChild(btn);
    // readouts and verdicts are announced as they change
    s.querySelectorAll('.readout, .verdict').forEach(el => el.setAttribute('aria-live', 'polite'));
  });
}

function start(){
  setupDemos();
  const i = slideFromHash();
  show(i >= 0 ? i : 0, {back:i >= 0});
  redrawAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);
}
if (document.readyState === 'complete') setTimeout(start, 0);
else window.addEventListener('load', start);
})();
