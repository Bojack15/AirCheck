/* -------------------------------------------------------------
   AirMinute — Interactive Scrubber, Web Audio Synthesizer & Smooth Scroll
   Micro-interactions, spotlight card hovers, and 60fps transitions
-------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', () => {
  initWaveformVisualizer();
  initInteractiveScrubberWithAudio();
  initScrollHeader();
  initSmoothAnchorScroll();
  initContactFormSubmission();
  initCardSpotlightHover();
  initScrollRevealObserver();
  initInteractiveLedgerRows();
});

/* -------------------------------------------------------------
   1. Audio Synthesizer (Web Audio API)
-------------------------------------------------------------- */
let audioCtx = null;
let oscNode = null;
let gainNode = null;
let soundEnabled = true;

function initAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
      oscNode = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();

      oscNode.type = 'sine';
      oscNode.frequency.setValueAtTime(440, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);

      oscNode.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscNode.start();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playSegmentTone(frequency, volume = 0.08) {
  if (!soundEnabled || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    oscNode.frequency.cancelScheduledValues(now);
    oscNode.frequency.setTargetAtTime(frequency || 440, now, 0.04);
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setTargetAtTime(volume, now, 0.04);
  } catch (err) { }
}

function stopSegmentTone() {
  if (!audioCtx || !gainNode) return;
  try {
    const now = audioCtx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setTargetAtTime(0, now, 0.05);
  } catch (err) { }
}

/* -------------------------------------------------------------
   2. Waveform Background Visualizer (Simulated Audio Signal)
   Smooth 30fps animation for minimal GPU load
-------------------------------------------------------------- */
function initWaveformVisualizer() {
  const canvas = document.getElementById('wave-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  function resizeWave() {
    canvas.width = canvas.parentElement.offsetWidth;
    canvas.height = canvas.parentElement.offsetHeight;
  }
  resizeWave();
  window.addEventListener('resize', resizeWave);

  const barCount = 140;
  const bars = [];
  for (let i = 0; i < barCount; i++) {
    bars.push({
      height: 12 + Math.random() * 50,
      targetHeight: 12 + Math.random() * 50,
      speed: 0.04 + Math.random() * 0.04
    });
  }

  let lastFrameTime = 0;
  function renderWave(timestamp) {
    if (timestamp - lastFrameTime > 32) {
      lastFrameTime = timestamp;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const barWidth = canvas.width / barCount;
      const centerY = canvas.height / 2;

      for (let i = 0; i < barCount; i++) {
        const b = bars[i];
        b.height += (b.targetHeight - b.height) * b.speed;
        if (Math.abs(b.targetHeight - b.height) < 1) {
          b.targetHeight = 10 + Math.random() * 50;
        }

        const x = i * barWidth;
        const h = b.height;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(x + 1, centerY - h / 2, barWidth - 2, h);
      }
    }
    requestAnimationFrame(renderWave);
  }

  requestAnimationFrame(renderWave);
}

/* -------------------------------------------------------------
   3. Interactive Scrubber Logic with Web Audio Synchronization
-------------------------------------------------------------- */
let globalUpdateScrubber = null;

