// Scroll-driven broad watercolor wash dripping seamlessly from the hero image.
// Soft, wide, low-opacity paint curtains extend slowly downward as you scroll
// down and retract with gentle liquid splash blooms when scrolling back up.
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.getElementById('drip-canvas');
  const heroMedia = document.querySelector('.hero-media');
  const heroImg = document.querySelector('.hero-media .banner');
  if (!canvas || !heroMedia || !heroImg) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Broad horizontal color stops sampled from hero-banner.jpg (fallback palette)
  let colorStops = [
    { u: 0.0, c: [58, 52, 66] },    // graphite portrait edge
    { u: 0.25, c: [76, 68, 82] },   // pencil midtone
    { u: 0.45, c: [152, 46, 48] },  // crimson sphere
    { u: 0.62, c: [142, 66, 64] },  // dusty rose wash
    { u: 0.82, c: [108, 72, 64] },  // warm umber
    { u: 1.0, c: [84, 58, 54] },    // deep sepia edge
  ];

  let vw = 0;
  let vh = 0;
  let dpr = 1;
  let lastScrollY = window.scrollY;
  let maxScrollReached = window.scrollY;
  let smoothScrollVel = 0;
  let topSplashCooldown = 0;
  let lastBloomTime = 0;
  let running = true;
  let time = 0;

  // Broad, overlapping lobes that form two continuous watercolor curtains
  function createCurtain(count, seedOffset, baseReach, baseVis) {
    const lobes = [];
    for (let i = 0; i < count; i++) {
      const s = Math.sin((i + 1) * 91.7 + seedOffset * 213.3) * 43758.5453;
      const r1 = s - Math.floor(s);
      const s2 = Math.sin((i + 1) * 47.3 + seedOffset * 137.9) * 29431.213;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin((i + 1) * 163.1 + seedOffset * 71.7) * 18421.771;
      const r3 = s3 - Math.floor(s3);
      lobes.push({
        u: i / (count - 1),
        reach: baseReach + r1 * 0.42,
        vis: baseVis * (0.72 + r2 * 0.62),
        phase: r3 * Math.PI * 2,
        amp: 10 + r2 * 22,
        len: 14 + r1 * 24,
        vel: 0,
      });
    }
    return lobes;
  }

  const backWash = createCurtain(8, 1, 0.58, 0.028);
  const frontWash = createCurtain(10, 2, 0.42, 0.04);
  const blooms = [];
  const ripples = [];
  const MAX_BLOOMS = 40;
  const MAX_RIPPLES = 24;

  // Reusable offscreen canvas so layered washes stay truly translucent over each other
  const layerCanvas = document.createElement('canvas');
  const lctx = layerCanvas.getContext('2d');

  function sampleColorStopsFromHero() {
    try {
      const w = 72;
      const h = 16;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      octx.drawImage(
        heroImg,
        0,
        Math.max(0, heroImg.naturalHeight * 0.68),
        heroImg.naturalWidth,
        heroImg.naturalHeight * 0.32,
        0,
        0,
        w,
        h
      );
      const data = octx.getImageData(0, 0, w, h).data;
      const stops = [];
      const stopUs = [0.0, 0.22, 0.44, 0.64, 0.84, 1.0];
      for (const u of stopUs) {
        const cx = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
        let r = 0, g = 0, b = 0, count = 0;
        for (let dx = -4; dx <= 4; dx++) {
          const px = Math.min(w - 1, Math.max(0, cx + dx));
          for (let py = 0; py < h; py++) {
            const idx = (py * w + px) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count++;
          }
        }
        r /= count;
        g /= count;
        b /= count;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 180) {
          r = u < 0.34 ? 66 : 148;
          g = u < 0.34 ? 60 : 66;
          b = u < 0.34 ? 74 : 66;
        } else {
          const avg = (r + g + b) / 3;
          r = Math.min(255, Math.max(0, r + (r - avg) * 0.35));
          g = Math.min(255, Math.max(0, g + (g - avg) * 0.35));
          b = Math.min(255, Math.max(0, b + (b - avg) * 0.35));
        }
        stops.push({ u, c: [Math.round(r), Math.round(g), Math.round(b)] });
      }
      colorStops = stops;
    } catch {
      // Keep curated fallback stops
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    layerCanvas.width = canvas.width;
    layerCanvas.height = canvas.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function isDarkMode() {
    const theme = document.documentElement.getAttribute('data-theme');
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function lerpColorAt(u) {
    const clamped = Math.min(1, Math.max(0, u));
    for (let i = 0; i < colorStops.length - 1; i++) {
      const a = colorStops[i];
      const b = colorStops[i + 1];
      if (clamped >= a.u && clamped <= b.u) {
        const t = (clamped - a.u) / Math.max(0.0001, b.u - a.u);
        return [
          Math.round(a.c[0] + (b.c[0] - a.c[0]) * t),
          Math.round(a.c[1] + (b.c[1] - a.c[1]) * t),
          Math.round(a.c[2] + (b.c[2] - a.c[2]) * t),
        ];
      }
    }
    return colorStops[colorStops.length - 1].c;
  }

  function rgba(c, a) {
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }

  function spawnSplashBloom(x, y, color, strength) {
    if (blooms.length >= MAX_BLOOMS) blooms.shift();
    blooms.push({
      x: x + (Math.random() - 0.5) * 28,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 1.4 * strength,
      vy: -(0.6 + Math.random() * 1.8) * strength,
      r: 16 + Math.random() * 24 * Math.min(1.4, strength),
      grow: 0.9 + Math.random() * 1.2,
      life: 1,
      decay: 0.02 + Math.random() * 0.015,
      color,
    });

    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({
      x,
      y,
      rx: 14,
      maxRx: 52 + Math.random() * 68 * Math.min(1.5, strength),
      life: 0.65,
      decay: 0.02 + Math.random() * 0.01,
      color,
    });
  }

  function updateCurtain(lobes, scrollY, exposedBelowHero, scrollProgress, maxLen) {
    for (let i = 0; i < lobes.length; i++) {
      const l = lobes[i];
      const idle = 18 + Math.sin(l.phase + time * 0.45) * 8;
      const target =
        scrollY < 16
          ? idle
          : Math.min(
              maxLen,
              idle + exposedBelowHero * (0.28 + l.reach * 0.58) + scrollProgress * 95 * l.reach
            );
      // Smooth viscous flow down; slightly brisker pull-up on reverse scroll
      const ease = target < l.len ? Math.min(0.14, l.vis * 2.2) : l.vis;
      l.vel = l.vel * 0.76 + (target - l.len) * ease;
      l.len = Math.max(10, l.len + l.vel);
    }
  }

  function drawCurtain(lobes, heroLeft, heroWidth, topY, alphaPeak, alphaMid, alphaEdge) {
    // Extend slightly beyond hero left/right edges so the wash breathes naturally
    const bleedX = Math.min(56, Math.max(18, (vw - heroWidth) * 0.4));
    const leftX = heroLeft - bleedX;
    const width = heroWidth + bleedX * 2;
    const count = lobes.length;

    const pts = [];
    let deepest = 0;
    for (let i = 0; i < count; i++) {
      const l = lobes[i];
      const wave = Math.sin(time * 0.55 + l.phase) * l.amp * 0.28;
      const x = leftX + (i / (count - 1)) * width;
      const y = topY + l.len + wave;
      if (y > deepest) deepest = y;
      pts.push({ x, y });
    }
    if (deepest < -20 || topY > vh + 20) return;

    const drawTop = Math.max(-20, topY);
    const bottomRef = Math.min(Math.max(drawTop + 40, deepest), vh + 80);

    lctx.clearRect(0, 0, vw, vh);
    lctx.globalCompositeOperation = 'source-over';

    // Smooth continuous wavy curtain path (broad rounded watercolor tongues)
    lctx.beginPath();
    lctx.moveTo(pts[0].x, drawTop);
    lctx.lineTo(pts[0].x, Math.min(vh + 80, pts[0].y));
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = (curr.x + next.x) * 0.5;
      const cy = Math.min(vh + 80, curr.y);
      const ny = Math.min(vh + 80, next.y);
      lctx.bezierCurveTo(midX, cy, midX, ny, next.x, ny);
    }
    lctx.lineTo(pts[pts.length - 1].x, drawTop);
    lctx.closePath();

    // Horizontal pigment gradient matching hero-banner.jpg
    const hGrad = lctx.createLinearGradient(leftX, 0, leftX + width, 0);
    for (const stop of colorStops) {
      hGrad.addColorStop(stop.u, rgba(stop.c, 1));
    }
    lctx.fillStyle = hGrad;
    lctx.fill();

    // Vertical opacity fade so drips soften naturally and keep content readable
    lctx.globalCompositeOperation = 'destination-in';
    const vMask = lctx.createLinearGradient(0, drawTop, 0, bottomRef);
    vMask.addColorStop(0, `rgba(0,0,0,${alphaPeak})`);
    vMask.addColorStop(0.55, `rgba(0,0,0,${alphaMid})`);
    vMask.addColorStop(1, `rgba(0,0,0,${alphaEdge})`);
    lctx.fillStyle = vMask;
    lctx.fillRect(0, 0, vw, vh);
    lctx.globalCompositeOperation = 'source-over';

    ctx.drawImage(layerCanvas, 0, 0, vw, vh);
  }

  function frame() {
    if (!running) return;
    time += 0.016;

    const scrollY = window.scrollY;
    const deltaY = scrollY - lastScrollY;
    lastScrollY = scrollY;
    if (scrollY > maxScrollReached) maxScrollReached = scrollY;
    smoothScrollVel = smoothScrollVel * 0.8 + deltaY * 0.2;
    if (topSplashCooldown > 0) topSplashCooldown -= 0.016;

    const heroRect = heroMedia.getBoundingClientRect();
    const topY = heroRect.bottom;
    const heroLeft = heroRect.left;
    const heroWidth = heroRect.width;
    const heroBottomDoc = topY + scrollY;

    const maxDocScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const scrollProgress = Math.min(1, Math.max(0, scrollY / maxDocScroll));
    const exposedBelowHero = Math.max(0, scrollY + vh - heroBottomDoc);
    const maxLen = Math.max(200, document.documentElement.scrollHeight - heroBottomDoc);

    const dark = isDarkMode();
    ctx.clearRect(0, 0, vw, vh);

    updateCurtain(backWash, scrollY, exposedBelowHero, scrollProgress, maxLen);
    updateCurtain(frontWash, scrollY, exposedBelowHero, scrollProgress, maxLen);

    // Subtle, readable watercolor wash opacities (never overpowering text or artwork)
    if (dark) {
      drawCurtain(backWash, heroLeft, heroWidth, topY, 0.22, 0.14, 0.06);
      drawCurtain(frontWash, heroLeft, heroWidth, topY, 0.26, 0.15, 0.05);
    } else {
      drawCurtain(backWash, heroLeft, heroWidth, topY, 0.16, 0.1, 0.04);
      drawCurtain(frontWash, heroLeft, heroWidth, topY, 0.2, 0.11, 0.035);
    }

    // Soft splash blooms when scrolling back up
    if (smoothScrollVel < -2.6 && time - lastBloomTime > 0.12) {
      const strength = Math.min(1.5, Math.max(0.65, Math.abs(smoothScrollVel) / 14));
      const idx = Math.floor(Math.random() * frontWash.length);
      const lobe = frontWash[idx];
      const bx = heroLeft + lobe.u * heroWidth;
      const by = Math.min(vh - 20, Math.max(topY + 4, topY + lobe.len * 0.72));
      if (by > -10 && by < vh + 10) {
        spawnSplashBloom(bx, by, lerpColorAt(lobe.u), strength);
        lastBloomTime = time;
      }
    }

    // Gentle wide splash across the hero edge when returning to the top
    if (scrollY < 32 && maxScrollReached > 180 && topSplashCooldown <= 0 && topY > 0) {
      for (let i = 0; i < 4; i++) {
        const u = 0.15 + i * 0.23;
        spawnSplashBloom(heroLeft + u * heroWidth, topY + 6, lerpColorAt(u), 1.15);
      }
      maxScrollReached = 0;
      topSplashCooldown = 1.1;
    }

    // Render soft radial watercolor splash blooms
    for (let i = blooms.length - 1; i >= 0; i--) {
      const b = blooms[i];
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.04;
      b.r += b.grow;
      b.life -= b.decay;
      if (b.life <= 0) {
        blooms.splice(i, 1);
        continue;
      }
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      const peak = b.life * (dark ? 0.16 : 0.13);
      g.addColorStop(0, rgba(b.color, peak));
      g.addColorStop(0.65, rgba(b.color, peak * 0.45));
      g.addColorStop(1, rgba(b.color, 0));
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }

    // Render soft expanding horizontal water ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.rx += (rp.maxRx - rp.rx) * 0.09;
      rp.life -= rp.decay;
      if (rp.life <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.rx, rp.rx * 0.22, 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rp.color, rp.life * (dark ? 0.24 : 0.18));
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

  if (heroImg.complete && heroImg.naturalWidth > 0) {
    sampleColorStopsFromHero();
  } else {
    heroImg.addEventListener('load', sampleColorStopsFromHero, { once: true });
  }

  requestAnimationFrame(frame);
})();
