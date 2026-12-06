// manexboard config.
// The original app compared the typed key with a plain-text key stored in its blocks.
// Here only a SHA-256 hash is kept (still weak: a client-side gate is not real security).
window.MANEX_CONFIG = {
  keyHash: "2b1e26da997c9106f1632d90572859cc94501908bcf6763a7900e9494b0fb00b",
  // calculation: "correct" = standard relative-motion speed triangle (Pub. 217), "original" = the old App Inventor formula
  method: "correct",
  // true = fix the old bugs (stationing speed restore, bearing 0-359, wrong-key message, drag-before-Execute prompt)
  fixBugs: true
};

// For comparing with the old app: index.html?method=original&fixBugs=0
(function(){ const q = new URLSearchParams(location.search), C = window.MANEX_CONFIG;
  if (q.get('method')) C.method = q.get('method'); if (q.get('fixBugs')) C.fixBugs = q.get('fixBugs') !== '0'; })();