function initInteractiveScrubberWithAudio() {
  const track = document.getElementById('waveform-track');
  const playhead = document.getElementById('playhead');
  const playBtn = document.getElementById('btn-play-pause');
  const playText = document.getElementById('play-text');
  const playIcon = document.getElementById('play-icon');

  const soundBtn = document.getElementById('btn-audio-toggle');
  const soundText = document.getElementById('sound-text');
  const soundIcon = document.getElementById('sound-icon');

  const playheadTime = document.getElementById('playhead-time');
  const readoutType = document.getElementById('readout-type');
  const readoutTitle = document.getElementById('readout-title');
  const readoutArtist = document.getElementById('readout-artist');
  const readoutDur = document.getElementById('readout-dur');
  const readoutWindow = document.getElementById('readout-window');
  const readoutStatus = document.getElementById('readout-status');

  const segments = Array.from(document.querySelectorAll('.segment-block'));

  let isPlaying = false;
  let progress = 0.1;
  let animationFrameId = null;

  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      initAudioContext();
      soundEnabled = !soundEnabled;
      if (soundEnabled) {
        soundText.textContent = 'Sound: ON';
        soundIcon.textContent = '🔊';
      } else {
        soundText.textContent = 'Sound: OFF';
        soundIcon.textContent = '🔇';
        stopSegmentTone();
      }
    });
  }

  function updateScrubber(percentage, triggerSound = true) {
    percentage = Math.max(0, Math.min(1, percentage));
    progress = percentage;
    playhead.style.left = `${percentage * 100}%`;

    const totalSeconds = Math.floor(percentage * 3600);
    const mm = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const ss = String(totalSeconds % 60).padStart(2, '0');
    playheadTime.textContent = `14:${mm}:${ss}`;

    let activeSeg = null;
    segments.forEach((seg) => {
      const left = parseFloat(seg.style.left) / 100;
      const width = parseFloat(seg.style.width) / 100;
      if (percentage >= left && percentage <= left + width) {
        activeSeg = seg;
        seg.style.opacity = '1';
        seg.style.filter = 'brightness(1.5)';
      } else {
        seg.style.opacity = '0.7';
        seg.style.filter = 'brightness(1)';
      }
    });

    if (activeSeg) {
      const type = activeSeg.dataset.type;
      readoutType.textContent = type === 'Music' ? 'Verified Music' : type;
      readoutTitle.textContent = activeSeg.dataset.title;
      readoutArtist.textContent = activeSeg.dataset.artist;
      readoutDur.textContent = activeSeg.dataset.dur;
      readoutWindow.textContent = `${activeSeg.dataset.start} – ${activeSeg.dataset.end}`;

      const freq = parseFloat(activeSeg.dataset.freq) || 440;
      if (triggerSound) {
        playSegmentTone(freq);
      }

      if (type === 'Music') {
        readoutType.style.color = 'var(--accent-cyan)';
        readoutStatus.textContent = 'Audited';
        readoutStatus.className = 'compliance-pill verified';
        readoutStatus.style.background = 'rgba(16, 185, 129, 0.15)';
        readoutStatus.style.color = 'var(--accent-green)';
        readoutStatus.style.border = '1px solid rgba(16, 185, 129, 0.3)';
      } else if (type === 'Speech') {
        readoutType.style.color = 'var(--accent-gold)';
        readoutStatus.textContent = 'Ignored (Talk)';
        readoutStatus.className = 'compliance-pill';
        readoutStatus.style.background = 'rgba(229, 169, 60, 0.15)';
        readoutStatus.style.color = 'var(--accent-gold)';
        readoutStatus.style.border = '1px solid rgba(229, 169, 60, 0.3)';
      } else {
        readoutType.style.color = 'var(--accent-purple)';
        readoutStatus.textContent = 'Commercial';
        readoutStatus.className = 'compliance-pill';
        readoutStatus.style.background = 'rgba(192, 132, 252, 0.15)';
        readoutStatus.style.color = 'var(--accent-purple)';
        readoutStatus.style.border = '1px solid rgba(192, 132, 252, 0.3)';
      }
    }
  }

  globalUpdateScrubber = updateScrubber;

  let isDragging = false;
  function handlePointerScrub(e) {
    initAudioContext();
    const rect = track.getBoundingClientRect();
    const x = e.clientX - rect.left;
    updateScrubber(x / rect.width, true);
  }

  track.addEventListener('mousedown', (e) => {
    isDragging = true;
    handlePointerScrub(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (isDragging) {
      handlePointerScrub(e);
    }
  });

  window.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      if (!isPlaying) {
        stopSegmentTone();
      }
    }
  });

  playBtn.addEventListener('click', () => {
    initAudioContext();
    isPlaying = !isPlaying;
    if (isPlaying) {
      playText.textContent = 'Pause Scrub';
      playIcon.textContent = '⏸';
      runPlayLoop();
    } else {
      playText.textContent = 'Auto-Scrub Stream';
      playIcon.textContent = '▶';
      cancelAnimationFrame(animationFrameId);
      stopSegmentTone();
    }
  });

  function runPlayLoop() {
    progress += 0.0008;
    if (progress > 1) progress = 0;
    updateScrubber(progress, true);
    if (isPlaying) {
      animationFrameId = requestAnimationFrame(runPlayLoop);
    }
  }

  updateScrubber(0.06, false);
}

