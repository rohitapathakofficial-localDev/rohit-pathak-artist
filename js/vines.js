// Zero-jitter scroll-driven minimalistic graphite vines & humanoid-tree headers.
// Uses document-anchored SVG (#vines-svg) so branches stay pixel-locked with
// the page during scroll (no fixed-canvas lag or vertical shaking), keeps all
// text and artwork clear via an SVG clip mask, and smoothly draws each
// section's humanoid-tree SVG as you scroll down.
(function () {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.getElementById('vines-svg');
  const heroMedia = document.querySelector('.hero-media');
  const sectionArtSvgs = Array.from(document.querySelectorAll('.section-art svg'));

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  // 1. Initialize stroke-draw data for the 3 minimalist humanoid-tree SVGs above section headers
  const headerFigures = sectionArtSvgs.map((artSvg) => {
    const section = artSvg.closest('section');
    const paths = Array.from(artSvg.querySelectorAll('.draw')).map((path) => {
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      path.style.strokeDashoffset = reducedMotion ? '0' : `${len}`;
      return { el: path, len };
    });
    return { section, paths };
  });

  if (!svg || !heroMedia) return;

  let vineItems = [];
  let leafItems = [];
  let heroBottomDoc = 0;
  let docHeight = 0;
  let vw = 0;
  let rebuildTimer = null;
  let scrollTicking = false;

  function measureExclusions() {
    const sy = window.scrollY;
    const sx = window.scrollX;
    const rects = [];
    const isNarrow = vw < 640;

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

    document.querySelectorAll('.hero-media, figure img').forEach((el) => pad(el, isNarrow ? 7 : 14, isNarrow ? 7 : 14));
    document.querySelectorAll('figcaption, .quote, .actions, .about .btn').forEach((el) => pad(el, isNarrow ? 8 : 16, isNarrow ? 6 : 12));
    document.querySelectorAll('h1, h2, .lede, .about p, nav, footer').forEach((el) => pad(el, isNarrow ? 8 : 16, isNarrow ? 6 : 12));
    document.querySelectorAll('.section-art').forEach((el) => pad(el, 8, 8));

    const hr = heroMedia.getBoundingClientRect();
    heroBottomDoc = hr.bottom + sy;
    docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    return rects;
  }

  function pointInRects(x, y, rects, extra = 0) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x - extra && x <= r.x + r.w + extra && y >= r.y - extra && y <= r.y + r.h + extra) {
        return true;
      }
    }
    return false;
  }

  function buildVines() {
    vw = document.documentElement.clientWidth || window.innerWidth;
    const exclusions = measureExclusions();

    svg.setAttribute('viewBox', `0 0 ${vw} ${docHeight}`);
    svg.style.height = `${docHeight}px`;
    svg.innerHTML = '';

    // Build SVG evenodd clip mask so zero pixels ever touch any text, image, or humanoid tree
    const defs = svgEl('defs');
    const mask = svgEl('mask', { id: 'vine-safe-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: vw, height: docHeight });
    mask.appendChild(svgEl('rect', { x: 0, y: 0, width: vw, height: docHeight, fill: '#fff' }));
    for (const r of exclusions) {
      mask.appendChild(svgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: '#000' }));
    }
    defs.appendChild(mask);
    svg.appendChild(defs);

    const group = svgEl('g', {
      mask: 'url(#vine-safe-mask)',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    svg.appendChild(group);

    vineItems = [];
    leafItems = [];

    const wrap = document.querySelector('.wrap');
    const wrapRect = wrap ? wrap.getBoundingClientRect() : { left: 20, right: vw - 20 };
    const sx = window.scrollX;
    const wrapLeft = wrapRect.left + sx;
    const wrapRight = wrapRect.right + sx;
    const leftSpace = Math.max(0, wrapLeft);
    const rightSpace = Math.max(0, vw - wrapRight);
    const hasWideMargins = leftSpace >= 42 && rightSpace >= 42;

    const rng = makeRng(20260417);

    function addLeaf(x, y, angle, size, birthY) {
      const s = size;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const px = -dy;
      const py = dx;
      const tipX = x + dx * s;
      const tipY = y + dy * s;
      const c1x = x + dx * (s * 0.44) + px * (s * 0.3);
      const c1y = y + dy * (s * 0.44) + py * (s * 0.3);
      const c2x = x + dx * (s * 0.44) - px * (s * 0.3);
      const c2y = y + dy * (s * 0.44) - py * (s * 0.3);

      const d = `M${x.toFixed(1)} ${y.toFixed(1)} Q${c1x.toFixed(1)} ${c1y.toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
      const el = svgEl('path', {
        d,
        'stroke-width': 0.85,
        'fill': 'rgba(154, 116, 36, 0.08)',
        opacity: reducedMotion ? '0.42' : '0',
      });
      el.style.transition = 'opacity 0.35s ease';
      group.appendChild(el);
      leafItems.push({ el, birthY });
    }

    function growPath(startX, startY, initAngle, stepLen, steps, width, depth, side, yLimit) {
      let x = startX;
      let y = startY;
      let angle = initAngle;
      let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
      let minY = y;
      let maxY = y;
      let count = 0;

      const forks = [];
      for (let i = 0; i < steps; i++) {
        const curl = Math.sin(i * 0.52 + depth * 1.9 + startX * 0.025) * (depth === 0 ? 0.075 : 0.14);
        angle += curl + (Math.PI * 0.5 - angle) * (depth === 0 ? 0.14 : 0.05);

        let nx = x + Math.cos(angle) * stepLen;
        let ny = y + Math.sin(angle) * stepLen;

        nx = Math.max(10, Math.min(vw - 10, nx));
        if (pointInRects(nx, ny, exclusions, 4)) {
          const safeX = side < 0
            ? Math.max(10, leftSpace * 0.52)
            : Math.min(vw - 10, wrapRight + rightSpace * 0.48);
          const safeY = y + stepLen;
          if (!pointInRects(safeX, safeY, exclusions, 3)) {
            nx = safeX;
            ny = safeY;
            angle = Math.atan2(ny - y, nx - x);
          } else {
            break;
          }
        }
        if (ny > docHeight - 24 || ny > yLimit) break;

        const mx = (x + nx) * 0.5;
        const my = (y + ny) * 0.5;
        d += ` Q${x.toFixed(1)} ${y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
        x = nx;
        y = ny;
        count++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        if (depth === 0 && i > 2 && i % 7 === 0 && rng() < 0.72) {
          const inward = side < 0 ? 1 : -1;
          forks.push({
            x,
            y,
            angle: Math.PI * 0.5 + inward * (0.4 + rng() * 0.4),
            steps: hasWideMargins ? 5 + Math.floor(rng() * 5) : 3 + Math.floor(rng() * 3),
          });
        }

        if (i > 1 && (depth === 1 ? rng() < 0.36 : rng() < 0.15)) {
          const ls = rng() < 0.5 ? -1 : 1;
          const la = angle + ls * (0.55 + rng() * 0.42);
          const size = depth === 0 ? 11 : 9;
          if (!pointInRects(x + Math.cos(la) * size, y + Math.sin(la) * size, exclusions, 3)) {
            addLeaf(x, y, la, size, y);
          }
        }
      }

      if (count < 2) return;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;

      const pathEl = svgEl('path', {
        d,
        'stroke-width': width.toFixed(2),
        'stroke-opacity': depth === 0 ? '0.42' : '0.32',
      });
      group.appendChild(pathEl);

      const len = pathEl.getTotalLength();
      pathEl.style.strokeDasharray = `${len}`;
      pathEl.style.strokeDashoffset = reducedMotion ? '0' : `${len}`;
      vineItems.push({ el: pathEl, len, startY: minY, endY: Math.max(minY + 1, maxY) });

      for (const f of forks) {
        growPath(f.x, f.y, f.angle, stepLen * 0.72, f.steps, Math.max(0.8, width * 0.62), 1, side, yLimit);
      }
    }

    const totalLen = Math.max(400, docHeight - heroBottomDoc);
    const step = 26;
    const mainSteps = Math.ceil(totalLen / step);

    // Single slender minimalistic graphite vine descending each outer margin
    const leftX = hasWideMargins ? Math.max(18, leftSpace * 0.55) : Math.max(8, Math.min(16, leftSpace * 0.5));
    const rightX = hasWideMargins ? Math.min(vw - 18, wrapRight + rightSpace * 0.45) : Math.min(vw - 8, vw - Math.min(16, rightSpace * 0.5));

    growPath(leftX, heroBottomDoc - 2, Math.PI * 0.5 + 0.04, step, mainSteps, hasWideMargins ? 2.4 : 1.5, 0, -1, docHeight - 24);
    growPath(rightX, heroBottomDoc - 2, Math.PI * 0.5 - 0.04, step, mainSteps, hasWideMargins ? 2.4 : 1.5, 0, 1, docHeight - 24);

    // Subtle flanking twigs beside the centered quote below the hero
    const quoteEl = document.querySelector('.hero-cta');
    if (quoteEl) {
      const qr = quoteEl.getBoundingClientRect();
      const qBottom = qr.bottom + window.scrollY;
      const hr = heroMedia.getBoundingClientRect();
      if (qr.left - hr.left > 110) {
        growPath(hr.left + sx + 48, heroBottomDoc, Math.PI * 0.36, 18, 9, 1.5, 1, -1, qBottom + 12);
      }
      if (hr.right - qr.right > 110) {
        growPath(hr.right + sx - 48, heroBottomDoc, Math.PI * 0.64, 18, 9, 1.5, 1, 1, qBottom + 12);
      }
    }
  }

  function updateScroll() {
    scrollTicking = false;
    if (reducedMotion) return;

    const sy = window.scrollY;
    const vh = window.innerHeight;
    // Current growth frontier in document coordinates
    const reachY = sy + vh * 0.88;

    // 1. Progressively draw/retract outer margin vines strictly via stroke-dashoffset (zero positional jitter!)
    for (let i = 0; i < vineItems.length; i++) {
      const v = vineItems[i];
      const prog = Math.min(1, Math.max(0, (reachY - v.startY) / (v.endY - v.startY)));
      v.el.style.strokeDashoffset = `${(1 - prog) * v.len}`;
    }

    for (let i = 0; i < leafItems.length; i++) {
      const lf = leafItems[i];
      lf.el.style.opacity = reachY >= lf.birthY ? '0.42' : '0';
    }

    // 2. Smoothly draw each minimalist humanoid-tree SVG above its section header as it enters view
    for (let i = 0; i < headerFigures.length; i++) {
      const hf = headerFigures[i];
      if (!hf.section) continue;
      const sr = hf.section.getBoundingClientRect();
      // Begins drawing when section top reaches 92% of viewport height; completes around 45%
      const prog = Math.min(1, Math.max(0, (vh * 0.92 - sr.top) / (vh * 0.48)));
      for (let j = 0; j < hf.paths.length; j++) {
        const p = hf.paths[j];
        p.el.style.strokeDashoffset = `${(1 - prog) * p.len}`;
      }
    }
  }

  function onScroll() {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScroll);
    }
  }

  function scheduleRebuild() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      buildVines();
      updateScroll();
    }, 120);
  }

  buildVines();
  updateScroll();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', scheduleRebuild, { passive: true });
  window.addEventListener('load', scheduleRebuild, { once: true });

  document.querySelectorAll('img').forEach((img) => {
    if (!img.complete) {
      img.addEventListener('load', scheduleRebuild, { once: true });
    }
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleRebuild);
  }
})();
