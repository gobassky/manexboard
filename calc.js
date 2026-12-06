/* manexboard maths. Pure functions, no DOM. Works in the browser (window.ManexCalc) and in node.
   Frame: course-up, as the board is drawn. x = to starboard, y = ahead of the guide, units = cables (10 cables = 1 nm).
   Angles in degrees, speeds in knots, times in minutes. */
(function(root){
const rad = d => d*Math.PI/180, deg = r => r*180/Math.PI;
const norm360 = a => ((a % 360) + 360) % 360;

/* Speeds a user may choose for a move (rules): stationing, equal (own = guide), division (stationing - 1 kn). */
function ownSpeed(mode, sg, station){
  if (mode === 'equal') return sg;
  if (mode === 'division') return station - 1;
  return station;
}

/* Correct relative-motion solution (Pub. 217 "change station", guide at centre):
   own velocity = guide velocity + relative velocity, relative velocity parallel to the move D, |own| = stationing speed.
   Speed triangle:  u^2 + 2u(Vg.D^) + Sg^2 - Ss^2 = 0,  u = relative speed along D^ (must be > 0).          */
function solveCorrect({gc, sg, ss, from, to}){
  const dx = to.x - from.x, dy = to.y - from.y, dc = Math.hypot(dx, dy);          // dc cables
  if (dc < 1e-6) return {ok:false, reason:'nomove'};
  if (!(ss > 0)) return {ok:false, reason:'nospeed'};
  const ux = dx/dc, uy = dy/dc, a = sg*uy;                                           // Vg = (0, sg)
  const disc = a*a + ss*ss - sg*sg;
  if (disc < 0) return {ok:false, reason:'toofast', distNm: dc/10};
  const s = Math.sqrt(disc), sols = [];
  // u must be clearly positive: this drops the degenerate equal-speed root (own course = guide course, relative speed 0).
  for (const u of [-a + s, -a - s]) if (u > 1e-6 && !sols.some(q => Math.abs(q.u - u) < 1e-9)){
    const vx = u*ux, vy = sg + u*uy;
    sols.push({u, rel: deg(Math.atan2(vx, vy)), steer: norm360(gc + deg(Math.atan2(vx, vy))), minutes: (dc/10)/u*60});
  }
  if (!sols.length) return {ok:false, reason:'unreachable', distNm: dc/10};
  sols.sort((p,q) => q.u - p.u);                                                      // fastest arrival first
  return Object.assign({ok:true, distNm: dc/10, relSpeed: sols[0].u, alt: sols[1] || null}, sols[0]);
}

/* The original App Inventor blocks (calCourseToSteer), reproduced for comparison. */
function solveOriginal({gc, sg, ss, from, to}){
  const dx = to.x - from.x, dy = to.y - from.y;
  const dc = Math.hypot(dx, dy);
  const theta = deg(Math.atan2(dx, dy));
  const phi = deg(Math.asin(sg*Math.sin(rad(theta))/ss));
  let steer = Math.round(theta - phi + gc);
  if (steer >= 360) steer -= 360; else if (steer < 0) steer += 360;
  const relSpeed = Math.sqrt(sg*sg + ss*ss - 2*sg*ss*Math.cos(rad(phi)));            // <- uses phi (wrong angle)
  return {ok:true, steer, minutes: 60*((dc/relSpeed)/10), relSpeed, distNm: dc/10, alt:null};
}

/* Screen <-> tactical (x = starboard, y = ahead, cables).
   northUp false (course-up): board top = guide course. northUp true: board top = true north.
   k = pixels per cable; origin = guide centre in screen pixels (y down). */
function tacToScreen(stbd, ahead, gc, northUp, k, origin){
  if (!northUp) return {x: origin.x + stbd*k, y: origin.y - ahead*k};
  const r = rad(gc);
  const east = stbd*Math.cos(r) + ahead*Math.sin(r);
  const north = -stbd*Math.sin(r) + ahead*Math.cos(r);
  return {x: origin.x + east*k, y: origin.y - north*k};
}
function screenToTac(dx, dy, gc, northUp, k){
  if (!k) return {x:0, y:0};
  if (!northUp) return {x: dx/k, y: -dy/k};
  const east = dx/k, north = -dy/k, r = rad(gc);
  return {x: east*Math.cos(r) - north*Math.sin(r), y: east*Math.sin(r) + north*Math.cos(r)};
}
/* Velocity in the plot frame (vx right, vy up the screen), from tactical components (knots). */
function velToPlot(vStbd, vAhead, gc, northUp){
  if (!northUp) return {vx: vStbd, vy: vAhead};
  const r = rad(gc);
  return {vx: vStbd*Math.cos(r) + vAhead*Math.sin(r), vy: -vStbd*Math.sin(r) + vAhead*Math.cos(r)};
}

root.ManexCalc = {solveCorrect, solveOriginal, ownSpeed, norm360, tacToScreen, screenToTac, velToPlot};
if (typeof module !== 'undefined') module.exports = root.ManexCalc;
})(typeof window !== 'undefined' ? window : globalThis);