/* -------------------------------------------------------------
   4. Interactive Ledger Rows: Click Row to Jump Scrubber
-------------------------------------------------------------- */
function initInteractiveLedgerRows() {
  const table = document.getElementById('interactive-ledger-table');
  if (!table) return;

  const rows = table.querySelectorAll('tbody tr');
  rows.forEach((row) => {
    row.addEventListener('click', () => {
      const progress = parseFloat(row.dataset.progress);
      if (!isNaN(progress) && globalUpdateScrubber) {
        initAudioContext();
        globalUpdateScrubber(progress, true);

        // Visual pulse feedback on clicked row
        rows.forEach((r) => (r.style.backgroundColor = 'transparent'));
        row.style.backgroundColor = 'rgba(56, 189, 248, 0.12)';
        setTimeout(() => {
          row.style.backgroundColor = '';
        }, 800);

        // Smoothly roll up to scrubber
        const scrubberSection = document.getElementById('interactive-scrubber');
        if (scrubberSection) {
          const navHeight = 85;
          const targetPos = scrubberSection.getBoundingClientRect().top + window.pageYOffset - navHeight;
          window.scrollTo({ top: targetPos, behavior: 'smooth' });
        }
      }
    });
  });
}

/* -------------------------------------------------------------
   5. Card Spotlight Glow on Mouse Movement (Studio Feel)
-------------------------------------------------------------- */
function initCardSpotlightHover() {
  const cards = document.querySelectorAll('.glass-panel');
  cards.forEach((card) => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--mouse-x', `${x}px`);
      card.style.setProperty('--mouse-y', `${y}px`);
    });
  });
}

/* -------------------------------------------------------------
   6. High-Performance Intersection Observer for Scroll Reveals
-------------------------------------------------------------- */
function initScrollRevealObserver() {
  const items = document.querySelectorAll('.reveal-item');
  if (!('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('revealed'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
  );

  items.forEach((item) => observer.observe(item));
}

/* -------------------------------------------------------------
   7. Navbar Scroll State & Section Offsets
-------------------------------------------------------------- */
function initScrollHeader() {
  const header = document.getElementById('header');
  window.addEventListener('scroll', () => {
    if (window.scrollY > 30) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  }, { passive: true });
}

/* -------------------------------------------------------------
   8. Smooth Anchor Scrolling with Exact Top Offset
-------------------------------------------------------------- */
function initSmoothAnchorScroll() {
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', function (e) {
      const targetId = this.getAttribute('href');
      if (targetId === '#') return;

      const targetEl = document.querySelector(targetId);
      if (targetEl) {
        e.preventDefault();
        const navHeight = 85;
        const targetPosition = targetEl.getBoundingClientRect().top + window.pageYOffset - navHeight;

        window.scrollTo({
          top: targetPosition,
          behavior: 'smooth'
        });
      }
    });
  });
}

/* -------------------------------------------------------------
   9. Direct Email Submission via Formspree API
-------------------------------------------------------------- */
function initContactFormSubmission() {
  const form = document.getElementById('contact-form');
  const feedback = document.getElementById('form-feedback');
  const submitBtn = document.getElementById('btn-submit-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submitBtn.disabled = true;
    submitBtn.textContent = 'Transmitting...';
    feedback.className = 'form-feedback';
    feedback.style.display = 'none';

    const formData = new FormData(form);

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        body: formData,
        headers: {
          'Accept': 'application/json'
        }
      });

      if (response.ok) {
        feedback.textContent = 'Inquiry sent successfully! We will respond shortly.';
        feedback.className = 'form-feedback success';
        form.reset();
      } else {
        feedback.textContent = 'There was an issue sending your message. Please try again shortly.';
        feedback.className = 'form-feedback error';
      }
    } catch (err) {
      feedback.textContent = 'Network error. Please check your connection and try again.';
      feedback.className = 'form-feedback error';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Request Consultation & Demo';
    }
  });
}

