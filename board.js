/* manexboard: our own drawn polar plot (SVG), styled like a maneuvering board. No scanned image.
   Guide at the centre, 10 range rings whose labels follow the selected scale, bearing ticks every 1/5/10 deg,
   labels 0-350, dotted radials every 10 deg. */
window.ManexBoard = (function(){
const NS = 'http://www.w3.org/2000/svg', GREEN = '#2e7d32', RING_DIV = 2.3;   // outer ring radius = screen width / 2.3
const fmt = v => { const s = (Math.round(v*100)/100).toString(); return s; };
function el(name, attrs, text){ const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text!==undefined) e.textContent = text; return e; }

/* w,h = canvas size in px; R = outer ring radius = w/2.15 (matches the distance scale used by the maths) */
function render(svg, w, h, scale, headingUp){
  headingUp = ((headingUp || 0) % 360 + 360) % 360;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('width', w); svg.setAttribute('height', h);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const cx = w/2, cy = h/2, R = w/RING_DIV, g = el('g', {fill:'none', stroke:GREEN});
  svg.appendChild(g);
  const ang = brg => (brg - headingUp)*Math.PI/180;                 // true bearing -> screen angle from up
  // radials every 10 deg true (dotted); solid on 0/90/180/270 true
  for (let b = 0; b < 360; b += 10){
    const a = ang(b), sx = Math.sin(a), sy = -Math.cos(a), r0 = R*0.115;
    g.appendChild(el('line', {x1:cx+sx*r0, y1:cy+sy*r0, x2:cx+sx*R, y2:cy+sy*R,
      'stroke-width': b%90===0 ? 0.9 : 0.8, 'stroke-dasharray': b%90===0 ? '' : '1 3', opacity: b%90===0 ? .7 : .8}));
  }
  // 10 range rings: inner and outer solid, others dotted
  for (let i = 1; i <= 10; i++){
    g.appendChild(el('circle', {cx, cy, r: R*i/10, 'stroke-width': (i===1||i===10) ? 1.4 : 0.8,
      'stroke-dasharray': (i===1||i===10) ? '' : '1 3', opacity: .85}));
  }
  // bearing ticks around the outer ring: 1 deg short, 5 deg medium, 10 deg long
  for (let b = 0; b < 360; b++){
    const a = ang(b), sx = Math.sin(a), sy = -Math.cos(a), len = b%10===0 ? 9 : b%5===0 ? 6 : 3.5;
    g.appendChild(el('line', {x1:cx+sx*R, y1:cy+sy*R, x2:cx+sx*(R+len), y2:cy+sy*(R+len), 'stroke-width': b%10===0 ? 1 : 0.6}));
  }
  const t = el('g', {fill:GREEN, stroke:'none', 'font-family':'Roboto,Arial,sans-serif'}); svg.appendChild(t);
  // bearing labels 000-350 every 10 deg, just outside the ticks
  for (let b = 0; b < 360; b += 10){
    const a = ang(b), rr = R + 13;
    t.appendChild(el('text', {x: cx+Math.sin(a)*rr, y: cy-Math.cos(a)*rr + 3, 'text-anchor':'middle', 'font-size':8.5, 'font-weight': b%90===0 ? 700 : 400}, String(b)));
  }
  // range-ring labels follow the selected scale (Scale = value of the outer ring in cables; 10 cables = 1 nm)
  const nm = scale > 9, unit = nm ? ' nm' : ' c';
  for (let i = 1; i <= 10; i++){
    const v = scale*i/10, shown = nm ? v/10 : v;
    if (i === 1 && R*0.1 < 11) continue;                       // keep the centre uncluttered on tiny screens
    t.appendChild(el('text', {x: cx+3, y: cy - R*i/10 + 8.5, 'font-size':7.5, 'text-anchor':'start', opacity:.95}, fmt(shown) + (i===10 ? unit : '')));
  }
  // guide centre point
  const c = el('g', {stroke:'#b71c1c', 'stroke-width':1.2, fill:'none'}); svg.appendChild(c);
  c.appendChild(el('line', {x1:cx-7, y1:cy, x2:cx+7, y2:cy})); c.appendChild(el('line', {x1:cx, y1:cy-7, x2:cx, y2:cy+7}));
  c.appendChild(el('circle', {cx, cy, r:2.2, fill:'#b71c1c', stroke:'none'}));
  // title + scale legend (bottom strip)
  t.appendChild(el('text', {x:cx, y:11, 'text-anchor':'middle', 'font-size':9.5, 'font-weight':700, 'letter-spacing':1.5}, 'MANEUVERING BOARD'));
  t.appendChild(el('text', {x:8, y:h-8, 'font-size':8.5}, 'Rings: ' + (nm ? fmt(scale/100)+' nm' : fmt(scale/10)+' c') + ' each  |  ' + (headingUp ? ('Top = guide course '+String(Math.round(headingUp)%360).padStart(3,'0')+"\u00b0") : 'Top = north (000)') + '  |  true bearings'));
  return {cx, cy, R};
}

/* ---- speed triangle (training aid) ----
   e = board centre, r = tip of guide velocity, m = tip of own velocity.  e->r guide, r->m relative motion, e->m own.
   o = {w,h, speedOut (knots at outer ring), gc, sg, ss, vx, vy (own velocity, knots, course-up frame), rel (relative speed kn),
        relDir (true dir of the move), steer, from:{x,y}, to:{x,y} (px), distNm}                                         */
function renderTriangle(svg, o){
  const {w, h} = o;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('width', w); svg.setAttribute('height', h);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  if (!o.show) return;
  const cx = w/2, cy = h/2, R = w/RING_DIV, k = R/o.speedOut;                 // px per knot
  const P = (vx, vy) => [cx + vx*k, cy - vy*k];
  const defs = el('defs', {}); svg.appendChild(defs);
  for (const [id, col] of [['arR','#c62828'], ['arB','#111'], ['arG','#1565c0'], ['arM','#6a1b9a']]){
    const m = el('marker', {id, viewBox:'0 0 10 10', refX:9, refY:5, markerWidth:7, markerHeight:7, orient:'auto-start-reverse'});
    m.appendChild(el('path', {d:'M0 0 L10 5 L0 10 z', fill:col})); defs.appendChild(m);
  }
  // speed circles with their own scale (blue); the stationing-speed circle is highlighted
  const step = [1,2,5,10,20].find(s => o.speedOut/s <= 8) || 20;
  const sc = el('g', {fill:'none', stroke:'#1565c0', 'stroke-width':0.7, opacity:.55}); svg.appendChild(sc);
  const st = el('g', {fill:'#1565c0', stroke:'none', 'font-size':7.5, 'font-family':'Roboto,Arial,sans-serif'}); svg.appendChild(st);
  for (let v = step; v <= o.speedOut + 1e-9; v += step){
    sc.appendChild(el('circle', {cx, cy, r: v*k, 'stroke-dasharray':'4 2 1 2'}));
    const a = 135*Math.PI/180; st.appendChild(el('text', {x: cx+Math.sin(a)*v*k + 2, y: cy-Math.cos(a)*v*k + 3, 'text-anchor':'start'}, v + (v+step>o.speedOut+1e-9 ? ' kn' : '')));
  }
  svg.appendChild(el('circle', {cx, cy, r:o.ss*k, fill:'none', stroke:'#111', 'stroke-width':1.3, 'stroke-dasharray':'6 3'}));
  // relative movement line, old -> new position
  const mv = el('g', {}); svg.appendChild(mv);
  mv.appendChild(el('line', {x1:o.from.x, y1:o.from.y, x2:o.to.x, y2:o.to.y, stroke:'#1565c0', 'stroke-width':1.8, 'stroke-dasharray':'7 4', 'marker-end':'url(#arG)'}));
  mv.appendChild(el('circle', {cx:o.from.x, cy:o.from.y, r:3, fill:'#9e9e9e', stroke:'#555', 'stroke-width':.8}));
  // vectors
  const [rx, ry] = P(o.vgx!=null?o.vgx:0, o.vgy!=null?o.vgy:o.sg), [mx, my] = P(o.vx, o.vy);
  const vec = (x1,y1,x2,y2,col,mk,dash,wd) => svg.appendChild(el('line', {x1,y1,x2,y2,stroke:col,'stroke-width':wd||2.2,'stroke-dasharray':dash||'', 'marker-end':`url(#${mk})`}));
  vec(cx, cy, rx, ry, '#c62828', 'arR');
  vec(rx, ry, mx, my, '#6a1b9a', 'arM', '6 3');
  vec(cx, cy, mx, my, '#111', 'arB');
  const lab = svg.appendChild(el('g', {'font-family':'Roboto,Arial,sans-serif', 'font-size':9, 'font-weight':700, 'text-anchor':'middle', 'paint-order':'stroke', stroke:'#fff', 'stroke-width':3, 'stroke-linejoin':'round'}));
  const pad = n => String(Math.round(n) % 360).padStart(3, '0');
  const at = (x, y, anchor, txt, col) => lab.appendChild(el('text', {x, y, 'text-anchor':anchor, fill:col}, txt));
  const mid = (x1,y1,x2,y2) => [(x1+x2)/2, (y1+y2)/2];
  const [gx, gy] = mid(cx,cy,rx,ry), [ox, oy] = mid(cx,cy,mx,my), [vx2, vy2] = mid(o.from.x,o.from.y,o.to.x,o.to.y);
  const ownLeft = mx <= rx;                                                 // which side own vector leans to
  at(rx + 9, gy + 3, 'start', `e\u2192r guide ${pad(o.gc)}\u00b0 ${+o.sg.toFixed(1)} kn`, '#c62828');
  at(ownLeft ? ox - 9 : ox + 9, oy + 3, ownLeft ? 'end' : 'start', `e\u2192m own ${pad(o.steer)}\u00b0 ${+o.ss.toFixed(1)} kn`, '#111');
  at(ownLeft ? mx - 9 : mx + 9, my - 8, ownLeft ? 'end' : 'start', `r\u2192m ${pad(o.relDir)}\u00b0 ${+o.rel.toFixed(1)} kn`, '#6a1b9a');
  at(vx2 - 9, vy2 + 14, 'end', `move ${o.distNm.toFixed(2)} nm ${pad(o.relDir)}\u00b0`, '#1565c0');
  // points e, r, m
  for (const [x, y, name, col] of [[cx,cy,'e','#111'], [rx,ry,'r','#c62828'], [mx,my,'m','#111']]){
    svg.appendChild(el('circle', {cx:x, cy:y, r:2.6, fill:col}));
    lab.appendChild(el('text', {x:x+(name==='e'?-8:(name==='m'&&mx<=rx?6:-9)), y:y+(name==='e'?14:-4), fill:col, 'font-size':11}, name));
  }
  const cap = el('text', {x:w-8, y:h-8, 'text-anchor':'end', 'font-size':8.5, fill:'#1565c0', 'font-family':'Roboto,Arial,sans-serif'},
    `Speed circles: ${+step.toFixed(2)} kn apart (outer ring ${o.speedOut} kn)`);
  svg.appendChild(cap);
}
return {render, renderTriangle, RING_DIV};
})();
