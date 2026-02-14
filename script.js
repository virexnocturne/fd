(() => {
  const body = document.body;
  const enterBtn = document.getElementById("enterBtn");
  const entryGate = document.getElementById("entryGate");
  const bgAudio = document.getElementById("bgAudio");
  const chapterLabel = document.getElementById("chapterLabel");
  const runtimeFill = document.getElementById("runtimeFill");
  const lockLabel = document.getElementById("lockLabel");
  const routeLine = document.getElementById("routeLine");
  const promiseScene = document.getElementById("promise");
  const silenceFade = document.getElementById("silenceFade");
  const afterPromiseNav = document.getElementById("afterPromiseNav");
  const nextForeverBtn = document.getElementById("nextForeverBtn");
  const cursorGlow = document.getElementById("cursorGlow");
  const stayButton = document.getElementById("stayButton");
  const stayReveal = document.getElementById("stayReveal");

  const scenes = Array.from(document.querySelectorAll(".scene"));
  const parallaxLayers = Array.from(document.querySelectorAll("[data-parallax]"));
  const revealNodes = Array.from(document.querySelectorAll(".reveal"));
  const choiceLines = Array.from(document.querySelectorAll(".choice-line"));
  const totalRevealCount = revealNodes.length + choiceLines.length;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lowPerformanceMode = window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const revealedNodes = new WeakSet();
  const scenePlayed = new WeakSet();
  const sceneLocked = new WeakSet();
  const parallaxPositions = new WeakMap();

  const blockedKeys = new Set([
    "ArrowUp",
    "ArrowDown",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    "Space"
  ]);

  const autoScrollScenes = new Map([
    ["met", { startDelay: 4200, duration: 23500, viewportHoldRatio: 0.86 }],
    ["love", { startDelay: 4800, duration: 27500, viewportHoldRatio: 0.88 }],
    ["promise", { startDelay: 5200, duration: 26500, viewportHoldRatio: 0.88 }]
  ]);

  const chapterAtmosphereModes = new Map([
    [1, "distance"],
    [2, "met"],
    [3, "love"],
    [4, "shakar"],
    [5, "hard"],
    [6, "choice"],
    [7, "future"],
    [8, "promise"]
  ]);

  let revealedCount = 0;
  let activeScene = null;
  let lockIntervalId = 0;
  let lockEndsAt = 0;
  let storyStarted = false;
  let endingQueued = false;
  let scrollTicking = false;

  let backgroundAudioReady = false;
  let unlockHandlersAttached = false;
  let unlockResumeHandler = null;
  let audioLifecycleBound = false;
  let autoScrollFrameId = 0;
  let autoScrollStartTimeoutId = 0;
  let lastAudioMoodUpdateAt = 0;
  let atmosphereEngine = null;

  if (lowPerformanceMode) {
    body.classList.add("perf-lite");
  }

  setupRouteLine();
  setupCursorGlow();
  atmosphereEngine = setupAtmosphereEngine();
  setupChoiceButton();
  setupScrollGuards();
  setupPromiseNextButton();

  enterBtn.addEventListener("click", async () => {
    body.classList.add("started");
    entryGate.classList.add("is-hidden");

    await enableBackgroundAudio();

    if (!storyStarted) {
      startStory();
    }
  });

  function startStory() {
    storyStarted = true;
    window.scrollTo({ top: 0, behavior: "auto" });

    sceneObserver.observe(scenes[0]);
    for (let i = 1; i < scenes.length; i += 1) {
      sceneObserver.observe(scenes[i]);
    }

    activateScene(scenes[0]);
    if (atmosphereEngine) {
      atmosphereEngine.setMode(getAtmosphereModeFromScene(scenes[0]));
    }
    requestFrameUpdate();

    window.addEventListener(
      "scroll",
      () => {
        if (atmosphereEngine) {
          atmosphereEngine.signalScroll();
        }
        requestFrameUpdate();
      },
      { passive: true }
    );

    window.addEventListener(
      "resize",
      () => {
        requestFrameUpdate();
      },
      { passive: true }
    );
  }

  const sceneObserver = new IntersectionObserver(
    (entries) => {
      if (!storyStarted) {
        return;
      }

      let candidate = null;
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        if (!candidate || entry.intersectionRatio > candidate.intersectionRatio) {
          candidate = entry;
        }
      }

      if (candidate) {
        activateScene(candidate.target);
      }
    },
    {
      threshold: [0.4, 0.56, 0.72]
    }
  );

  function activateScene(scene) {
    if (activeScene === scene) {
      return;
    }

    cancelSceneAutoScroll();

    if (activeScene) {
      activeScene.classList.remove("is-active");
    }

    activeScene = scene;
    activeScene.classList.add("is-active");

    const chapter = Number(scene.dataset.scene || 1);
    chapterLabel.textContent = `Chapter ${chapter} / ${scenes.length}`;
    if (atmosphereEngine) {
      atmosphereEngine.setMode(getAtmosphereModeFromScene(scene));
    }

    if (!scenePlayed.has(scene)) {
      scenePlayed.add(scene);
      queueSceneReveals(scene);

      if (scene.id === "distance") {
        drawRoute();
      }

      if (scene.id === "promise") {
        queueEndingEffects();
      }
    }

    if (!sceneLocked.has(scene)) {
      sceneLocked.add(scene);
      beginSceneLock(scene);
    }

    requestFrameUpdate();
  }

  function queueSceneReveals(scene) {
    const lines = Array.from(scene.querySelectorAll(".reveal"));
    if (prefersReducedMotion) {
      for (const line of lines) {
        revealNode(line);
      }
      return;
    }
    for (const line of lines) {
      const delay = Number(line.dataset.delay || 0);
      window.setTimeout(() => {
        revealNode(line);
      }, delay);
    }
  }

  function revealNode(node) {
    if (revealedNodes.has(node)) {
      return;
    }
    node.classList.add("is-visible");
    revealedNodes.add(node);
    revealedCount += 1;
    updateProgress();
  }

  function beginSceneLock(scene) {
    if (prefersReducedMotion) {
      return;
    }

    const duration = Number(scene.dataset.lock || 0);
    if (!duration) {
      return;
    }

    lockEndsAt = performance.now() + duration;
    body.classList.add("scene-locked");
    scene.scrollIntoView({ behavior: "smooth", block: "start" });

    if (lockIntervalId) {
      window.clearInterval(lockIntervalId);
    }

    lockIntervalId = window.setInterval(() => {
      const msLeft = Math.max(0, lockEndsAt - performance.now());
      if (msLeft <= 0) {
        releaseSceneLock();
        return;
      }
      lockLabel.textContent = `Stay in this moment... ${Math.ceil(msLeft / 1000)}s`;
    }, 120);

    startSceneAutoScroll(scene);
  }

  function releaseSceneLock() {
    cancelSceneAutoScroll();

    if (lockIntervalId) {
      window.clearInterval(lockIntervalId);
      lockIntervalId = 0;
    }
    body.classList.remove("scene-locked");
    lockLabel.textContent = "Scroll when ready.";

    window.setTimeout(() => {
      if (!body.classList.contains("scene-locked")) {
        lockLabel.textContent = "";
      }
    }, 2000);
  }

  function startSceneAutoScroll(scene) {
    const config = autoScrollScenes.get(scene.id);
    if (!config) {
      return;
    }

    cancelSceneAutoScroll();
    autoScrollStartTimeoutId = window.setTimeout(() => {
      runSceneAutoScroll(scene, config);
    }, config.startDelay);
  }

  function runSceneAutoScroll(scene, config) {
    if (!activeScene || activeScene !== scene || !body.classList.contains("scene-locked")) {
      return;
    }

    const sceneTop = scene.offsetTop;
    const fromY = Math.max(window.scrollY, sceneTop);
    const sceneBottom = sceneTop + scene.offsetHeight;
    const holdRatio = Math.min(0.92, Math.max(0.72, config.viewportHoldRatio || 0.86));
    const toY = Math.max(fromY, sceneBottom - window.innerHeight * holdRatio);
    const distance = toY - fromY;
    if (distance < 8) {
      return;
    }

    const duration = Math.max(1200, config.duration || 22000);
    let startTime = 0;
    let lastPaintAt = 0;

    const step = (timestamp) => {
      if (lowPerformanceMode && timestamp - lastPaintAt < 30) {
        autoScrollFrameId = window.requestAnimationFrame(step);
        return;
      }
      lastPaintAt = timestamp;

      if (!startTime) {
        startTime = timestamp;
      }

      if (!activeScene || activeScene !== scene || !body.classList.contains("scene-locked")) {
        autoScrollFrameId = 0;
        return;
      }

      const elapsed = timestamp - startTime;
      const t = Math.min(1, elapsed / duration);
      // Slow cinematic drift that accelerates gently, then settles.
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
      window.scrollTo({ top: fromY + distance * eased, behavior: "auto" });
      if (atmosphereEngine) {
        atmosphereEngine.signalScroll();
      }
      requestFrameUpdate();

      if (t < 1) {
        autoScrollFrameId = window.requestAnimationFrame(step);
        return;
      }

      autoScrollFrameId = 0;
    };

    autoScrollFrameId = window.requestAnimationFrame(step);
  }

  function cancelSceneAutoScroll() {
    if (autoScrollStartTimeoutId) {
      window.clearTimeout(autoScrollStartTimeoutId);
      autoScrollStartTimeoutId = 0;
    }

    if (autoScrollFrameId) {
      window.cancelAnimationFrame(autoScrollFrameId);
      autoScrollFrameId = 0;
    }
  }

  function setupScrollGuards() {
    const stopIfLocked = (event) => {
      if (!body.classList.contains("scene-locked")) {
        return;
      }
      event.preventDefault();
    };

    window.addEventListener("wheel", stopIfLocked, { passive: false });
    window.addEventListener("touchmove", stopIfLocked, { passive: false });
    window.addEventListener("keydown", (event) => {
      if (!body.classList.contains("scene-locked")) {
        return;
      }
      if (blockedKeys.has(event.code) || blockedKeys.has(event.key)) {
        event.preventDefault();
      }
    });
  }

  function setupRouteLine() {
    if (!routeLine) {
      return;
    }
    const routeLength = routeLine.getTotalLength();
    routeLine.style.strokeDasharray = `${routeLength}`;
    routeLine.style.strokeDashoffset = `${routeLength}`;
  }

  function drawRoute() {
    if (!routeLine) {
      return;
    }
    routeLine.classList.add("is-drawn");
  }

  function queueEndingEffects() {
    if (endingQueued || !promiseScene) {
      return;
    }
    endingQueued = true;

    window.setTimeout(() => {
      promiseScene.classList.add("bloom");
    }, 35000);

    window.setTimeout(() => {
      if (silenceFade) {
        silenceFade.classList.add("is-visible");
      }
    }, 39000);

    const nextButtonDelay = prefersReducedMotion ? 2200 : 40500;
    window.setTimeout(() => {
      if (!afterPromiseNav) {
        return;
      }
      afterPromiseNav.classList.add("is-visible");
      afterPromiseNav.setAttribute("aria-hidden", "false");
    }, nextButtonDelay);
  }

  function setupPromiseNextButton() {
    if (!nextForeverBtn) {
      return;
    }

    nextForeverBtn.addEventListener("click", () => {
      try {
        sessionStorage.setItem("fromPromiseEnding", "1");
      } catch {
        // Ignore storage failures; navigation still works.
      }
    });
  }

  function setupChoiceButton() {
    if (!stayButton || !stayReveal) {
      return;
    }

    stayButton.addEventListener("pointerdown", (event) => {
      const ripple = document.createElement("span");
      ripple.className = "ripple";
      ripple.style.left = `${event.offsetX}px`;
      ripple.style.top = `${event.offsetY}px`;
      ripple.style.width = "16px";
      ripple.style.height = "16px";
      stayButton.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 720);
    });

    stayButton.addEventListener("click", () => {
      if (stayReveal.classList.contains("is-open")) {
        return;
      }

      stayReveal.classList.add("is-open");
      stayButton.classList.add("is-used");

      if (prefersReducedMotion) {
        for (const line of choiceLines) {
          revealNode(line);
          line.classList.add("is-visible");
        }
        return;
      }

      for (const line of choiceLines) {
        const delay = Number(line.dataset.choiceDelay || 0);
        window.setTimeout(() => {
          revealNode(line);
          line.classList.add("is-visible");
        }, delay);
      }
    });
  }

  function requestFrameUpdate() {
    if (scrollTicking) {
      return;
    }
    scrollTicking = true;
    window.requestAnimationFrame(() => {
      updateParallax();
      updateProgress();
      scrollTicking = false;
    });
  }

  function updateParallax() {
    if (prefersReducedMotion) {
      return;
    }

    const viewportMiddle = window.innerHeight * 0.5;
    for (const layer of parallaxLayers) {
      const baseDepth = Number(layer.dataset.parallax || 0);
      const depth = lowPerformanceMode ? baseDepth * 0.48 : baseDepth;
      const rect = layer.getBoundingClientRect();
      const distanceFromCenter = rect.top + rect.height * 0.5 - viewportMiddle;
      const travel = -distanceFromCenter * depth;
      const precision = lowPerformanceMode ? 1 : 2;
      const snappedTravel = Number(travel.toFixed(precision));
      if (parallaxPositions.get(layer) === snappedTravel) {
        continue;
      }
      parallaxPositions.set(layer, snappedTravel);
      layer.style.transform = `translate3d(0, ${snappedTravel}px, 0)`;
    }
  }

  function updateProgress() {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const scrollProgress = maxScroll > 0 ? window.scrollY / maxScroll : 0;
    const revealProgress = totalRevealCount > 0 ? revealedCount / totalRevealCount : 0;
    const combinedProgress = Math.min(1, Math.max(revealProgress, scrollProgress * 0.9));

    runtimeFill.style.transform = `scaleX(${combinedProgress})`;
    updateAudioMood(combinedProgress);
  }

  function setupCursorGlow() {
    if (!cursorGlow) {
      return;
    }
    const desktopPointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!desktopPointer.matches) {
      return;
    }

    window.addEventListener("pointermove", (event) => {
      cursorGlow.classList.add("is-visible");
      cursorGlow.style.transform = `translate3d(${event.clientX - 13}px, ${event.clientY - 13}px, 0)`;
    });

    window.addEventListener("pointerleave", () => {
      cursorGlow.classList.remove("is-visible");
    });
  }

  function setupAtmosphereEngine() {
    const canvas = document.getElementById("dustCanvas");
    if (!canvas) {
      return null;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      return null;
    }

    const profile = lowPerformanceMode
      ? {
          targetFrameMs: 34,
          distanceStars: 42,
          metParticles: 24,
          loveStars: 56,
          shakarOrbs: 13,
          hardRain: 48,
          futureMotes: 34
        }
      : {
          targetFrameMs: 16,
          distanceStars: 86,
          metParticles: 42,
          loveStars: 108,
          shakarOrbs: 22,
          hardRain: 88,
          futureMotes: 62
        };

    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastFrameAt = 0;
    let activeMode = "distance";
    let previousMode = "distance";
    let modeChangeAt = performance.now();
    let idleSince = performance.now();
    let intensity = 1;
    let glitchUntil = 0;
    let glitchBandY = 0;
    let nextGlitchAt = performance.now() + randomRange(21000, 30000);

    let distanceStars = [];
    let metParticles = [];
    let loveStars = [];
    let shakarOrbs = [];
    let hardRain = [];
    let futureMotes = [];

    resize();
    window.requestAnimationFrame(animate);
    window.addEventListener("resize", resize, { passive: true });

    return {
      setMode(mode) {
        if (!mode || mode === activeMode) {
          return;
        }
        previousMode = activeMode;
        activeMode = mode;
        modeChangeAt = performance.now();
      },
      signalScroll() {
        idleSince = performance.now();
      }
    };

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, lowPerformanceMode ? 1.25 : 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      distanceStars = Array.from({ length: profile.distanceStars }, buildDistanceStar);
      metParticles = Array.from({ length: profile.metParticles }, buildMetParticle);
      loveStars = Array.from({ length: profile.loveStars }, buildLoveStar);
      shakarOrbs = Array.from({ length: profile.shakarOrbs }, buildShakarOrb);
      hardRain = Array.from({ length: profile.hardRain }, buildRainDrop);
      futureMotes = Array.from({ length: profile.futureMotes }, buildFutureMote);
    }

    function animate(timestamp) {
      if (document.hidden) {
        window.requestAnimationFrame(animate);
        return;
      }
      if (timestamp - lastFrameAt < profile.targetFrameMs) {
        window.requestAnimationFrame(animate);
        return;
      }

      const deltaMs = Math.min(50, Math.max(1, timestamp - lastFrameAt || 16));
      lastFrameAt = timestamp;

      const idleMs = timestamp - idleSince;
      const targetIntensity = idleMs > 1300 ? 0.35 : 1;
      intensity = lerp(intensity, targetIntensity, idleMs > 1300 ? 0.025 : 0.12);
      if (idleMs > 1300) {
        body.classList.add("scroll-idle");
      } else {
        body.classList.remove("scroll-idle");
      }

      context.clearRect(0, 0, width, height);

      const blendProgress = Math.min(1, (timestamp - modeChangeAt) / (lowPerformanceMode ? 900 : 1400));
      const motionScale = prefersReducedMotion ? 0.04 : 0.22 + 0.78 * intensity;
      const glowScale = 0.4 + 0.6 * intensity;
      const modeElapsed = timestamp - modeChangeAt;

      if (blendProgress < 1) {
        drawMode(previousMode, 1 - blendProgress, deltaMs, timestamp, motionScale, glowScale, modeElapsed);
      }
      drawMode(activeMode, blendProgress, deltaMs, timestamp, motionScale, glowScale, modeElapsed);

      window.requestAnimationFrame(animate);
    }

    function drawMode(mode, alpha, deltaMs, timestamp, motionScale, glowScale, modeElapsed) {
      if (alpha <= 0) {
        return;
      }

      switch (mode) {
        case "distance":
          drawDistance(alpha, deltaMs, timestamp, motionScale, glowScale);
          break;
        case "met":
          drawMet(alpha, deltaMs, motionScale, glowScale);
          break;
        case "love":
          drawLove(alpha, timestamp, glowScale);
          break;
        case "shakar":
          drawShakar(alpha, deltaMs, motionScale, glowScale);
          break;
        case "hard":
          drawHard(alpha, deltaMs, timestamp, motionScale, glowScale);
          break;
        case "choice":
          drawChoice(alpha, deltaMs, modeElapsed, motionScale, glowScale);
          break;
        case "future":
          drawFuture(alpha, deltaMs, motionScale, glowScale);
          break;
        case "promise":
          drawPromise(alpha, timestamp, glowScale);
          break;
        default:
          drawDistance(alpha, deltaMs, timestamp, motionScale, glowScale);
          break;
      }
    }

    // Section 1 emotional intent: isolated space with two points still choosing connection.
    function drawDistance(alpha, deltaMs, timestamp, motionScale, glowScale) {
      for (const star of distanceStars) {
        star.x += star.vx * deltaMs * motionScale;
        star.y += star.vy * deltaMs * motionScale;

        if (star.x > width + 4) {
          star.x = -4;
        }
        if (star.y > height + 4) {
          star.y = -4;
        }

        context.beginPath();
        context.fillStyle = `rgba(199, 214, 248, ${alpha * star.alpha * glowScale})`;
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        context.fill();
      }

      const p1x = width * 0.36;
      const p1y = height * 0.36;
      const p2x = width * 0.66;
      const p2y = height * 0.46;
      const heartbeat = 0.5 + 0.5 * Math.sin((timestamp * Math.PI * 2) / 3000);

      context.beginPath();
      context.strokeStyle = `rgba(255, 146, 170, ${alpha * (0.12 + heartbeat * 0.24)})`;
      context.lineWidth = 1.2 + heartbeat * 0.9;
      context.moveTo(p1x, p1y);
      context.lineTo(p2x, p2y);
      context.stroke();

      drawPointGlow(p1x, p1y, 5.6 + heartbeat * 1.8, alpha * 0.95);
      drawPointGlow(p2x, p2y, 5.6 + heartbeat * 1.8, alpha * 0.95);
    }

    // Section 2 emotional intent: random movement that occasionally lines up into fate.
    function drawMet(alpha, deltaMs, motionScale, glowScale) {
      for (const particle of metParticles) {
        particle.x += particle.vx * deltaMs * motionScale;
        particle.y += particle.vy * deltaMs * motionScale;

        if (particle.x < 0 || particle.x > width) {
          particle.vx *= -1;
          particle.x = clamp(particle.x, 0, width);
        }
        if (particle.y < 0 || particle.y > height) {
          particle.vy *= -1;
          particle.y = clamp(particle.y, 0, height);
        }
      }

      for (let i = 0; i < metParticles.length; i += 1) {
        const a = metParticles[i];
        for (let j = i + 1; j < metParticles.length; j += 1) {
          const b = metParticles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          const threshold = lowPerformanceMode ? 1650 : 2150;
          if (distSq > threshold) {
            continue;
          }

          const proximity = 1 - distSq / threshold;
          context.beginPath();
          context.strokeStyle = `rgba(255, 184, 213, ${alpha * proximity * 0.17 * glowScale})`;
          context.lineWidth = 0.65;
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();

          if (proximity > 0.74) {
            drawPointGlow((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 3.3, alpha * proximity * 0.55);
          }
        }
      }

      for (const particle of metParticles) {
        context.beginPath();
        context.fillStyle = `rgba(211, 222, 250, ${alpha * particle.alpha * 0.8})`;
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
    }

    // Section 3 emotional intent: warmth arrives as steady light, not movement.
    function drawLove(alpha, timestamp, glowScale) {
      const bloom = context.createRadialGradient(
        width * 0.5,
        height * 0.42,
        0,
        width * 0.5,
        height * 0.42,
        width * 0.42
      );
      bloom.addColorStop(0, `rgba(185, 154, 255, ${alpha * 0.13 * glowScale})`);
      bloom.addColorStop(0.52, `rgba(94, 124, 220, ${alpha * 0.08 * glowScale})`);
      bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = bloom;
      context.fillRect(0, 0, width, height);

      for (const star of loveStars) {
        const pulse = 0.5 + 0.5 * Math.sin(timestamp * 0.00072 + star.phase);
        const starAlpha = alpha * star.alpha * (0.45 + 0.45 * pulse) * glowScale;
        context.beginPath();
        context.fillStyle = `rgba(208, 223, 255, ${starAlpha})`;
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        context.fill();
      }
    }

    // Section 4 emotional intent: upward drifting warmth, like sweetness rising.
    function drawShakar(alpha, deltaMs, motionScale, glowScale) {
      for (const orb of shakarOrbs) {
        orb.y -= orb.vy * deltaMs * motionScale;
        orb.x += Math.sin((performance.now() + orb.phase) * 0.00045) * 0.02 * deltaMs;

        if (orb.y < -orb.radius * 1.6) {
          orb.y = height + orb.radius * 1.6;
          orb.x = Math.random() * width;
        }

        const gradient = context.createRadialGradient(
          orb.x,
          orb.y,
          orb.radius * 0.2,
          orb.x,
          orb.y,
          orb.radius
        );
        gradient.addColorStop(0, `rgba(255, 218, 160, ${alpha * orb.alpha * 0.42 * glowScale})`);
        gradient.addColorStop(0.7, `rgba(255, 157, 137, ${alpha * orb.alpha * 0.22 * glowScale})`);
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
        context.fill();
      }
    }

    // Section 5 emotional intent: quiet ache through faint rain and rare static distortion.
    function drawHard(alpha, deltaMs, timestamp, motionScale, glowScale) {
      for (const drop of hardRain) {
        drop.y += drop.vy * deltaMs * motionScale;
        if (drop.y - drop.length > height) {
          drop.y = -drop.length;
          drop.x = Math.random() * width;
        }

        context.beginPath();
        context.strokeStyle = `rgba(178, 198, 225, ${alpha * drop.alpha * 0.085 * glowScale})`;
        context.lineWidth = 0.85;
        context.moveTo(drop.x, drop.y);
        context.lineTo(drop.x, drop.y - drop.length);
        context.stroke();
      }

      if (!prefersReducedMotion && timestamp >= nextGlitchAt) {
        glitchBandY = height * randomRange(0.18, 0.82);
        glitchUntil = timestamp + randomRange(110, 190);
        nextGlitchAt = timestamp + randomRange(20000, 30000);
      }

      if (timestamp < glitchUntil) {
        context.fillStyle = `rgba(188, 214, 255, ${alpha * 0.045 * glowScale})`;
        context.fillRect(0, glitchBandY, width, height * 0.055);
        context.fillStyle = `rgba(100, 133, 179, ${alpha * 0.035 * glowScale})`;
        context.fillRect(0, glitchBandY + height * 0.018, width, 1.6);
      }
    }

    // Section 6 emotional intent: pain fades and central light returns by choice.
    function drawChoice(alpha, deltaMs, modeElapsed, motionScale, glowScale) {
      const settle = clamp(modeElapsed / 12000, 0, 1);

      for (const drop of hardRain) {
        drop.y += drop.vy * deltaMs * motionScale;
        if (drop.y - drop.length > height) {
          drop.y = -drop.length;
          drop.x = Math.random() * width;
        }

        context.beginPath();
        context.strokeStyle = `rgba(184, 201, 228, ${alpha * drop.alpha * 0.06 * (1 - settle)})`;
        context.lineWidth = 0.7;
        context.moveTo(drop.x, drop.y);
        context.lineTo(drop.x, drop.y - drop.length);
        context.stroke();
      }

      const bloom = context.createRadialGradient(
        width * 0.5,
        height * 0.52,
        0,
        width * 0.5,
        height * 0.52,
        width * 0.46
      );
      bloom.addColorStop(0, `rgba(255, 203, 176, ${alpha * (0.09 + settle * 0.18) * glowScale})`);
      bloom.addColorStop(0.62, `rgba(127, 154, 214, ${alpha * (0.05 + settle * 0.1) * glowScale})`);
      bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = bloom;
      context.fillRect(0, 0, width, height);
    }

    // Section 7 emotional intent: everything gently converges toward a shared center.
    function drawFuture(alpha, deltaMs, motionScale, glowScale) {
      const centerX = width * 0.5;
      const centerY = height * 0.56;

      for (const mote of futureMotes) {
        const dx = centerX - mote.x;
        const dy = centerY - mote.y;
        const distance = Math.hypot(dx, dy) || 1;
        mote.x += (dx / distance) * mote.speed * deltaMs * motionScale;
        mote.y += (dy / distance) * mote.speed * deltaMs * motionScale;

        if (distance < 10) {
          resetFutureMote(mote);
        }

        context.beginPath();
        context.fillStyle = `rgba(255, 219, 170, ${alpha * mote.alpha * 0.6 * glowScale})`;
        context.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2);
        context.fill();
      }

      const horizon = context.createRadialGradient(
        centerX,
        height * 0.88,
        0,
        centerX,
        height * 0.88,
        width * 0.62
      );
      horizon.addColorStop(0, `rgba(255, 199, 118, ${alpha * 0.24 * glowScale})`);
      horizon.addColorStop(0.5, `rgba(255, 156, 120, ${alpha * 0.14 * glowScale})`);
      horizon.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = horizon;
      context.fillRect(0, 0, width, height);
    }

    // Section 8 emotional intent: a single breathing light and unwavering stillness.
    function drawPromise(alpha, timestamp, glowScale) {
      const centerX = width * 0.5;
      const centerY = height * 0.52;
      const breath = 0.5 + 0.5 * Math.sin((timestamp * Math.PI * 2) / 4000);

      const halo = context.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        width * 0.33
      );
      halo.addColorStop(0, `rgba(255, 179, 196, ${alpha * (0.08 + breath * 0.14) * glowScale})`);
      halo.addColorStop(0.45, `rgba(255, 123, 142, ${alpha * (0.06 + breath * 0.09) * glowScale})`);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = halo;
      context.fillRect(0, 0, width, height);

      const heartSize = (lowPerformanceMode ? 52 : 66) * (0.94 + breath * 0.1);
      context.save();
      context.translate(centerX, centerY);
      context.scale(heartSize, heartSize);
      context.beginPath();
      context.moveTo(0, 0.36);
      context.bezierCurveTo(0.62, -0.08, 0.54, -0.62, 0, -0.32);
      context.bezierCurveTo(-0.54, -0.62, -0.62, -0.08, 0, 0.36);
      context.closePath();
      context.fillStyle = `rgba(255, 173, 191, ${alpha * (0.2 + breath * 0.25)})`;
      context.fill();
      context.restore();
    }

    function drawPointGlow(x, y, radius, alpha) {
      const glow = context.createRadialGradient(x, y, 0, x, y, radius * 3.1);
      glow.addColorStop(0, `rgba(255, 230, 240, ${alpha})`);
      glow.addColorStop(0.45, `rgba(255, 150, 178, ${alpha * 0.55})`);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, radius * 3.1, 0, Math.PI * 2);
      context.fill();
    }

    function buildDistanceStar() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: randomRange(0.4, 1.8),
        vx: randomRange(0.003, 0.011),
        vy: randomRange(0.002, 0.009),
        alpha: randomRange(0.12, 0.48)
      };
    }

    function buildMetParticle() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: randomRange(0.8, 2.2),
        vx: randomRange(-0.016, 0.016),
        vy: randomRange(-0.016, 0.016),
        alpha: randomRange(0.22, 0.56)
      };
    }

    function buildLoveStar() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: randomRange(0.45, 1.8),
        alpha: randomRange(0.12, 0.52),
        phase: Math.random() * Math.PI * 2
      };
    }

    function buildShakarOrb() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: randomRange(22, 56),
        vy: randomRange(0.02, 0.06),
        alpha: randomRange(0.3, 0.65),
        phase: Math.random() * 6000
      };
    }

    function buildRainDrop() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        length: randomRange(16, 44),
        vy: randomRange(0.065, 0.145),
        alpha: randomRange(0.35, 0.9)
      };
    }

    function buildFutureMote() {
      const mote = {
        x: 0,
        y: 0,
        radius: randomRange(0.8, 2.2),
        speed: randomRange(0.02, 0.07),
        alpha: randomRange(0.22, 0.55)
      };
      resetFutureMote(mote);
      return mote;
    }

    function resetFutureMote(mote) {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) {
        mote.x = Math.random() * width;
        mote.y = -6;
      } else if (side === 1) {
        mote.x = width + 6;
        mote.y = Math.random() * height;
      } else if (side === 2) {
        mote.x = Math.random() * width;
        mote.y = height + 6;
      } else {
        mote.x = -6;
        mote.y = Math.random() * height;
      }
    }

    function randomRange(min, max) {
      return min + Math.random() * (max - min);
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function lerp(start, end, amount) {
      return start + (end - start) * amount;
    }
  }

  async function enableBackgroundAudio() {
    if (!bgAudio) {
      return;
    }

    bgAudio.loop = true;
    bgAudio.preload = "auto";
    bgAudio.volume = 0.32;

    try {
      await bgAudio.play();
      backgroundAudioReady = true;
    } catch {
      attachUnlockHandlers();
    }

    if (!audioLifecycleBound) {
      audioLifecycleBound = true;
      bgAudio.addEventListener("ended", () => {
        if (bgAudio.paused) {
          bgAudio.play().catch(() => {});
        }
      });

      document.addEventListener("visibilitychange", () => {
        if (document.hidden || !bgAudio.paused) {
          return;
        }
        bgAudio.play().catch(() => {});
      });
    }
  }

  function attachUnlockHandlers() {
    if (unlockHandlersAttached) {
      return;
    }
    unlockHandlersAttached = true;

    unlockResumeHandler = () => {
      if (!bgAudio || !bgAudio.paused) {
        return;
      }
      bgAudio.play().then(() => {
        backgroundAudioReady = true;
        removeUnlockHandlers();
      }).catch(() => {});
    };

    window.addEventListener("pointerdown", unlockResumeHandler, { passive: true });
    window.addEventListener("touchstart", unlockResumeHandler, { passive: true });
    window.addEventListener("keydown", unlockResumeHandler);
  }

  function removeUnlockHandlers() {
    if (!unlockResumeHandler) {
      unlockHandlersAttached = false;
      return;
    }
    unlockHandlersAttached = false;
    window.removeEventListener("pointerdown", unlockResumeHandler);
    window.removeEventListener("touchstart", unlockResumeHandler);
    window.removeEventListener("keydown", unlockResumeHandler);
    unlockResumeHandler = null;
  }

  function updateAudioMood(progress) {
    if (!backgroundAudioReady || !bgAudio) {
      return;
    }

    if (lowPerformanceMode) {
      const now = performance.now();
      if (now - lastAudioMoodUpdateAt < 120) {
        return;
      }
      lastAudioMoodUpdateAt = now;
    }

    // Keep volume gentle while adding slight emotional rise through the story.
    const minVolume = 0.2;
    const maxVolume = 0.35;
    const targetVolume = minVolume + (maxVolume - minVolume) * progress;
    bgAudio.volume = Math.min(maxVolume, Math.max(minVolume, targetVolume));
  }

  function getAtmosphereModeFromScene(scene) {
    const chapter = Number(scene.dataset.scene || 1);
    return chapterAtmosphereModes.get(chapter) || scene.id || "distance";
  }
})();
