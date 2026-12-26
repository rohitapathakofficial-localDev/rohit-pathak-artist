// Scroll-driven hand-drawn graphite branches, vines, and roots.
// Grows organically downward from beneath the hero image as you scroll,
// steers around page content, and uses an evenodd exclusion clip mask so
// strokes and leaves never overlap any text or artwork.
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.getElementById('vines-canvas');
  const heroMedia = document.querySelector('.hero-media');
  if (!canvas || !heroMedia) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let vw = 0;
  let vh = 0;
  let dpr = 1;
  let docHeight = 0;
  let heroBottomDoc = 0;
  let exclusions = []; // Document-space rects: { x, y, w, h }
  let branches = [];   // Pre-built organic segments & leaf buds in document space
  let leaves = [];
  let maxBranchY = 1;

  let currentReachY = 0;
  let targetReachY = 0;
  let running = true;
  let rebuildTimer = null;
  let time = 0;

  // Deterministic PRNG so the botanical composition stays graceful and repeatable
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function isDarkMode() {
    const theme = document.documentElement.getAttribute('data-theme');
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function measureExclusions() {
    const sy = window.scrollY;
    const sx = window.scrollX;
    const rects = [];

    const pad = (el, px, py) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      rects.push({
        x: r.left + sx - px,
        y: r.top + sy - py,
        w: r.width + px * 2,
        h: r.height + py * 2,
      });
    };

    // Keep hero, images, captions, headings, paragraphs, buttons, nav, and footer strictly clear
    document.querySelectorAll('.hero-media, figure img').forEach((el) => pad(el, 12, 12));
    document.querySelectorAll('figcaption, .quote, .actions, .about .btn').forEach((el) => pad(el, 10, 8));
    document.querySelectorAll('h1, h2, .lede, .about p, nav, footer').forEach((el) => pad(el, 12, 10));

    exclusions = rects;
    const hr = heroMedia.getBoundingClientRect();
    heroBottomDoc = hr.bottom + sy;
    docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  }

  function pointInsideExclusion(x, y, extraPad = 0) {
    for (let i = 0; i < exclusions.length; i++) {
      const r = exclusions[i];
      if (
        x >= r.x - extraPad &&
        x <= r.x + r.w + extraPad &&
        y >= r.y - extraPad &&
        y <= r.y + r.h + extraPad
      ) {
        return true;
      }
    }
    return false;
  }

  function addLeaf(x, y, angle, size, birthY, side, depth) {
    leaves.push({
      x,
      y,
      angle,
      size,
      birthY,
      side,
      depth,
    });
  }

  function buildVines() {
    measureExclusions();
    branches = [];
    leaves = [];
    maxBranchY = heroBottomDoc + 1;

    const wrap = document.querySelector('.wrap');
    const wrapRect = wrap ? wrap.getBoundingClientRect() : { left: 20, right: vw - 20 };
    const sx = window.scrollX;
    const wrapLeft = wrapRect.left + sx;
    const wrapRight = wrapRect.right + sx;

    const leftSpace = Math.max(0, wrapLeft);
    const rightSpace = Math.max(0, vw - wrapRight);
    const hasWideMargins = leftSpace >= 38 && rightSpace >= 38;

    const rng = makeRng(20260417);

    // Helper: spawn a recursive organic branch that steers gently around exclusions
    function growBranch(startX, startY, initAngle, stepLen, steps, thickness, depth, preferredSide, baseYLimit) {
      let x = startX;
      let y = startY;
      let angle = initAngle;
      let blockedCount = 0;

      for (let i = 0; i < steps; i++) {
        const t = i / Math.max(1, steps - 1);
        const w = Math.max(0.55, thickness * (1 - t * 0.72));

        // Gentle organic meander + downward gravity bias
        const curl = Math.sin(i * 0.55 + depth * 1.9 + startX * 0.03) * (depth === 0 ? 0.09 : 0.16);
        const targetDown = Math.PI * 0.5;
        angle += curl + (targetDown - angle) * (depth === 0 ? 0.1 : 0.04);

        let nx = x + Math.cos(angle) * stepLen;
        let ny = y + Math.sin(angle) * stepLen;

        // Keep within viewport bounds with slight breathing room
        const minEdge = 6;
        const maxEdge = vw - 6;
        if (nx < minEdge) {
          nx = minEdge + 2;
          angle = Math.PI * 0.42;
        } else if (nx > maxEdge) {
          nx = maxEdge - 2;
          angle = Math.PI * 0.58;
        }

        // If approaching an exclusion zone, steer toward the open outer margin
        if (pointInsideExclusion(nx, ny, 3)) {
          const escapeDir = preferredSide < 0 ? -1 : 1;
          let escaped = false;
          for (let tries = 1; tries <= 5; tries++) {
            const tx = x + escapeDir * stepLen * (0.55 + tries * 0.25);
            const ty = y + stepLen * 0.85;
            if (tx >= minEdge && tx <= maxEdge && !pointInsideExclusion(tx, ty, 3)) {
              nx = tx;
              ny = ty;
              angle = Math.atan2(ny - y, nx - x);
              escaped = true;
              break;
            }
          }
          if (!escaped) {
            blockedCount++;
            if (depth > 0 || blockedCount > 4) break;
            // Slide straight downward in outer edge corridor
            nx = preferredSide < 0 ? Math.max(8, leftSpace * 0.45) : Math.min(vw - 8, wrapRight + rightSpace * 0.55);
            ny = y + stepLen;
          }
        } else {
          blockedCount = 0;
        }

        if (ny > docHeight - 24 || ny > baseYLimit) break;

        branches.push({
          x1: x,
          y1: y,
          x2: nx,
          y2: ny,
          w,
          depth,
          birthY: ny,
          swaySeed: x * 0.015 + y * 0.008,
        });

        if (ny > maxBranchY) maxBranchY = ny;

        // Spawn delicate secondary curling twigs into open margin/whitespace
        if (depth === 0 && i > 1 && i % 4 === 0 && rng() < 0.85) {
          const inward = preferredSide < 0 ? 1 : -1;
          const outDir = rng() < 0.52 ? inward : -inward;
          const twigAngle = Math.PI * 0.5 + outDir * (0.42 + rng() * 0.55);
          const twigSteps = hasWideMargins ? 7 + Math.floor(rng() * 8) : 4 + Math.floor(rng() * 4);
          growBranch(nx, ny, twigAngle, stepLen * 0.72, twigSteps, w * 0.72, 1, preferredSide, baseYLimit);
        } else if (depth === 1 && i > 1 && i % 3 === 0 && rng() < 0.55) {
          const curlDir = rng() < 0.5 ? -1 : 1;
          growBranch(nx, ny, angle + curlDir * (0.55 + rng() * 0.45), stepLen * 0.62, 4 + Math.floor(rng() * 4), w * 0.68, 2, preferredSide, baseYLimit);
        }

        // Sprout sketched almond leaves reminiscent of Rohit's graphite sketchbook
        if (i > 1 && (depth >= 1 ? rng() < 0.52 : rng() < 0.28)) {
          const side = rng() < 0.5 ? -1 : 1;
          const leafAngle = angle + side * (0.55 + rng() * 0.55);
          const size = (depth === 0 ? 12 : depth === 1 ? 10 : 7.5) * (0.8 + rng() * 0.45);
          if (!pointInsideExclusion(nx + Math.cos(leafAngle) * size, ny + Math.sin(leafAngle) * size, 2)) {
            addLeaf(nx, ny, leafAngle, size, ny, side, depth);
          }
        }

        // Tip leaf cluster on finished secondary/tertiary twigs
        if (depth >= 1 && i === steps - 1) {
          const tipCount = depth === 1 ? 3 : 2;
          for (let k = 0; k < tipCount; k++) {
            const spread = (k - (tipCount - 1) / 2) * 0.52;
            addLeaf(nx, ny, angle + spread, 8.5 + rng() * 4, ny, k % 2 === 0 ? -1 : 1, depth);
          }
        }

        x = nx;
        y = ny;
      }
    }

    const totalLen = Math.max(400, docHeight - heroBottomDoc);
    const step = 20;
    const mainSteps = Math.ceil(totalLen / step);

    // Compute clean safe anchor X positions along left and right outer margins
    const leftOuterX = hasWideMargins ? Math.max(14, leftSpace * 0.56) : Math.max(8, Math.min(18, leftSpace * 0.5));
    const rightOuterX = hasWideMargins ? Math.min(vw - 14, wrapRight + rightSpace * 0.44) : Math.min(vw - 8, vw - Math.min(18, rightSpace * 0.5));

    // Left primary trunk + companion curling root vine
    growBranch(leftOuterX, heroBottomDoc - 2, Math.PI * 0.5 + 0.08, step, mainSteps, hasWideMargins ? 3.8 : 2.3, 0, -1, docHeight - 24);
    if (hasWideMargins && leftSpace > 72) {
      growBranch(leftSpace * 0.28, heroBottomDoc + 18, Math.PI * 0.5 + 0.14, step * 1.05, Math.floor(mainSteps * 0.88), 2.4, 0, -1, docHeight - 60);
    }

    // Right primary trunk + companion curling root vine
    growBranch(rightOuterX, heroBottomDoc - 2, Math.PI * 0.5 - 0.08, step, mainSteps, hasWideMargins ? 3.8 : 2.3, 0, 1, docHeight - 24);
    if (hasWideMargins && rightSpace > 72) {
      growBranch(wrapRight + rightSpace * 0.72, heroBottomDoc + 24, Math.PI * 0.5 - 0.14, step * 1.05, Math.floor(mainSteps * 0.88), 2.4, 0, 1, docHeight - 60);
    }

    // Extra delicate framing vines sweeping along the left & right flanks of the centered quote below the hero
    const quoteEl = document.querySelector('.hero-cta');
    if (quoteEl) {
      const qr = quoteEl.getBoundingClientRect();
      const qy = qr.top + window.scrollY;
      const qBottom = qr.bottom + window.scrollY;
      const hr = heroMedia.getBoundingClientRect();
      const heroLeft = hr.left + sx;
      const heroRight = hr.right + sx;

      if (qr.left - hr.left > 90) {
        growBranch(heroLeft + 36, heroBottomDoc, Math.PI * 0.36, 16, 16, 2.3, 1, -1, qBottom + 24);
        growBranch(heroLeft + 92, heroBottomDoc, Math.PI * 0.44, 15, 11, 1.6, 1, -1, Math.max(heroBottomDoc + 80, qy + 80));
      }
      if (hr.right - qr.right > 90) {
        growBranch(heroRight - 36, heroBottomDoc, Math.PI * 0.64, 16, 16, 2.3, 1, 1, qBottom + 24);
        growBranch(heroRight - 92, heroBottomDoc, Math.PI * 0.56, 15, 11, 1.6, 1, 1, Math.max(heroBottomDoc + 80, qy + 80));
      }
    }

    // Horizontal vine tendrils creeping softly inside the open bands between major sections
    document.querySelectorAll('section').forEach((sec, idx) => {
      const sr = sec.getBoundingClientRect();
      const bandY = sr.top + window.scrollY + 12;
      if (hasWideMargins) {
        growBranch(leftOuterX, bandY, 0.08, 16, 9 + (idx % 3) * 2, 1.6, 2, -1, bandY + 46);
        growBranch(rightOuterX, bandY, Math.PI - 0.08, 16, 9 + (idx % 3) * 2, 1.6, 2, 1, bandY + 46);
      }
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildVines();
  }

  function scheduleRebuild() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      resize();
    }, 120);
  }

  function applyExclusionClip(sy) {
    // Hard evenodd mask: canvas viewport minus every padded text/image rect
    ctx.beginPath();
    ctx.rect(0, 0, vw, vh);
    for (let i = 0; i < exclusions.length; i++) {
      const r = exclusions[i];
      const ry = r.y - sy;
      if (ry + r.h < -10 || ry > vh + 10) continue;
      ctx.rect(r.x, ry, r.w, r.h);
    }
    ctx.clip('evenodd');
  }

  function drawLeaf(lx, ly, angle, size, grow, strokeColor, fillColor) {
    const s = size * grow;
    if (s < 1.2) return;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 0.45, -s * 0.34, s, 0);
    ctx.quadraticCurveTo(s * 0.45, s * 0.34, 0, 0);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(0.6, 0.9 * grow);
    ctx.stroke();

    // Fine central pencil vein
    ctx.beginPath();
    ctx.moveTo(s * 0.08, 0);
    ctx.lineTo(s * 0.82, 0);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.restore();
  }

  function frame() {
    if (!running) return;
    time += 0.016;

    const sy = window.scrollY;
    // Grow organically down below hero as the user scrolls down; retract smoothly when scrolling up
    const viewportReach = sy + vh * 0.92;
    const minIdleReach = heroBottomDoc + 56;
    targetReachY = sy < 12 ? minIdleReach : Math.max(minIdleReach, Math.min(maxBranchY + 20, viewportReach));

    const ease = targetReachY < currentReachY ? 0.085 : 0.055;
    currentReachY += (targetReachY - currentReachY) * ease;

    const dark = isDarkMode();
    const strokeMain = dark ? 'rgba(208, 200, 218, 0.48)' : 'rgba(42, 36, 48, 0.5)';
    const strokeTwig = dark ? 'rgba(196, 184, 210, 0.4)' : 'rgba(54, 46, 62, 0.4)';
    const leafStroke = dark ? 'rgba(212, 169, 63, 0.46)' : 'rgba(66, 56, 70, 0.44)';
    const leafFill = dark ? 'rgba(197, 139, 187, 0.14)' : 'rgba(154, 116, 36, 0.12)';

    ctx.clearRect(0, 0, vw, vh);
    ctx.save();
    applyExclusionClip(sy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Draw visible grown branch segments with subtle breeze sway
    const revealBand = 120;
    for (let i = 0; i < branches.length; i++) {
      const b = branches[i];
      if (b.birthY > currentReachY) continue;
      const y1 = b.y1 - sy;
      const y2 = b.y2 - sy;
      if ((y1 < -30 && y2 < -30) || (y1 > vh + 30 && y2 > vh + 30)) continue;

      const progress = Math.min(1, Math.max(0, (currentReachY - b.birthY) / revealBand + 0.25));
      const sway = Math.sin(time * 0.9 + b.swaySeed) * (b.depth === 0 ? 1.1 : 2.1);
      const ex = b.x1 + (b.x2 - b.x1) * progress + sway * 0.35;
      const ey = y1 + (y2 - y1) * progress;

      ctx.beginPath();
      ctx.moveTo(b.x1 + sway * 0.2, y1);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = b.depth === 0 ? strokeMain : strokeTwig;
      ctx.lineWidth = b.w;
      ctx.stroke();
    }

    // Draw delicate graphite leaves blooming slightly behind the growing tip
    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      if (lf.birthY > currentReachY - 12) continue;
      const ly = lf.y - sy;
      if (ly < -30 || ly > vh + 30) continue;

      const grow = Math.min(1, Math.max(0, (currentReachY - 12 - lf.birthY) / 70));
      const easeOut = 1 - Math.pow(1 - grow, 3);
      const breeze = Math.sin(time * 1.15 + lf.y * 0.02 + lf.side) * 0.09;
      drawLeaf(lf.x, ly, lf.angle + breeze, lf.size, easeOut, leafStroke, leafFill);
    }

    ctx.restore();
    requestAnimationFrame(frame);
  }

  resize();
  currentReachY = heroBottomDoc + 20;

  window.addEventListener('resize', scheduleRebuild, { passive: true });
  window.addEventListener('load', scheduleRebuild, { once: true });
  window.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

  // Rebuild exclusions as lazy-loaded images finish loading
  document.querySelectorAll('img').forEach((img) => {
    if (!img.complete) {
      img.addEventListener('load', scheduleRebuild, { once: true });
    }
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleRebuild);
  }

  requestAnimationFrame(frame);
})();
