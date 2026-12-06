'use strict';
/* manexboard (rebuild of the App Inventor "ManexBoard" v1.4). Single screen. All logic is local: no server calls. */
(function(){
const CFG = window.MANEX_CONFIG, CALC = window.ManexCalc, BOARD = window.ManexBoard;
const FIX = CFG.fixBugs !== false, ORIGINAL = CFG.method === 'original';
const $ = id => document.getElementById(id);
const rad = d => d*Math.PI/180, deg = r => r*180/Math.PI;   // App Inventor trig works in degrees
const norm360 = CALC.norm360;

/* ---- TinyDB1 -> localStorage ---- */
const DB = {
  get(k, dflt){ const v = localStorage.getItem('manexboard:'+k); return v===null ? dflt : JSON.parse(v); },
  set(k, v){ localStorage.setItem('manexboard:'+k, JSON.stringify(v)); }
};

/* ---- globals (names/defaults as in the blocks) ---- */
let GuideCourseRaw = '000', GuideSpeed = 10, GuideCourse = 0, ShipX = 0, StationingSpeed = 25, ShipY = 0, Steer = 0, Scale = 2.5;
let speedMode = DB.get('speedMode','stationing');
let northUp = DB.get('northUp', false);
let ownStbd = 0, ownAhead = 0, startStbd = 0, startAhead = 0;
let moved = false, triOn = DB.get('triOn', true), speedScaleSel = DB.get('speedScaleSel', 0), lastSolve = null;   // speedScaleSel 0 = auto, else knots at outer ring
// moved = has own ship been dragged since the last Execute?
const SCALES = [1.5, 2.5, 5, 10, 50, 100];                         // ListPicker index 1..6
const SCALE_LABELS = ['1.5 c','2.5 c','5 c','1 nm','5 nm','10 nm'];

const canvas = $('Canvas1'), own = $('OwnShipSprite'), guide = $('GuideShipSprite'), grey = $('GreyShipSprite');
const boardBox = () => ({w: canvas.clientWidth, h: canvas.clientHeight});
const W = () => boardBox().w || $('screen').clientWidth;           // board width, used as the plotting scale
const pos = el => ({x: parseFloat(el.style.left)||0, y: parseFloat(el.style.top)||0});
const moveTo = (el,x,y) => { el.style.left = x+'px'; el.style.top = y+'px'; };
function isPhonePortrait(){
  return matchMedia('(max-width:767px)').matches && matchMedia('(orientation: portrait)').matches;
}
function isStackedBoard(){
  return !matchMedia('(orientation: landscape) and (min-width:700px)').matches;
}
function sizeBoard(){
  const col = $('boardCol');
  if (!col || $('workspace').hidden) return;
  const bearing = $('bearingRow'), result = $('resultRow');
  const resetBoxes = () => {
    if (bearing) bearing.style.minHeight = '';
    if (result) result.style.minHeight = '';
  };
  if (isStackedBoard()){
    // Bearing and STEER boxes get equal height, above and below the board.
    // Leftover after a square (or full-width) board is split evenly between them.
    resetBoxes();
    const vh = document.documentElement.clientHeight, vw = document.documentElement.clientWidth;
    const barH = $('actionbar').getBoundingClientRect().height;
    const footH = $('disclaimer').getBoundingClientRect().height;
    const topH = $('controlsTop').getBoundingClientRect().height;
    const botH = $('controlsBottom').getBoundingClientRect().height;
    const bearNat = bearing ? Math.ceil(bearing.getBoundingClientRect().height) : 0;
    const resNat = result ? Math.ceil(result.getBoundingClientRect().height) : 0;
    const boxMin = Math.max(bearNat, resNat, 1);
    let leftover = Math.floor(vh - barH - footH - topH - botH - 2*boxMin) - 1;
    leftover = Math.max(0, leftover);
    const boardW = isPhonePortrait() ? vw : ($('workspace').clientWidth || vw);
    // Outer ring radius is width/RING_DIV; keep enough height for the ring plus the title/caption.
    const ringMinH = Math.ceil(2 * (boardW / (BOARD.RING_DIV || 2.3)) + 28);
    let nw, nh;
    if (isPhonePortrait() && leftover < ringMinH){
      // Not enough height for a full-width ring (small phones): shrink to a square that fits.
      const side = Math.max(80, leftover);
      nw = nh = side;
    } else if (isPhonePortrait()){
      nw = Math.floor(boardW);
      nh = Math.floor(Math.min(boardW, leftover));
    } else {
      const side = Math.max(80, Math.min(boardW, leftover));
      nw = nh = side;
    }
    const extra = Math.max(0, leftover - nh);
    const boxH = boxMin + Math.floor(extra / 2);
    if (bearing) bearing.style.minHeight = boxH + 'px';
    if (result) result.style.minHeight = boxH + 'px';
    if (canvas.style.width===nw+'px' && canvas.style.height===nh+'px') return;
    canvas.style.width = nw+'px';
    canvas.style.height = nh+'px';
    return;
  }
  resetBoxes();
  if (bearing && result){
    const h = Math.max(Math.ceil(bearing.getBoundingClientRect().height), Math.ceil(result.getBoundingClientRect().height));
    bearing.style.minHeight = h+'px';
    result.style.minHeight = h+'px';
  }
  const availW = col.clientWidth, availH = col.clientHeight;
  if (availW < 40 || availH < 40) return;
  const side = Math.floor(Math.min(availW, availH));
  const nw = side, nh = side;
  if (canvas.style.width===nw+'px' && canvas.style.height===nh+'px') return;
  canvas.style.width = nw+'px';
  canvas.style.height = nh+'px';
}
function spriteSize(){
  const w = boardBox().w || 390;
  const h = Math.max(32, Math.round(w*46/390));
  return {w: Math.max(10, Math.round(h*15/46)), h};
}

/* ---- Notifier1.ShowMessageDialog ---- */
function showMessageDialog(msg, title, btn){
  $('dialogMsg').textContent = msg; $('dialogTitle').textContent = title; $('dialogBtn').textContent = btn;
  $('dialogScrim').hidden = false;
}
$('dialogBtn').onclick = () => $('dialogScrim').hidden = true;

/* ---- helpers (procedures) ---- */
const SpriteOffsetX = x => x - 6;
const SpriteOffsetY = y => y - 22;
const pad3 = s => { s = String(s); return s.length===1 ? '00'+s : s.length===2 ? '0'+s : s; };   // BearingTextOut
const num = s => (s.trim()==='' || isNaN(Number(s))) ? NaN : Number(s);
const cablesPerPx = () => Scale / ((boardBox().w||W())/BOARD.RING_DIV);  // outer ring = Scale cables
const calDistance = (x1,y1,x2,y2) => (Math.hypot(x1-x2, y1-y2) * cablesPerPx()).toFixed(2);
const calGuideBearing = (x1,y1,x2,y2) => {                         // true bearing of own ship from the guide
  let b = GuideCourse + Math.round(deg(Math.atan2(x1-x2, y1-y2)));
  if (FIX) return norm360(b);                                      // fix: always 0-359
  return b < 0 ? b + 360 : b;                                      // original: could show 360+
};
function TimeTextOut(t){                                           // minutes -> text (carry 60 s into the next minute)
  if (!isFinite(t) || t < 0) t = 0;
  let sec = Math.round(t*60), min = Math.floor(sec/60); sec = sec % 60;
  if (min >= 1) return min+' min : '+(sec<10 ? '0' : '')+sec+' sec';
  return (sec<10 ? '0' : '')+sec+' sec';
}
const scaleText = () => 'Board Scale ' + (Scale>9 ? (Scale/10)+' nm' : Scale+' cables');


const guideCenter = () => { const b=boardBox(); return {x: b.w/2, y: b.h/2}; };
const pxPerCable = () => (boardBox().w||W())/BOARD.RING_DIV / Scale;
function placeSprite(el, stbd, ahead, headingTrue){
  const p = CALC.tacToScreen(stbd, ahead, GuideCourse, northUp, pxPerCable(), guideCenter());
  const s = spriteSize();
  el.style.width = s.w+'px'; el.style.height = s.h+'px';
  const screenHdg = northUp ? headingTrue : norm360(headingTrue - GuideCourse);
  const {w,h} = boardBox();
  const rad = screenHdg*Math.PI/180, cA = Math.abs(Math.cos(rad)), sA = Math.abs(Math.sin(rad));
  const hw = (s.w*cA + s.h*sA)/2, hh = (s.w*sA + s.h*cA)/2, pad = 2;
  const cx = Math.min(Math.max(p.x, pad+hw), Math.max(pad+hw, (w||0) - pad - hw));
  const cy = Math.min(Math.max(p.y, pad+hh), Math.max(pad+hh, (h||0) - pad - hh));
  moveTo(el, cx - s.w/2, cy - s.h/2);
  el.style.transform = 'rotate('+screenHdg+'deg)';
}
function placeAll(){
  placeSprite(guide, 0, 0, GuideCourse);
  placeSprite(own, ownStbd, ownAhead, GuideCourse);
  placeSprite(grey, startStbd, startAhead, GuideCourse);
}
function tacOf(el){                                                  // sprite centre -> tactical cables
  const c = guideCenter(), p = pos(el);
  return CALC.screenToTac(p.x+7-c.x, p.y+23-c.y, GuideCourse, northUp, pxPerCable());
}
function headingUp(){ return northUp ? 0 : GuideCourse; }
function refreshOrient(){
  $('ModeCourseUp').setAttribute('aria-pressed', String(!northUp));
  $('ModeNorthUp').setAttribute('aria-pressed', String(northUp));
}
function applyOrient(nu){
  northUp = !!nu; DB.set('northUp', northUp); refreshOrient();
  if (!$('workspace').hidden){ relayout(); updateDragLabels(); }
}
['ModeCourseUp','ModeNorthUp'].forEach(id => $(id).addEventListener('click', () => applyOrient(id==='ModeNorthUp')));
$('TextBoxGuideCourse').addEventListener('input', () => {
  const v = num($('TextBoxGuideCourse').value);
  if (v>=0 && v<360){ GuideCourse = v; GuideCourseRaw = $('TextBoxGuideCourse').value.trim(); if (!$('workspace').hidden){ relayout(); updateDragLabels(); } }
});

/* ---- board drawing ---- */
function drawBoard(){ if ($('workspace').hidden) return; const {w,h}=boardBox(); if (!w||!h) return; BOARD.render($('board'), w, h, Scale, headingUp()); $('track').setAttribute('viewBox', '0 0 '+w+' '+h); updateTrack(); drawTriangle(); }
function updateTrack(){
  const l = $('trackLine'); if (grey.hidden){ l.setAttribute('hidden',''); return; }
  const g = pos(grey), o = pos(own); l.removeAttribute('hidden');
  l.setAttribute('x1', g.x+7); l.setAttribute('y1', g.y+23); l.setAttribute('x2', o.x+7); l.setAttribute('y2', o.y+23);
}


/* ---- speed triangle (training aid, shown after Execute) ---- */
const SPEED_SCALES = [0, 10, 20, 30, 40, 60, 100];                 // knots at the outer ring; 0 = auto

/* ---- speed mode (stationing / equal / division) ---- */
const MODE_LABEL = {stationing:'Stationing', equal:'Equal speed', division:'Division'};
function chosenOwnSpeed(){
  const typedG = num($('TextBoxGuideSpeed').value), typedS = num($('TextBoxStationSpeed').value);
  const sg = Number.isFinite(typedG) ? typedG : GuideSpeed;
  const st = Number.isFinite(typedS) ? typedS : StationingSpeed;
  return {sg, st, ss: CALC.ownSpeed(speedMode, sg, st)};
}
function refreshSpeedMode(){
  const {sg, st, ss} = chosenOwnSpeed();
  const kn = v => Number.isFinite(v) ? (+v.toFixed(1))+' kn' : '—';
  $('ModeStationing').innerHTML = 'Stationing<span class="kn">'+kn(st)+'</span>';
  $('ModeEqual').innerHTML = 'Equal speed<span class="kn">'+kn(sg)+'</span>';
  const divOk = Number.isFinite(st) && st-1 > 0;
  $('ModeDivision').innerHTML = 'Division (st. −1 kn)<span class="kn">'+(divOk ? kn(st-1) : 'n/a')+'</span>';
  $('ModeDivision').disabled = !divOk;
  ['stationing','equal','division'].forEach(m => {
    const b = document.querySelector('.segbtn[data-mode="'+m+'"]');
    b.setAttribute('aria-pressed', String(speedMode===m));
  });
}
document.querySelectorAll('#SpeedMode .segbtn').forEach(b => b.addEventListener('click', () => {
  if (b.disabled) return;
  speedMode = b.dataset.mode; DB.set('speedMode', speedMode); refreshSpeedMode();
}));
['TextBoxGuideSpeed','TextBoxStationSpeed'].forEach(id => {
  $(id).addEventListener('input', refreshSpeedMode);
  $(id).addEventListener('change', refreshSpeedMode);
});

function autoSpeedScale(){ const need = Math.max(GuideSpeed, chosenOwnSpeed().ss, 0) * 1.15; return [5,10,20,30,40,60,100,150].find(s => s >= need) || 150; }
function speedOut(){ return speedScaleSel || autoSpeedScale(); }
function drawTriangle(){
  const show = triOn && !!lastSolve && !$('workspace').hidden, {w,h}=boardBox(), s = lastSolve;
  const o = {show, w, h};
  if (show){
    const rel = s.res.rel * Math.PI/180, gc = s.input.gc, ss = s.input.ss;
    const v = CALC.velToPlot(ss*Math.sin(rel), ss*Math.cos(rel), gc, northUp);
    const vg = CALC.velToPlot(0, s.input.sg, gc, northUp);
    const k = pxPerCable(), c = guideCenter();
    const from = CALC.tacToScreen(s.input.from.x, s.input.from.y, gc, northUp, k, c);
    const to = CALC.tacToScreen(s.input.to.x, s.input.to.y, gc, northUp, k, c);
    Object.assign(o, {speedOut: speedOut(), gc, sg: s.input.sg, ss,
      vx: v.vx, vy: v.vy, vgx: vg.vx, vgy: vg.vy, rel: s.res.relSpeed,
      relDir: norm360(gc + deg(Math.atan2(s.input.to.x - s.input.from.x, s.input.to.y - s.input.from.y))),
      steer: s.res.steer, from, to, distNm: s.res.distNm});
  }
  BOARD.renderTriangle($('tri'), o);
  $('ButtonTriangle').textContent = 'Speed triangle: ' + (triOn ? 'ON' : 'OFF');
  $('ButtonSpeedScale').textContent = 'Speed scale: ' + (speedScaleSel ? speedScaleSel + ' kn' : 'Auto (' + autoSpeedScale() + ' kn)');
}
$('ButtonTriangle').onclick = () => { triOn = !triOn; DB.set('triOn', triOn); drawTriangle(); placeAll(); };
$('ButtonSpeedScale').onclick = () => {
  $('pickerTitle').textContent = 'Speed scale: knots at the outer ring';
  const ul = $('pickerList'); ul.innerHTML = '';
  SPEED_SCALES.forEach(v => { const li = document.createElement('li'); li.textContent = v ? v + ' kn' : 'Auto';
    li.onclick = () => { speedScaleSel = v; DB.set('speedScaleSel', v); $('pickerScrim').hidden = true; drawTriangle(); placeAll(); };
    ul.appendChild(li); });
  $('pickerScrim').hidden = false;
};

/* ---- TinyDB recall / store ---- */
function VariableRecall(){
  GuideCourseRaw  = String(DB.get('GuideCourse','000')); GuideCourse = Number(GuideCourseRaw);
  GuideSpeed      = Number(DB.get('GuideSpeed',10));
  StationingSpeed = Number(DB.get('StationingSpeed',25));
  Scale           = Number(DB.get('Scale',2.5));
  if (DB.get('StbdC', null)!==null){ ownStbd = Number(DB.get('StbdC')); ownAhead = Number(DB.get('AheadC')); }
  else { goFormation1(false); }
  startStbd = ownStbd; startAhead = ownAhead;
  $('TextBoxGuideCourse').value = GuideCourseRaw;
  $('TextBoxGuideSpeed').value = GuideSpeed;
  $('TextBoxStationSpeed').value = StationingSpeed;
  refreshSpeedMode();
}
function VariableStore(){
  DB.set('GuideCourse', GuideCourseRaw);
  DB.set('GuideSpeed', GuideSpeed);
  // original bug: saved as "GuideStationingSpeed" but read back from "StationingSpeed" (so it never restored)
  DB.set(FIX ? 'StationingSpeed' : 'GuideStationingSpeed', StationingSpeed);
  DB.set('Scale', Scale);
  DB.set('StbdC', ownStbd); DB.set('AheadC', ownAhead);
}
function VariablesInit(){
  $('workspace').hidden = false;
  if (ORIGINAL) $('SpeedMode').hidden = true;
  refreshSpeedMode(); refreshOrient();
  $('TableArrangement3').hidden = true;
  $('ListPickerScale').textContent = scaleText();
  layoutCanvas();
  requestAnimationFrame(() => { relayout(); });
}
function layoutCanvas(){
  startStbd = ownStbd; startAhead = ownAhead;
  relayout();
}
function syncHeaderVar(){
  const bar = $('actionbar');
  if (!bar) return;
  document.documentElement.style.setProperty('--header-h', Math.round(bar.getBoundingClientRect().height) + 'px');
}
let layoutLock = false;
function relayout(){
  if ($('workspace').hidden || layoutLock) return;
  layoutLock = true;
  try { syncHeaderVar(); sizeBoard(); placeAll(); drawBoard(); }
  finally { layoutLock = false; }
}
function clearSolution(){
  lastSolve = null; moved = false; grey.hidden = true;
  $('Label6').textContent = ''; $('Label9').textContent = ''; $('LabelAlt').textContent = ''; $('LabelAlt').hidden = true;
}
/* Formation 1: 1 nm (10 cables) directly astern of the guide. If the current scale cannot show 1 nm, switch to 5 nm. */
function ensureScaleForFormation1(){
  if (Scale < 10){ Scale = 50; if ($('ListPickerScale')) $('ListPickerScale').textContent = scaleText(); }
}
function goFormation1(store){
  ensureScaleForFormation1();
  ownStbd = 0; ownAhead = -10; startStbd = 0; startAhead = -10;
  if (store!==false){ clearSolution(); updateDragLabels(); relayout(); updateTrack(); VariableStore(); }
}

/* ---- login (Screen1.Initialize / Button5.Click) ---- */
async function sha256(s){
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function startApp(){ document.activeElement && document.activeElement.blur(); VariableRecall(); VariablesInit(); }
$('Button5').onclick = async () => {
  if (await sha256($('PasswordTextBox1').value) === CFG.keyHash){ DB.set('Password', CFG.keyHash); startApp(); }
  else if (FIX){ $('PasswordTextBox1').value = ''; showMessageDialog('That key is not correct. Please try again.','Oops','Ok'); }   // original: silent
};
$('PasswordTextBox1').addEventListener('keydown', e => { if (e.key==='Enter') $('Button5').click(); });
if (DB.get('Password','None') === CFG.keyHash) startApp();

/* ---- ListPickerScale ----
   Changing the board scale used to keep the old position in cables, so a smaller scale
   plotted the ship outside the canvas (it "disappeared"). On a scale pick, place own
   ship at the default station: 180° relative (directly astern; bottom in course-up,
   reciprocal of the guide course in north-up) at the new scale's full range (outer ring). */
function placeOnRangeAstern(){
  ownStbd = 0; ownAhead = -Scale;      // Scale is the outer-ring radius in cables
  startStbd = 0; startAhead = -Scale;
}
function applyBoardScale(newScale){
  Scale = newScale;
  $('ListPickerScale').textContent = scaleText();
  placeOnRangeAstern();
  clearSolution();
  updateDragLabels();
  if (typeof setMenuOpen === 'function') setMenuOpen(false);
  relayout(); updateTrack(); VariableStore();
}
$('ListPickerScale').onclick = () => {
  $('pickerTitle').textContent = 'Select Scale on Manoeuvring Form';
  const ul = $('pickerList'); ul.innerHTML = '';
  SCALE_LABELS.forEach((t,i) => { const li = document.createElement('li'); li.textContent = t;
    li.onclick = () => { $('pickerScrim').hidden = true; applyBoardScale(SCALES[i]); };
    ul.appendChild(li); });
  $('pickerScrim').hidden = false;
};
$('pickerScrim').onclick = e => { if (e.target.id==='pickerScrim') e.target.hidden = true; };

/* ---- OwnShipSprite.Dragged ---- */
function updateDragLabels(){
  const bearing = calGuideBearing(ownStbd, ownAhead, 0, 0);         // tactical: x=stbd, y=ahead (fn adds GuideCourse to atan2(dx,dy))
  const distN = Math.hypot(ownStbd, ownAhead);
  const dist = distN.toFixed(2);
  $('Label7').textContent = 'Bearing-Dist from Guide:';
  $('Label10').textContent = pad3(bearing) + ' - ' + (distN > 9 ? (distN/10).toFixed(2)+' nm' : dist+' c');
}
let dragging = false;
own.addEventListener('pointerdown', e => { dragging = true; own.setPointerCapture(e.pointerId); onDrag(e); e.preventDefault(); });
own.addEventListener('pointermove', e => { if (dragging) onDrag(e); });
own.addEventListener('pointerup', () => dragging = false);
own.addEventListener('pointercancel', () => dragging = false);
function onDrag(e){
  const r = canvas.getBoundingClientRect(), s = spriteSize();
  const sx = Math.min(Math.max(e.clientX - r.left, s.w/2), r.width - s.w/2);
  const sy = Math.min(Math.max(e.clientY - r.top, s.h/2), r.height - s.h/2);
  const c = guideCenter();
  const tac = CALC.screenToTac(sx-c.x, sy-c.y, GuideCourse, northUp, pxPerCable());
  ownStbd = tac.x; ownAhead = tac.y;
  grey.hidden = false;
  placeAll();
  moved = true;
  if (lastSolve){ lastSolve = null; drawTriangle(); }
  updateDragLabels(); updateTrack();
}


function setSteerLine(steer, minutes){
  const course = pad3(Math.round(steer) % 360);
  $('Label6').innerHTML = 'STEER <span class="steer-num">'+course+'</span>';
  $('Label9').textContent = 'A Stn in ' + TimeTextOut(isFinite(minutes) ? minutes : 0);
}
/* ---- ButtonExecute.Click ---- */
function validateCorrect(gc, gs, ss){
  if (!(gc >= 0 && gc < 360)) return 'Guide Course: Please enter between 000 to 359';
  if (!(gs >= 0)) return 'Guide Speed: Please enter 0 or more knots';
  if (!(ss > 0)) return 'Station Speed: Please enter more than 0 knots';
  return null;
}
function execute(){
  const gc = num($('TextBoxGuideCourse').value), gs = num($('TextBoxGuideSpeed').value), ss = num($('TextBoxStationSpeed').value);
  if (ORIGINAL){                                                    // the three separate checks of the old blocks
    if (gc < 360 && gc > -1){ GuideCourse = gc; GuideCourseRaw = $('TextBoxGuideCourse').value.trim(); }
    else showMessageDialog('Guide Course: Please enter between 000 to 359','Oops','Ok');
    if (gs < StationingSpeed && gs >= 0) GuideSpeed = gs;
    else showMessageDialog('Guide Speed is more than stationing speed !','Oops','Ok');
    if (ss >= GuideSpeed && ss > 0) StationingSpeed = ss;
    else showMessageDialog('Stationing SpeedLess than guide speed !','Oops','Ok');
  } else {
    const err = validateCorrect(gc, gs, ss);
    if (err){ showMessageDialog(err,'Oops','Ok'); return; }
    GuideCourse = gc; GuideCourseRaw = $('TextBoxGuideCourse').value.trim(); GuideSpeed = gs; StationingSpeed = ss;
  }
  if (FIX && !moved){ showMessageDialog('Drag the black ship to its new position first, then press Execute.','Oops','Ok'); return; }
  placeAll(); drawBoard();                                         // honour a just-typed guide course
  const own = ORIGINAL ? StationingSpeed : chosenOwnSpeed().ss;
  if (!ORIGINAL && !(own > 0)){
    showMessageDialog('Division speed is stationing speed minus 1 kn, which is not more than 0. Enter a higher stationing speed or choose another mode.','Oops','Ok');
    return;
  }
  const input = {gc: GuideCourse, sg: GuideSpeed, ss: own,
    from: {x: startStbd, y: startAhead}, to: {x: ownStbd, y: ownAhead}};
  let res;
  if (ORIGINAL){ res = CALC.solveOriginal(input); }
  else {
    res = CALC.solveCorrect(input);
    if (!res.ok){
      $('Label6').textContent = 'NO SOLUTION'; $('Label9').textContent = ''; $('LabelAlt').hidden = true; relayout();
      const modeTxt = MODE_LABEL[speedMode] + ' ' + (+own.toFixed(1)) + ' kn';
      showMessageDialog(res.reason==='nomove' ? 'The black ship has not moved from its start position.'
        : 'Cannot reach that position at '+modeTxt+' with the guide making '+GuideSpeed+' kn. Use a higher speed or choose another position.','Oops','Ok');
      return;                                                       // keep ghost + positions so the user can adjust
    }
  }
  Steer = res.steer;
  setSteerLine(res.steer, res.minutes);
  const alt = res.alt; $('LabelAlt').hidden = !alt;
  if (alt){
    $('LabelAlt').innerHTML = 'or STEER <span class="steer-num">'+pad3(Math.round(alt.steer) % 360)+'</span> A Stn in ' + TimeTextOut(alt.minutes) + ' (slower alternative)';
  }
  lastSolve = ORIGINAL ? null : {input, res};
  startStbd = ownStbd; startAhead = ownAhead;
  grey.hidden = true; moved = false; relayout(); updateTrack();
  VariableStore();
}
$('ButtonExecute').onclick = execute;

/* ---- service worker ---- */

/* ---- overflow menu (orientation, scale, triangle, speed scale) ---- */
const menuBtn = $('MenuButton'), menuScrim = $('menuScrim');
function setMenuOpen(open){
  if (!menuBtn || !menuScrim) return;
  menuScrim.hidden = !open;
  menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
if (menuBtn){
  menuBtn.addEventListener('click', e => { e.stopPropagation(); setMenuOpen(menuScrim.hidden); });
}
if (menuScrim){
  menuScrim.addEventListener('click', e => { if (e.target === menuScrim) setMenuOpen(false); });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenuOpen(false); });

syncHeaderVar();
addEventListener('resize', syncHeaderVar);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', {scope: './'}).catch(()=>{});
addEventListener('resize', relayout);
addEventListener('orientationchange', () => setTimeout(relayout, 200));
if (window.ResizeObserver){
  const ro = new ResizeObserver(() => relayout());
  const col = $('boardCol'); if (col) ro.observe(col);
}
$('ButtonReset').onclick = () => goFormation1(true);
})();
