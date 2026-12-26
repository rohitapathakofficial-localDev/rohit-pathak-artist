// Scroll-driven hand-drawn graphite branches, vines, and roots.
// Renders thicker shaded pencil strokes with veined leaf clusters that grow
// organically down the outer margins AND into open center blank spaces
// (next to section headings, flanking the quote, and inside empty grid slots),
// while strictly avoiding every text block and image via an evenodd clip mask.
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
  let exclusions = [];
  let branches = [];
  let leaves = [];
  let maxBranchY = 1;

  let currentReachY = 0;
  let targetReachY = 0;
  let running = true;
  let rebuildTimer = null;
  let time = 0;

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

    const isNarrow = vw < 640;
    const imgPad = isNarrow ? 7 : 12;
    const txtPadX = isNarrow ? 7 : 12;
    const txtPadY = isNarrow ? 6 : 9;

    document.querySelectorAll('.hero-media, figure img').forEach((el) => pad(el, imgPad, imgPad));
    document.querySelectorAll('figcaption, .quote, .actions, .about .btn').forEach((el) => pad(el, txtPadX, txtPadY));
    document.querySelectorAll('h1, h2, .lede, .about p, nav, footer').forEach((el) => pad(el, txtPadX, txtPadY));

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

  function isRectOpen(x, y, w, h) {
    // Sample 5 points inside the rectangle
    const samples = [
      [x + w * 0.2, y + h * 0.2],
      [x + w * 0.8, y + h * 0.2],
      [x + w * 0.5, y + h * 0.5],
      [x + w * 0.2, y + h * 0.8],
      [x + w * 0.8, y + h * 0.8],
    ];
    for (const [px, py] of samples) {
      if (px < 8 || px > vw - 8 || py < heroBottomDoc || py > docHeight - 16) return false;
      if (pointInsideExclusion(px, py, 6)) return false;
    }
    return true;
  }

  function addLeaf(x, y, angle, size, birthY, side, depth) {
    leaves.push({ x, y, angle, size, birthY, side, depth });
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
    const hasWideMargins = leftSpace >= 44 && rightSpace >= 44;

    const rng = makeRng(20260417);

    // Core organic branch grower with thickness, curling bark meander, and collision steering
    function growBranch(startX, startY, initAngle, stepLen, steps, thickness, depth, preferredSide, baseYLimit, allowInterior) {
      let x = startX;
      let y = startY;
      let angle = initAngle;
      let blockedCount = 0;

      for (let i = 0; i < steps; i++) {
        const t = i / Math.max(1, steps - 1);
        const w = Math.max(depth === 0 ? 2.2 : 1.0, thickness * (1 - t * 0.66));

        // Organic pencil-drawn curl
        const curl = Math.sin(i * 0.62 + depth * 2.1 + startX * 0.028) * (depth === 0 ? 0.1 : 0.22);
        const biasAngle = allowInterior ? initAngle : Math.PI * 0.5;
        angle += curl + (biasAngle - angle) * (depth === 0 ? 0.1 : 0.035);

        let nx = x + Math.cos(angle) * stepLen;
        let ny = y + Math.sin(angle) * stepLen;

        const minEdge = 8;
        const maxEdge = vw - 8;
        if (nx < minEdge) {
          nx = minEdge + 2;
          angle = Math.PI * 0.4;
        } else if (nx > maxEdge) {
          nx = maxEdge - 2;
          angle = Math.PI * 0.6;
        }

        if (pointInsideExclusion(nx, ny, 4)) {
          let escaped = false;
          // Try gentle angular deflections first so vines gracefully hug blank pockets
          const deflects = [0.45, -0.45, 0.9, -0.9, 1.35, -1.35];
          for (const dAng of deflects) {
            const tx = x + Math.cos(angle + dAng) * stepLen * 0.95;
            const ty = y + Math.sin(angle + dAng) * stepLen * 0.95;
            if (tx >= minEdge && tx <= maxEdge && ty >= heroBottomDoc - 4 && !pointInsideExclusion(tx, ty, 4)) {
              nx = tx;
              ny = ty;
              angle += dAng * 0.7;
              escaped = true;
              break;
            }
          }
          if (!escaped && !allowInterior) {
            const escapeDir = preferredSide < 0 ? -1 : 1;
            const tx = preferredSide < 0
              ? Math.max(10, leftSpace * (0.45 + rng() * 0.15))
              : Math.min(vw - 10, wrapRight + rightSpace * (0.45 + rng() * 0.15));
            const ty = y + stepLen;
            if (!pointInsideExclusion(tx, ty, 2)) {
              nx = tx;
              ny = ty;
              angle = Math.atan2(ny - y, nx - x) + escapeDir * 0.05;
              escaped = true;
            }
          }
          if (!escaped) {
            blockedCount++;
            if (depth > 0 || allowInterior || blockedCount > 3) break;
            continue;
          }
        } else {
          blockedCount = 0;
        }

        if (ny > docHeight - 16 || ny > baseYLimit || ny < heroBottomDoc - 6) break;

        branches.push({
          x1: x,
          y1: y,
          x2: nx,
          y2: ny,
          w,
          depth,
          birthY: ny,
          seed: i * 1.37 + depth * 3.1 + startX * 0.02,
          swaySeed: x * 0.015 + y * 0.008,
        });

        if (ny > maxBranchY) maxBranchY = ny;

        // Fork thicker secondary branches & curling tendrils
        if (depth === 0 && i > 0 && i % 3 === 0 && rng() < 0.9) {
          const inward = preferredSide < 0 ? 1 : -1;
          const outDir = rng() < 0.58 ? inward : -inward;
          const twigAngle = Math.PI * 0.5 + outDir * (0.4 + rng() * 0.65);
          const twigSteps = hasWideMargins ? 8 + Math.floor(rng() * 8) : 4 + Math.floor(rng() * 4);
          growBranch(nx, ny, twigAngle, stepLen * 0.78, twigSteps, w * 0.68, 1, preferredSide, baseYLimit, allowInterior);
        } else if (depth === 1 && i > 0 && i % 3 === 0 && rng() < 0.65) {
          const curlDir = rng() < 0.5 ? -1 : 1;
          growBranch(nx, ny, angle + curlDir * (0.55 + rng() * 0.5), stepLen * 0.7, 5 + Math.floor(rng() * 5), w * 0.66, 2, preferredSide, baseYLimit, allowInterior);
        }

        // Sketched graphite almond leaves
        if (i > 0 && (depth >= 1 ? rng() < 0.58 : rng() < 0.34)) {
          const side = rng() < 0.5 ? -1 : 1;
          const leafAngle = angle + side * (0.55 + rng() * 0.55);
          const size = (depth === 0 ? 16 : depth === 1 ? 13 : 9.5) * (0.82 + rng() * 0.42);
          if (!pointInsideExclusion(nx + Math.cos(leafAngle) * size * 0.9, ny + Math.sin(leafAngle) * size * 0.9, 2)) {
            addLeaf(nx, ny, leafAngle, size, ny, side, depth);
          }
        }

        // Lush tip leaf cluster at branch ends
        if (depth >= 1 && i === steps - 1) {
          const tipCount = depth === 1 ? 4 : 3;
          for (let k = 0; k < tipCount; k++) {
            const spread = (k - (tipCount - 1) / 2) * 0.5;
            addLeaf(nx, ny, angle + spread, 11 + rng() * 5, ny, k % 2 === 0 ? -1 : 1, depth);
          }
        }

        x = nx;
        y = ny;
      }
    }

    const totalLen = Math.max(400, docHeight - heroBottomDoc);
    const step = 22;
    const mainSteps = Math.ceil(totalLen / step);

    // 1. Thick outer-margin primary trunks & companion roots
    const leftOuterX = hasWideMargins ? Math.max(18, leftSpace * 0.58) : Math.max(8, Math.min(18, leftSpace * 0.5));
    const rightOuterX = hasWideMargins ? Math.min(vw - 18, wrapRight + rightSpace * 0.42) : Math.min(vw - 8, vw - Math.min(18, rightSpace * 0.5));

    growBranch(leftOuterX, heroBottomDoc - 2, Math.PI * 0.5 + 0.08, step, mainSteps, hasWideMargins ? 8.8 : 4.2, 0, -1, docHeight - 20, false);
    growBranch(rightOuterX, heroBottomDoc - 2, Math.PI * 0.5 - 0.08, step, mainSteps, hasWideMargins ? 8.8 : 4.2, 0, 1, docHeight - 20, false);

    if (hasWideMargins && leftSpace > 78) {
      growBranch(leftSpace * 0.24, heroBottomDoc + 16, Math.PI * 0.5 + 0.14, step, Math.floor(mainSteps * 0.92), 5.6, 0, -1, docHeight - 50, false);
    }
    if (hasWideMargins && rightSpace > 78) {
      growBranch(wrapRight + rightSpace * 0.76, heroBottomDoc + 22, Math.PI * 0.5 - 0.14, step, Math.floor(mainSteps * 0.92), 5.6, 0, 1, docHeight - 50, false);
    }

    // 2. Sweeping center branches flanking the quote beneath the hero image
    const quoteEl = document.querySelector('.hero-cta');
    if (quoteEl) {
      const qr = quoteEl.getBoundingClientRect();
      const qBottom = qr.bottom + window.scrollY;
      const hr = heroMedia.getBoundingClientRect();
      const heroLeft = hr.left + sx;
      const heroRight = hr.right + sx;

      if (qr.left - hr.left > 75) {
        growBranch(heroLeft + 34, heroBottomDoc, Math.PI * 0.34, 18, 16, 6.2, 1, -1, qBottom + 32, true);
        growBranch(heroLeft + 108, heroBottomDoc, Math.PI * 0.44, 17, 13, 4.4, 1, -1, qBottom + 10, true);
        growBranch(heroLeft + 185, heroBottomDoc, Math.PI * 0.56, 16, 9, 3.2, 2, -1, qBottom, true);
      }
      if (hr.right - qr.right > 75) {
        growBranch(heroRight - 34, heroBottomDoc, Math.PI * 0.66, 18, 16, 6.2, 1, 1, qBottom + 32, true);
        growBranch(heroRight - 108, heroBottomDoc, Math.PI * 0.56, 17, 13, 4.4, 1, 1, qBottom + 10, true);
        growBranch(heroRight - 185, heroBottomDoc, Math.PI * 0.44, 16, 9, 3.2, 2, 1, qBottom, true);
      }
    }

    // 3. Fill wide blank space on the right side of every section header (opposite h2 + .lede)
    document.querySelectorAll('section').forEach((sec, idx) => {
      const sr = sec.getBoundingClientRect();
      const secTop = sr.top + window.scrollY;
      const h2 = sec.querySelector('h2');
      const lede = sec.querySelector('.lede');
      if (!h2) return;
      const rightEdge = (lede || h2).getBoundingClientRect().right + sx;
      const blankStartX = rightEdge + 36;
      const blankEndX = wrapRight - 18;
      const blankWidth = blankEndX - blankStartX;

      if (blankWidth > 140) {
        const startY = secTop + 26;
        const bottomY = secTop + (lede ? lede.getBoundingClientRect().height + 84 : 110);
        // Primary sweeping branch arching across the open header pocket from the right
        growBranch(blankEndX, startY, Math.PI - 0.12 - (idx % 2) * 0.08, 19, Math.min(24, Math.floor(blankWidth / 16)), 5.8, 1, 1, bottomY + 36, true);
        // Secondary curling twig echoing beneath it
        growBranch(blankStartX + blankWidth * 0.58, startY + 18, Math.PI * 0.72, 16, 10, 3.8, 1, -1, bottomY + 26, true);
        growBranch(blankEndX - 18, startY + 46, Math.PI + 0.14, 15, 11, 3.0, 2, 1, bottomY + 32, true);
      }
    });

    // 4. Auto-detect any large open center blank pockets inside .wrap (e.g., empty 3-column grid slots)
    const cellW = 54;
    const cellH = 54;
    const cols = Math.floor((wrapRight - wrapLeft - 24) / cellW);
    const placedPockets = [];

    for (let y = heroBottomDoc + 140; y < docHeight - 100; y += cellH) {
      for (let c = 0; c < cols; c++) {
        const x = wrapLeft + 12 + c * cellW;
        if (!isRectOpen(x, y, cellW * 2.1, cellH * 2.1)) continue;

        const cx = x + cellW * 1.05;
        const cy = y + cellH * 1.05;
        // Skip pockets too close to an already-filled pocket
        let tooClose = false;
        for (const p of placedPockets) {
          if (Math.hypot(p.x - cx, p.y - cy) < 175) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        placedPockets.push({ x: cx, y: cy });

        // Grow a rich radial cluster of thick graphite branches & leaf sprays filling the empty slot
        const spokes = 4;
        for (let k = 0; k < spokes; k++) {
          const baseAng = (k / spokes) * Math.PI * 2 + (rng() - 0.5) * 0.45;
          growBranch(cx, cy, baseAng, 17, 10 + Math.floor(rng() * 6), 5.0 - k * 0.35, 1, cx < vw * 0.5 ? -1 : 1, Math.min(docHeight - 24, cy + 210), true);
        }
        // Central delicate vine curling upward toward the blank space above
        growBranch(cx - 10, cy + 16, -Math.PI * 0.5 + (rng() - 0.5) * 0.4, 15, 8, 3.6, 1, 1, cy + 60, true);
      }
    }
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

  function drawGraphiteSegment(x1, y1, x2, y2, w, depth, dark, seed) {
    // 1. Soft wider graphite shading pass for hand-drawn pencil volume
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = dark
      ? 'rgba(186, 178, 198, 0.16)'
      : 'rgba(54, 48, 62, 0.18)';
    ctx.lineWidth = w * 1.65;
    ctx.stroke();

    // 2. Primary crisp graphite/ink stroke
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = depth === 0
      ? (dark ? 'rgba(218, 210, 228, 0.56)' : 'rgba(34, 30, 40, 0.62)')
      : (dark ? 'rgba(202, 192, 214, 0.46)' : 'rgba(48, 42, 56, 0.52)');
    ctx.lineWidth = w;
    ctx.stroke();

    // 3. Subtle offset pencil bark highlight / grain line along thicker branches
    if (w >= 3.2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * (w * 0.24) * (Math.sin(seed) >= 0 ? 1 : -1);
      const ny = (dx / len) * (w * 0.24) * (Math.sin(seed) >= 0 ? 1 : -1);
      ctx.beginPath();
      ctx.moveTo(x1 + nx, y1 + ny);
      ctx.lineTo(x2 + nx, y2 + ny);
      ctx.strokeStyle = dark
        ? 'rgba(24, 21, 28, 0.42)'
        : 'rgba(232, 229, 234, 0.42)';
      ctx.lineWidth = Math.max(0.7, w * 0.22);
      ctx.stroke();
    }
  }

  function drawLeaf(lx, ly, angle, size, grow, strokeColor, fillColor) {
    const s = size * grow;
    if (s < 1.5) return;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 0.44, -s * 0.36, s, 0);
    ctx.quadraticCurveTo(s * 0.44, s * 0.36, 0, 0);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(0.85, 1.35 * grow);
    ctx.stroke();

    // Center pencil vein + delicate side ribs
    ctx.beginPath();
    ctx.moveTo(s * 0.08, 0);
    ctx.lineTo(s * 0.86, 0);
    if (s > 10) {
      ctx.moveTo(s * 0.34, 0);
      ctx.lineTo(s * 0.5, -s * 0.14);
      ctx.moveTo(s * 0.34, 0);
      ctx.lineTo(s * 0.5, s * 0.14);
    }
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  function frame() {
    if (!running) return;
    time += 0.016;

    const sy = window.scrollY;
    const viewportReach = sy + vh * 0.94;
    const minIdleReach = heroBottomDoc + 84;
    targetReachY = sy < 12 ? minIdleReach : Math.max(minIdleReach, Math.min(maxBranchY + 24, viewportReach));

    const ease = targetReachY < currentReachY ? 0.09 : 0.058;
    currentReachY += (targetReachY - currentReachY) * ease;

    const dark = isDarkMode();
    const leafStroke = dark ? 'rgba(216, 206, 224, 0.52)' : 'rgba(42, 36, 48, 0.56)';
    const leafFill = dark ? 'rgba(197, 139, 187, 0.14)' : 'rgba(128, 108, 96, 0.14)';

    ctx.clearRect(0, 0, vw, vh);
    ctx.save();
    applyExclusionClip(sy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const revealBand = 125;
    for (let i = 0; i < branches.length; i++) {
      const b = branches[i];
      if (b.birthY > currentReachY) continue;
      const y1 = b.y1 - sy;
      const y2 = b.y2 - sy;
      if ((y1 < -36 && y2 < -36) || (y1 > vh + 36 && y2 > vh + 36)) continue;

      const progress = Math.min(1, Math.max(0, (currentReachY - b.birthY) / revealBand + 0.25));
      const sway = Math.sin(time * 0.85 + b.swaySeed) * (b.depth === 0 ? 1.0 : 1.9);
      const ex = b.x1 + (b.x2 - b.x1) * progress + sway * 0.3;
      const ey = y1 + (y2 - y1) * progress;

      drawGraphiteSegment(b.x1 + sway * 0.18, y1, ex, ey, b.w, b.depth, dark, b.seed);
    }

    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      if (lf.birthY > currentReachY - 10) continue;
      const ly = lf.y - sy;
      if (ly < -36 || ly > vh + 36) continue;

      const grow = Math.min(1, Math.max(0, (currentReachY - 10 - lf.birthY) / 72));
      const easeOut = 1 - Math.pow(1 - grow, 3);
      const breeze = Math.sin(time * 1.1 + lf.y * 0.02 + lf.side) * 0.08;
      drawLeaf(lf.x, ly, lf.angle + breeze, lf.size, easeOut, leafStroke, leafFill);
    }

    ctx.restore();
    requestAnimationFrame(frame);
  }

  resize();
  currentReachY = heroBottomDoc + 24;

  window.addEventListener('resize', scheduleRebuild, { passive: true });
  window.addEventListener('load', scheduleRebuild, { once: true });
  window.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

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
