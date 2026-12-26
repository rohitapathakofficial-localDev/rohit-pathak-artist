// Scroll-driven watercolor & graphite drip animation leaking from the hero image.
// Drips gradually extend downward as the user scrolls down and retract with a
// subtle water-like splash of droplets and ripples when scrolling back up.
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.getElementById('drip-canvas');
  const heroMedia = document.querySelector('.hero-media');
  const heroImg = document.querySelector('.hero-media .banner');
  if (!canvas || !heroMedia || !heroImg) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Curated fallback pigments matching hero-banner.jpg (portrait graphite -> red sphere -> umber figures)
  const FALLBACK_PALETTE = [
    [46, 42, 52],   // graphite charcoal
    [68, 63, 74],   // pencil slate
    [138, 42, 46],  // deep crimson
    [172, 54, 52],  // sphere red
    [156, 78, 78],  // dusty rose
    [108, 72, 66],  // warm umber
    [78, 56, 52],   // dark sepia
  ];

  let vw = 0;
  let vh = 0;
  let dpr = 1;
  let lastScrollY = window.scrollY;
  let maxScrollReached = window.scrollY;
  let smoothScrollVel = 0;
  let topSplashCooldown = 0;
  let running = true;
  let time = 0;

  const DRIP_COUNT = 22;
  const drips = [];
  const splashes = [];
  const ripples = [];
  const MAX_SPLASHES = 160;
  const MAX_RIPPLES = 36;

  // Deterministic pseudo-random helper so layout feels composed, not erratic
  function seeded(i, salt) {
    const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function samplePaletteFromHero() {
    const sampled = [];
    try {
      const w = 96;
      const h = 14;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      octx.drawImage(
        heroImg,
        0,
        Math.max(0, heroImg.naturalHeight * 0.72),
        heroImg.naturalWidth,
        heroImg.naturalHeight * 0.28,
        0,
        0,
        w,
        h
      );
      const data = octx.getImageData(0, 0, w, h).data;
      for (let i = 0; i < DRIP_COUNT; i++) {
        const u = 0.02 + (i / (DRIP_COUNT - 1)) * 0.96;
        const cx = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
        let r = 0, g = 0, b = 0, count = 0;
        for (let dx = -2; dx <= 2; dx++) {
          const px = Math.min(w - 1, Math.max(0, cx + dx));
          for (let py = 0; py < h; py++) {
            const idx = (py * w + px) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count++;
          }
        }
        r = r / count;
        g = g / count;
        b = b / count;
        // Gently enrich pigment contrast so washes feel like watercolour/ink
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 185) {
          // Lift very pale paper pixels toward charcoal graphite / muted rose
          const isLeft = u < 0.36;
          if (isLeft) {
            r = 56; g = 52; b = 64;
          } else {
            r = 152; g = 68; b = 68;
          }
        } else {
          // Slightly saturate red/warm regions
          const avg = (r + g + b) / 3;
          r = Math.min(255, Math.max(0, r + (r - avg) * 0.45));
          g = Math.min(255, Math.max(0, g + (g - avg) * 0.45));
          b = Math.min(255, Math.max(0, b + (b - avg) * 0.45));
        }
        sampled.push([Math.round(r), Math.round(g), Math.round(b)]);
      }
      return sampled;
    } catch {
      return null;
    }
  }

  function initDrips() {
    drips.length = 0;
    for (let i = 0; i < DRIP_COUNT; i++) {
      const baseU = 0.02 + (i / (DRIP_COUNT - 1)) * 0.96;
      const jitter = (seeded(i, 1) - 0.5) * 0.032;
      const u = Math.min(0.985, Math.max(0.015, baseU + jitter));
      const isEdge = u < 0.09 || u > 0.91;
      const isCenterRed = u > 0.34 && u < 0.66;
      const fb = FALLBACK_PALETTE[Math.min(
        FALLBACK_PALETTE.length - 1,
        Math.floor(u * FALLBACK_PALETTE.length)
      )];

      drips.push({
        u,
        color: fb.slice(),
        width: isEdge
          ? 7 + seeded(i, 2) * 9
          : isCenterRed
            ? 4.5 + seeded(i, 2) * 9.5
            : 3.5 + seeded(i, 2) * 7.5,
        viscosity: 0.018 + seeded(i, 3) * 0.045,
        reachFactor: isEdge
          ? 0.85 + seeded(i, 4) * 0.35
          : 0.36 + seeded(i, 4) * 0.82,
        idleLength: 8 + seeded(i, 5) * (isCenterRed ? 34 : 20),
        phase: seeded(i, 6) * Math.PI * 2,
        swayAmp: 1.5 + seeded(i, 7) * 5.2,
        swayFreq: 0.008 + seeded(i, 8) * 0.01,
        length: 6 + seeded(i, 5) * 14,
        velocity: 0,
        lastSplashTime: 0,
      });
    }
  }

  function applySampledColors() {
    const palette = samplePaletteFromHero();
    if (!palette) return;
    for (let i = 0; i < drips.length; i++) {
      drips[i].color = palette[i] || drips[i].color;
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnSplash(x, y, color, count, strength) {
    for (let i = 0; i < count; i++) {
      if (splashes.length >= MAX_SPLASHES) splashes.shift();
      const spread = (Math.random() - 0.5) * Math.PI * 1.15;
      const speed = (1.6 + Math.random() * 4.4) * strength;
      splashes.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 4,
        vx: Math.sin(spread) * speed * 1.15,
        vy: -Math.abs(Math.cos(spread)) * speed - 0.8 * strength,
        r: 1.6 + Math.random() * 3.8 * Math.min(1.4, strength),
        life: 1,
        decay: 0.018 + Math.random() * 0.022,
        color,
      });
    }
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({
      x,
      y,
      rx: 4,
      ry: 1.5,
      maxRx: 18 + Math.random() * 28 * Math.min(1.6, strength),
      life: 0.72,
      decay: 0.024 + Math.random() * 0.012,
      color,
    });
  }

  function rgba(c, a) {
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }

  function isDarkMode() {
    const theme = document.documentElement.getAttribute('data-theme');
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function drawDrip(x, topY, len, d, dark) {
    if (len <= 1) return;
    const tipY = topY + len;
    // Skip drawing only if completely above viewport
    if (tipY < -40 || topY > vh + 40) return;

    const clampedBottom = Math.min(tipY, vh + 40);
    const drawnLen = clampedBottom - topY;
    const segments = Math.max(8, Math.min(44, Math.ceil(drawnLen / 22)));
    const step = drawnLen / segments;

    const sway = (y) => {
      const dist = y - topY;
      const taper = Math.min(1, dist / 90);
      return Math.sin(dist * d.swayFreq + d.phase + time * 0.35) * d.swayAmp * taper;
    };

    const bodyAlpha = dark ? 0.5 : 0.42;
    const haloAlpha = dark ? 0.18 : 0.15;

    // 1. Soft watercolor bleed halo behind the main stream
    ctx.beginPath();
    ctx.moveTo(x - d.width * 1.15, topY);
    for (let s = 1; s <= segments; s++) {
      const yy = topY + s * step;
      const frac = (yy - topY) / Math.max(1, len);
      const w = d.width * (1.28 - frac * 0.42);
      ctx.lineTo(x + sway(yy) - w, yy);
    }
    for (let s = segments; s >= 1; s--) {
      const yy = topY + s * step;
      const frac = (yy - topY) / Math.max(1, len);
      const w = d.width * (1.28 - frac * 0.42);
      ctx.lineTo(x + sway(yy) + w, yy);
    }
    ctx.closePath();
    ctx.fillStyle = rgba(d.color, haloAlpha);
    ctx.fill();

    // 2. Main tapered ink/watercolour stream with hanging drop tip
    const grad = ctx.createLinearGradient(0, topY, 0, tipY);
    grad.addColorStop(0, rgba(d.color, bodyAlpha * 1.25));
    grad.addColorStop(0.55, rgba(d.color, bodyAlpha));
    grad.addColorStop(1, rgba(d.color, Math.min(0.82, bodyAlpha * 1.55)));

    ctx.beginPath();
    const startW = d.width * 0.92;
    ctx.moveTo(x - startW, topY);
    for (let s = 1; s <= segments; s++) {
      const yy = topY + s * step;
      const frac = (yy - topY) / Math.max(1, len);
      const neck = Math.sin(frac * Math.PI * 3 + d.phase) * 0.08;
      const w = Math.max(1.2, d.width * (0.68 - frac * 0.36 + neck));
      ctx.lineTo(x + sway(yy) - w, yy);
    }
    const endX = x + sway(clampedBottom);
    const bulbR = d.width * (0.72 + Math.min(0.28, len / 900));
    if (tipY <= vh + 40) {
      ctx.bezierCurveTo(
        endX - bulbR * 0.95,
        tipY - bulbR * 0.45,
        endX - bulbR * 0.85,
        tipY + bulbR * 0.78,
        endX,
        tipY + bulbR * 0.82
      );
      ctx.bezierCurveTo(
        endX + bulbR * 0.85,
        tipY + bulbR * 0.78,
        endX + bulbR * 0.95,
        tipY - bulbR * 0.45,
        endX + d.width * 0.35,
        tipY - bulbR * 0.7
      );
    }
    for (let s = segments; s >= 1; s--) {
      const yy = topY + s * step;
      const frac = (yy - topY) / Math.max(1, len);
      const neck = Math.sin(frac * Math.PI * 3 + d.phase) * 0.08;
      const w = Math.max(1.2, d.width * (0.68 - frac * 0.36 + neck));
      ctx.lineTo(x + sway(yy) + w, yy);
    }
    ctx.lineTo(x + startW, topY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 3. Subtle wet specular highlight on the teardrop tip
    if (tipY <= vh + 30 && len > 10) {
      ctx.beginPath();
      ctx.arc(endX - bulbR * 0.24, tipY + bulbR * 0.05, Math.max(0.9, bulbR * 0.22), 0, Math.PI * 2);
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.52)';
      ctx.fill();
    }
  }

  function frame() {
    if (!running) return;
    time += 0.016;

    const scrollY = window.scrollY;
    const deltaY = scrollY - lastScrollY;
    lastScrollY = scrollY;
    if (scrollY > maxScrollReached) maxScrollReached = scrollY;
    smoothScrollVel = smoothScrollVel * 0.78 + deltaY * 0.22;
    if (topSplashCooldown > 0) topSplashCooldown -= 0.016;

    const heroRect = heroMedia.getBoundingClientRect();
    const heroBottomViewport = heroRect.bottom;
    const heroLeft = heroRect.left;
    const heroWidth = heroRect.width;

    // Document-relative bottom edge of hero & how far user has scrolled below it
    const heroBottomDoc = heroBottomViewport + scrollY;
    const maxDocScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const scrollProgress = Math.min(1, Math.max(0, scrollY / maxDocScroll));
    const exposedBelowHero = Math.max(0, scrollY + vh - heroBottomDoc);

    const dark = isDarkMode();
    ctx.clearRect(0, 0, vw, vh);

    // Subtle pooling edge directly under the hero border when visible
    if (heroBottomViewport > -10 && heroBottomViewport < vh + 20) {
      const seamGrad = ctx.createLinearGradient(0, heroBottomViewport - 2, 0, heroBottomViewport + 14);
      seamGrad.addColorStop(0, dark ? 'rgba(138, 42, 46, 0.35)' : 'rgba(138, 42, 46, 0.24)');
      seamGrad.addColorStop(1, 'rgba(138, 42, 46, 0)');
      ctx.fillStyle = seamGrad;
      ctx.fillRect(heroLeft, heroBottomViewport - 1, heroWidth, 15);
    }

    const scrollingUpHard = smoothScrollVel < -2.4;

    // Trigger celebratory splash across hero bottom edge when returning to the top
    if (scrollY < 32 && maxScrollReached > 180 && topSplashCooldown <= 0 && heroBottomViewport > 0) {
      for (let i = 0; i < 6; i++) {
        const d = drips[Math.floor(Math.random() * drips.length)];
        const sx = heroLeft + d.u * heroWidth;
        spawnSplash(sx, heroBottomViewport, d.color, 5, 1.1);
      }
      maxScrollReached = 0;
      topSplashCooldown = 1.2;
    }

    // Update & render each drip stream
    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      const x = heroLeft + d.u * heroWidth;

      // Target length slowly follows scroll down the entire page, retracts as you scroll up
      const travelReach =
        scrollY < 20
          ? d.idleLength
          : d.idleLength + exposedBelowHero * (0.42 + d.reachFactor * 0.62) + scrollProgress * 120 * d.reachFactor;
      const targetLen = Math.max(d.idleLength, Math.min(document.documentElement.scrollHeight - heroBottomDoc, travelReach));

      // Retract slightly faster than dripping so upward scroll triggers a crisp splash feel
      const ease = targetLen < d.length ? Math.min(0.14, d.viscosity * 2.2) : d.viscosity;
      const prevLen = d.length;
      const force = (targetLen - d.length) * ease;
      d.velocity = d.velocity * 0.72 + force;
      d.length = Math.max(4, d.length + d.velocity);

      // Spawn water-like splash droplets when retracting during upward scroll
      const tipViewportY = heroBottomViewport + d.length;
      if (
        (scrollingUpHard || d.length < prevLen - 2.6) &&
        tipViewportY > 0 &&
        tipViewportY < vh &&
        time - d.lastSplashTime > 0.14 &&
        Math.random() < Math.min(0.65, Math.abs(smoothScrollVel) / 14)
      ) {
        const strength = Math.min(1.5, Math.max(0.65, Math.abs(smoothScrollVel) / 12));
        spawnSplash(x, Math.max(heroBottomViewport, tipViewportY), d.color, 2 + Math.floor(Math.random() * 3), strength);
        d.lastSplashTime = time;
      }

      drawDrip(x, heroBottomViewport, d.length, d, dark);
    }

    // Update & render expanding water ripple rings
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.rx += (rp.maxRx - rp.rx) * 0.12;
      rp.ry = rp.rx * 0.34;
      rp.life -= rp.decay;
      if (rp.life <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, rp.rx, rp.ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(rp.color, rp.life * (dark ? 0.55 : 0.45));
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Update & render flying splash droplets
    for (let i = splashes.length - 1; i >= 0; i--) {
      const sp = splashes[i];
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.vy += 0.24; // gravity
      sp.vx *= 0.985;
      sp.life -= sp.decay;
      if (sp.life <= 0) {
        splashes.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * (0.45 + 0.55 * sp.life), 0, Math.PI * 2);
      ctx.fillStyle = rgba(sp.color, sp.life * (dark ? 0.72 : 0.62));
      ctx.fill();
    }

    requestAnimationFrame(frame);
  }

  initDrips();
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

  if (heroImg.complete && heroImg.naturalWidth > 0) {
    applySampledColors();
  } else {
    heroImg.addEventListener('load', applySampledColors, { once: true });
  }

  requestAnimationFrame(frame);
})();
