(() => {
  const loveVideo = document.getElementById("loveVideo");
  const heartGallery = document.getElementById("heartGallery");
  const foreverMessage = document.getElementById("foreverMessage");
  const unmuteHint = document.getElementById("unmuteHint");

  const lowPerformanceMode = window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const photoFiles = [
    "WhatsApp Image 2026-02-13 at 9.43.20 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.20 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.20 PM (2).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.21 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.21 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.22 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.22 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.23 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.23 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.24 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.24 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.24 PM (2).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.25 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.25 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.26 PM.jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.26 PM (1).jpeg",
    "WhatsApp Image 2026-02-13 at 9.43.27 PM.jpeg"
  ];

  const baseDelayMs = prefersReducedMotion ? 0 : (lowPerformanceMode ? 140 : 210);
  const stepDelayMs = prefersReducedMotion ? 0 : (lowPerformanceMode ? 110 : 170);
  const photoRevealMs = prefersReducedMotion ? 0 : 1300;
  const heartFormedAtMs = baseDelayMs + Math.max(0, photoFiles.length - 1) * stepDelayMs + photoRevealMs;
  const messageDelayAfterHeartMs = prefersReducedMotion ? 80 : 420;

  let messageVisible = false;
  let soundUnlockHandler = null;
  let videoEnded = false;

  buildHeartGallery();
  scheduleMessageThenVideo();

  function buildHeartGallery() {
    if (!heartGallery) {
      return;
    }

    const slots = buildScreenSpreadSlots(photoFiles.length);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < photoFiles.length; i += 1) {
      const file = photoFiles[i];
      const slot = slots[i];
      const rotation = (Math.random() - 0.5) * (lowPerformanceMode ? 13 : 18);
      const scale = lowPerformanceMode ? 0.95 + Math.random() * 0.08 : 0.9 + Math.random() * 0.14;

      const figure = document.createElement("figure");
      figure.className = "nostalgia-photo";
      figure.style.setProperty("--px", `${slot.px.toFixed(2)}`);
      figure.style.setProperty("--py", `${slot.py.toFixed(2)}`);
      figure.style.setProperty("--rot", `${rotation.toFixed(2)}deg`);
      figure.style.setProperty("--photo-scale", `${scale.toFixed(3)}`);
      figure.style.setProperty("--delay", `${baseDelayMs + i * stepDelayMs}ms`);
      figure.style.zIndex = `${20 + Math.round(slot.py * 0.08)}`;

      const image = document.createElement("img");
      image.src = encodeURI(`photos/${file}`);
      image.alt = `Memory ${String(i + 1).padStart(2, "0")}`;
      image.loading = "lazy";
      image.decoding = "async";

      const caption = document.createElement("figcaption");
      caption.textContent = `memory ${String(i + 1).padStart(2, "0")}`;

      figure.appendChild(image);
      figure.appendChild(caption);
      fragment.appendChild(figure);
    }

    heartGallery.appendChild(fragment);
  }

  function buildScreenSpreadSlots(count) {
    const cols = lowPerformanceMode ? 5 : 7;
    const rows = lowPerformanceMode ? 8 : 9;
    const jitter = lowPerformanceMode ? 2.2 : 2.8;
    const candidates = [];

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const basePx = ((col + 0.5) / cols) * 100;
        const basePy = ((row + 0.5) / rows) * 100;
        const px = clamp(basePx + (Math.random() - 0.5) * jitter, 6, 94);
        const py = clamp(basePy + (Math.random() - 0.5) * jitter, 7, 93);
        const nx = (px - 50) / 50;
        const ny = (py - 50) / 50;

        // Keep a heart-shaped empty space in the center.
        if (isInsideHeartHole(nx, ny)) {
          continue;
        }
        candidates.push({ px, py });
      }
    }

    while (candidates.length < count) {
      const px = clamp(Math.random() * 100, 6, 94);
      const py = clamp(Math.random() * 100, 7, 93);
      const nx = (px - 50) / 50;
      const ny = (py - 50) / 50;
      if (!isInsideHeartHole(nx, ny)) {
        candidates.push({ px, py });
      }
    }

    return pickMostSpread(candidates, count);
  }

  function isInsideHeartHole(nx, ny) {
    const x = nx * 1.2;
    const y = -(ny + 0.04) * 1.34;
    const expression = Math.pow(x * x + y * y - 1, 3) - x * x * Math.pow(y, 3);
    return expression <= -0.03;
  }

  function pickMostSpread(candidates, count) {
    const pool = [...candidates];
    const selected = [];

    while (selected.length < count && pool.length > 0) {
      let bestIndex = 0;
      let bestScore = -Infinity;

      for (let i = 0; i < pool.length; i += 1) {
        const candidate = pool[i];
        const nx = (candidate.px - 50) / 50;
        const ny = (candidate.py - 50) / 50;
        const edgeBias = Math.abs(nx) + Math.abs(ny);
        let minDistSq = 10;

        for (const placed of selected) {
          const dx = (candidate.px - placed.px) / 100;
          const dy = (candidate.py - placed.py) / 100;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDistSq) {
            minDistSq = distSq;
          }
        }

        const score = minDistSq * 4.4 + edgeBias * 0.45 + Math.random() * 0.02;
        if (score > bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }

      selected.push(pool.splice(bestIndex, 1)[0]);
    }

    return selected;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function scheduleMessageThenVideo() {
    const revealAt = heartFormedAtMs + messageDelayAfterHeartMs;
    window.setTimeout(() => {
      revealForeverMessage();
      window.setTimeout(() => {
        startVideoOnce();
      }, prefersReducedMotion ? 60 : 260);
    }, revealAt);
  }

  async function startVideoOnce() {
    if (!loveVideo) {
      return;
    }

    loveVideo.preload = "auto";
    loveVideo.playsInline = true;
    loveVideo.loop = false;
    loveVideo.currentTime = 0;
    loveVideo.volume = lowPerformanceMode ? 0.68 : 0.82;
    videoEnded = false;

    loveVideo.addEventListener("play", () => {
      document.body.classList.add("video-active");
    }, { once: true });

    loveVideo.addEventListener("ended", () => {
      videoEnded = true;
      document.body.classList.add("video-ended");
    }, { once: true });

    const unmutedStarted = await tryPlay(false);
    if (!unmutedStarted) {
      const mutedStarted = await tryPlay(true);
      showUnmuteHint(mutedStarted ? "Tap to turn on sound" : "Tap to play with sound");
    }

    document.addEventListener("visibilitychange", () => {
      if (videoEnded || document.hidden || !loveVideo.paused) {
        return;
      }
      loveVideo.play().catch(() => {});
    });
  }

  async function tryPlay(muted) {
    if (!loveVideo) {
      return false;
    }

    loveVideo.muted = muted;
    try {
      await loveVideo.play();
      return true;
    } catch {
      return false;
    }
  }

  function revealForeverMessage() {
    if (messageVisible || !foreverMessage) {
      return;
    }

    messageVisible = true;
    foreverMessage.classList.add("is-visible");
    document.body.classList.add("forever-visible");
  }

  function showUnmuteHint(message) {
    if (!unmuteHint || !loveVideo) {
      return;
    }

    unmuteHint.hidden = false;
    if (message) {
      unmuteHint.textContent = message;
    }
    if (soundUnlockHandler) {
      return;
    }

    soundUnlockHandler = async () => {
      if (videoEnded) {
        videoEnded = false;
        loveVideo.currentTime = 0;
        document.body.classList.remove("video-ended");
      }
      loveVideo.muted = false;
      loveVideo.defaultMuted = false;
      loveVideo.volume = 1;
      try {
        if (loveVideo.paused) {
          await loveVideo.play();
        } else {
          await loveVideo.play();
        }

        if (!loveVideo.muted && !loveVideo.paused) {
          unmuteHint.hidden = true;
          removeSoundUnlockHandlers();
        }
      } catch {
        // Keep hint visible until browser allows media with sound.
      }
    };

    unmuteHint.addEventListener("click", soundUnlockHandler);
    unmuteHint.addEventListener("touchstart", soundUnlockHandler, { passive: true });
    unmuteHint.addEventListener("keydown", soundUnlockHandler);
  }

  function removeSoundUnlockHandlers() {
    if (!soundUnlockHandler || !unmuteHint) {
      return;
    }

    unmuteHint.removeEventListener("click", soundUnlockHandler);
    unmuteHint.removeEventListener("touchstart", soundUnlockHandler);
    unmuteHint.removeEventListener("keydown", soundUnlockHandler);
    soundUnlockHandler = null;
  }
})();
