const $ = s => document.querySelector(s);
const guest = new URLSearchParams(location.search).get('to');
if (guest) $('#guestName').textContent = decodeURIComponent(guest.replace(/\+/g,' '));

const cover = $('#cover');
const main = $('#invitation');
const music = $('#bgMusic');
const soundBtn = $('#soundBtn');

function setSoundButton(playing) {
  soundBtn.textContent = playing ? '♫' : '♪';
  soundBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  soundBtn.classList.toggle('playing', playing);
}

async function playMusic() {
  try {
    await music.play();
    setSoundButton(true);
  } catch (err) {
    setSoundButton(false);
  }
}

$('#openInvitation').addEventListener('click', () => {
  cover.classList.add('opened');
  main.classList.remove('locked');
  playMusic();
  setTimeout(() => window.scrollTo({top:0,behavior:'smooth'}), 100);
});

const io = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) e.target.classList.add('visible');
}), {threshold:.14});
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

const target = new Date('2026-12-28T10:00:00+07:00').getTime();
function tick(){
  const d = Math.max(0,target-Date.now());
  const vals = {
    days: Math.floor(d/86400000),
    hours: Math.floor(d%86400000/3600000),
    minutes: Math.floor(d%3600000/60000),
    seconds: Math.floor(d%60000/1000)
  };
  for(const [k,v] of Object.entries(vals)) $('#'+k).textContent=String(v).padStart(2,'0');
}
tick(); setInterval(tick,1000);

const guestbookKey = 'yogiDeaGuestbookV1';

// Supabase configuration.
// Never put a Supabase Secret Key in this public browser file.
const SUPABASE_URL = 'https://ysqvgcghpumcwxgjkuaq.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wPPFSc58cFqi_V7_baz1Tw_ESzI3Q8y'; 
const SUPABASE_TABLE = 'wishes';

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json',
    ...extra
  };
}

function loadLocalGuestbook() {
  try {
    return JSON.parse(localStorage.getItem(guestbookKey) || '[]');
  } catch (err) {
    return [];
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, ch => ({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    "'":'&#39;',
    '"':'&quot;'
  }[ch]));
}

function sentenceCase(value) {
  const text = String(value ?? '').trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function titleCaseName(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getInitials(value) {
  const name = String(value ?? '')
    .trim()
    .replace(/\s+/g, '');

  return (name.slice(0, 2) || 'GU').toUpperCase();
}

function formatAttendance(attendance, persons) {
  const status = sentenceCase(attendance || 'Not specified');
  const count = String(persons ?? '').trim();
  return count && count !== '0' ? `${status} (${count})` : status;
}

function getAttendanceClass(attendance) {
  const status = String(attendance ?? '').trim().toLowerCase();
  if (status.includes('unable') || status.includes('not attending') || status.includes('decline')) return 'is-unable';
  if (status.includes('attending')) return 'is-attending';
  return 'is-neutral';
}

function drawGuestbook(items) {
  const list = $('#guestbookList');
  const empty = $('#guestbookEmpty');
  if (!list || !empty) return;

  list.innerHTML = items.map(item => {
    const guestName = titleCaseName(item.name) || 'Guest';
    const guestMessage = String(item.message ?? '').trim() || 'With love and best wishes.';
    const attendanceLabel = formatAttendance(item.attendance, item.persons);
    const attendanceClass = getAttendanceClass(item.attendance);

    return `
      <article class="guest-message">
        <div class="guest-message-top">
          <div class="guest-avatar">${escapeHtml(getInitials(guestName))}</div>
          <div class="guest-message-body">
            <div class="guest-message-header">
              <strong class="guest-message-name">${escapeHtml(guestName)}</strong>
              <span class="guest-message-status ${attendanceClass}">${escapeHtml(attendanceLabel)}</span>
            </div>
            <div class="guest-message-quote">${escapeHtml(guestMessage)}</div>
          </div>
        </div>
      </article>
    `;
  }).join('');

  empty.hidden = items.length > 0;
  requestAnimationFrame(updateGuestbookScrollButtons);
}
async function loadGuestbookOnline() {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}?select=id,name,attendance,persons,message,created_at&order=created_at.desc`,
    { headers: supabaseHeaders() }
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase read failed (${response.status}): ${detail}`);
  }

  return response.json();
}

async function saveGuestbookOnline(item) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}`,
    {
      method: 'POST',
      headers: supabaseHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify(item)
    }
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase insert failed (${response.status}): ${detail}`);
  }

  return response.json();
}

async function renderGuestbook() {
  const empty = $('#guestbookEmpty');

  try {
    if (empty) {
      empty.hidden = false;
      empty.textContent = 'Loading wishes...';
    }

    const items = await loadGuestbookOnline();
    drawGuestbook(items);

    if (empty && !items.length) {
      empty.textContent = 'No wishes yet. Be the first to leave a message.';
    }
  } catch (err) {
    console.error(err);

    const localItems = loadLocalGuestbook();
    drawGuestbook(localItems);

    if (empty && !localItems.length) {
      empty.hidden = false;
      empty.textContent = 'Wishes could not be loaded. Please try again later.';
    }
  }
}

async function migrateOldLocalGuestbook() {
  const migrationKey = `${guestbookKey}MigratedToSupabaseV1`;
  if (localStorage.getItem(migrationKey) === '1') return;

  const oldItems = loadLocalGuestbook();
  if (!oldItems.length) {
    localStorage.setItem(migrationKey, '1');
    return;
  }

  try {
    for (const item of oldItems) {
      await saveGuestbookOnline({
        name: item.name || 'Guest',
        attendance: item.attendance || 'Not specified',
        persons: item.persons || '',
        message: item.message || 'With love and best wishes.'
      });
    }

    localStorage.setItem(migrationKey, '1');
    await renderGuestbook();
  } catch (err) {
    console.error('Could not migrate old local wishes:', err);
  }
}

const rsvpForm = $('#rsvpForm');
const liveWishCard = $('#liveWishCard');
const liveWishAvatar = $('#liveWishAvatar');
const liveWishName = $('#liveWishName');
const liveWishAttendance = $('#liveWishAttendance');
const liveWishMessage = $('#liveWishMessage');

if (rsvpForm) {
  const syncLivePreview = () => {
    const name = rsvpForm.elements.name?.value.trim() || '';
    const message = rsvpForm.elements.message?.value || '';
    const attendance = rsvpForm.elements.attendance?.value || '';
    const persons = rsvpForm.elements.persons?.value || '';

    const hasPreview = Boolean(name || message.trim() || attendance || persons);
    if (liveWishCard) liveWishCard.hidden = !hasPreview;
    if (!hasPreview) return;

    const displayName = titleCaseName(name) || 'Guest';
    const attendanceLabel = formatAttendance(attendance || 'Not specified', persons);
    const attendanceClass = getAttendanceClass(attendance);

    if (liveWishAvatar) liveWishAvatar.textContent = getInitials(displayName);
    if (liveWishName) liveWishName.textContent = displayName;
    if (liveWishAttendance) {
      liveWishAttendance.textContent = attendanceLabel;
      liveWishAttendance.className = `guest-message-status ${attendanceClass}`;
    }
    if (liveWishMessage) liveWishMessage.textContent = message;
  };

  rsvpForm.addEventListener('input', syncLivePreview);
  rsvpForm.addEventListener('change', syncLivePreview);

  rsvpForm.addEventListener('submit', async e => {
    e.preventDefault();

    const submitButton = rsvpForm.querySelector('[type="submit"]');
    const formMessage = $('#formMessage');
    const data = new FormData(rsvpForm);

    const item = {
      name: data.get('name')?.trim() || 'Guest',
      attendance: data.get('attendance') || 'Not specified',
      persons: data.get('persons') || '',
      message: data.get('message')?.trim() || 'With love and best wishes.'
    };

    if (submitButton) submitButton.disabled = true;
    if (formMessage) formMessage.textContent = 'Sending your RSVP and wishes...';

    try {
      await saveGuestbookOnline(item);

      if (formMessage) {
        formMessage.textContent = `Thank you, ${item.name}. Your RSVP and wishes have been added to this guestbook.`;
      }

      rsvpForm.reset();
      syncLivePreview();
      await renderGuestbook();
      document.querySelector('.guestbook')?.scrollIntoView({ behavior:'smooth', block:'start' });
    } catch (err) {
      console.error(err);
      if (formMessage) {
        formMessage.textContent = 'Sorry, your message could not be saved. Please try again.';
      }
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });
}

const guestbookList = $('#guestbookList');
const guestbookScrollUp = $('#guestbookScrollUp');
const guestbookScrollDown = $('#guestbookScrollDown');

function updateGuestbookScrollButtons() {
  if (!guestbookList) return;
  const maxScroll = Math.max(0, guestbookList.scrollHeight - guestbookList.clientHeight);
  const hasOverflow = maxScroll > 4;

  if (guestbookScrollUp) {
    guestbookScrollUp.hidden = !hasOverflow;
    guestbookScrollUp.disabled = !hasOverflow || guestbookList.scrollTop <= 4;
  }

  if (guestbookScrollDown) {
    guestbookScrollDown.hidden = !hasOverflow;
    guestbookScrollDown.disabled = !hasOverflow || guestbookList.scrollTop >= maxScroll - 4;
  }
}

function scrollGuestbook(direction) {
  if (!guestbookList) return;
  const amount = Math.max(180, guestbookList.clientHeight * 0.82);
  guestbookList.scrollBy({ top: direction * amount, behavior: 'smooth' });
}

if (guestbookScrollUp) guestbookScrollUp.addEventListener('click', () => scrollGuestbook(-1));
if (guestbookScrollDown) guestbookScrollDown.addEventListener('click', () => scrollGuestbook(1));
if (guestbookList) guestbookList.addEventListener('scroll', updateGuestbookScrollButtons, { passive:true });
window.addEventListener('resize', updateGuestbookScrollButtons);

renderGuestbook().then(migrateOldLocalGuestbook);

soundBtn.addEventListener('click', async () => {
  if (music.paused) {
    await playMusic();
  } else {
    music.pause();
    setSoundButton(false);
  }
});

music.addEventListener('play', () => setSoundButton(true));
music.addEventListener('pause', () => setSoundButton(false));


// V34: keep both the scrolling background video and the opening video
// within the first 00:00-01:00 of the source, but give each one
// a different starting point so the scenes do not look exactly the same.
const VIDEO_SEGMENT_START = 0;
const VIDEO_SEGMENT_END = 60;
const STORY_VIDEO_START = 12;
const OPENING_VIDEO_START = 0;

const clampVideoStart = (video, desiredStart) => {
  if (!video) return;
  const safeStart = Math.min(Math.max(desiredStart, VIDEO_SEGMENT_START), VIDEO_SEGMENT_END - 0.25);
  video.currentTime = safeStart;
};

const bindSegmentLoop = (video, segmentStart, segmentEnd) => {
  if (!video) return;

  const playFromSegment = () => {
    if (!Number.isFinite(video.duration) || video.duration <= segmentStart) return;
    if (video.currentTime < segmentStart || video.currentTime >= segmentEnd) {
      clampVideoStart(video, segmentStart);
    }
    video.play().catch(() => {});
  };

  video.addEventListener('loadedmetadata', () => {
    clampVideoStart(video, segmentStart);
  });

  video.addEventListener('timeupdate', () => {
    if (video.currentTime >= segmentEnd) {
      clampVideoStart(video, segmentStart);
      video.play().catch(() => {});
    }
  });

  return playFromSegment;
};

// Background video while scrolling.
const storyVideo = document.getElementById('storyVideo');
const startStoryVideo = bindSegmentLoop(storyVideo, STORY_VIDEO_START, VIDEO_SEGMENT_END);

const openBtnV7 = document.getElementById('openInvitation');
if (openBtnV7 && startStoryVideo) openBtnV7.addEventListener('click', startStoryVideo);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (storyVideo && !document.getElementById('cover')?.classList.contains('opened')) return;
  startStoryVideo?.();
});

// Opening landscape video after "Open Invitation" is pressed.
const openingVideoV12 = document.getElementById('openingVideo');
const playOpeningSegmentV12 = bindSegmentLoop(openingVideoV12, OPENING_VIDEO_START, VIDEO_SEGMENT_END);

const openInvitationV12 = document.getElementById('openInvitation');
if (openInvitationV12 && playOpeningSegmentV12) {
  openInvitationV12.addEventListener('click', playOpeningSegmentV12);
}

// V22: fullscreen gallery carousel with no-crop display, swipe navigation and zoom.
const galleryLightbox = document.getElementById('galleryLightbox');
const lightboxImage = document.getElementById('lightboxImage');
const lightboxClose = document.getElementById('lightboxClose');
const lightboxPrev = document.getElementById('lightboxPrev');
const lightboxNext = document.getElementById('lightboxNext');
const lightboxStage = document.getElementById('lightboxStage');
const lightboxImageWrap = document.getElementById('lightboxImageWrap');
const lightboxCounter = document.getElementById('lightboxCounter');
const lightboxZoomIn = document.getElementById('lightboxZoomIn');
const lightboxZoomOut = document.getElementById('lightboxZoomOut');
const lightboxZoomReset = document.getElementById('lightboxZoomReset');
const galleryItems = Array.from(document.querySelectorAll('.gallery-card, .gallery-hero-card'));
const galleryImages = galleryItems.map(item => item.querySelector('img')).filter(Boolean);

let currentGalleryIndex = 0;
let wheelLocked = false;
let galleryScale = 1;
let galleryOffsetX = 0;
let galleryOffsetY = 0;
let dragStartX = 0;
let dragStartY = 0;
let dragBaseX = 0;
let dragBaseY = 0;
let isDraggingGallery = false;
const activePointers = new Map();
let pinchStartDistance = 0;
let pinchStartScale = 1;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function updateZoomUI() {
  if (!lightboxImage || !lightboxImageWrap) return;
  galleryScale = clamp(galleryScale, 1, 4);
  if (galleryScale === 1) {
    galleryOffsetX = 0;
    galleryOffsetY = 0;
  }
  lightboxImage.style.transform = `translate3d(${galleryOffsetX}px, ${galleryOffsetY}px, 0) scale(${galleryScale})`;
  lightboxImageWrap.classList.toggle('zoomed', galleryScale > 1.001);
  if (lightboxZoomReset) lightboxZoomReset.textContent = `${Math.round(galleryScale * 100)}%`;
}

function resetGalleryZoom() {
  galleryScale = 1;
  galleryOffsetX = 0;
  galleryOffsetY = 0;
  updateZoomUI();
}

function setGalleryZoom(nextScale) {
  galleryScale = clamp(nextScale, 1, 4);
  updateZoomUI();
}

function updateLightboxImage(index, direction = 0) {
  if (!galleryLightbox || !lightboxImage || !galleryImages.length) return;
  currentGalleryIndex = (index + galleryImages.length) % galleryImages.length;
  const sourceImage = galleryImages[currentGalleryIndex];
  resetGalleryZoom();
  lightboxImage.src = sourceImage.currentSrc || sourceImage.src;
  lightboxImage.alt = sourceImage.alt || 'Preview foto galeri';
  if (lightboxCounter) lightboxCounter.textContent = `${currentGalleryIndex + 1} / ${galleryImages.length}`;
  lightboxImage.style.opacity = direction ? '0.35' : '1';
  lightboxImage.style.transition = 'opacity .18s ease, transform .18s ease';
  requestAnimationFrame(() => {
    lightboxImage.style.opacity = '1';
  });
}

function showNextGalleryImage() {
  updateLightboxImage(currentGalleryIndex + 1, -1);
}

function showPreviousGalleryImage() {
  updateLightboxImage(currentGalleryIndex - 1, 1);
}

function openGalleryLightbox(sourceImage) {
  if (!galleryLightbox || !lightboxImage || !sourceImage) return;
  currentGalleryIndex = Math.max(0, galleryImages.indexOf(sourceImage));
  updateLightboxImage(currentGalleryIndex);
  galleryLightbox.classList.add('open');
  galleryLightbox.setAttribute('aria-hidden', 'false');
  document.body.classList.add('lightbox-open');
}

function closeGalleryLightbox() {
  if (!galleryLightbox || !lightboxImage) return;
  galleryLightbox.classList.remove('open');
  galleryLightbox.setAttribute('aria-hidden', 'true');
  lightboxImage.src = '';
  document.body.classList.remove('lightbox-open');
  activePointers.clear();
  isDraggingGallery = false;
  resetGalleryZoom();
}

galleryItems.forEach(item => {
  const image = item.querySelector('img');
  if (!image) return;
  item.addEventListener('click', () => openGalleryLightbox(image));
  item.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openGalleryLightbox(image);
    }
  });
});

if (lightboxClose) lightboxClose.addEventListener('click', closeGalleryLightbox);
if (lightboxPrev) lightboxPrev.addEventListener('click', event => {
  event.stopPropagation();
  showPreviousGalleryImage();
});
if (lightboxNext) lightboxNext.addEventListener('click', event => {
  event.stopPropagation();
  showNextGalleryImage();
});
if (lightboxZoomIn) lightboxZoomIn.addEventListener('click', event => {
  event.stopPropagation();
  setGalleryZoom(galleryScale + 0.5);
});
if (lightboxZoomOut) lightboxZoomOut.addEventListener('click', event => {
  event.stopPropagation();
  setGalleryZoom(galleryScale - 0.5);
});
if (lightboxZoomReset) lightboxZoomReset.addEventListener('click', event => {
  event.stopPropagation();
  resetGalleryZoom();
});

if (lightboxImageWrap) {
  lightboxImageWrap.addEventListener('dblclick', event => {
    event.preventDefault();
    event.stopPropagation();
    setGalleryZoom(galleryScale > 1 ? 1 : 2);
  });
}

if (galleryLightbox) {
  galleryLightbox.addEventListener('click', event => {
    if (event.target === galleryLightbox) closeGalleryLightbox();
  });

  galleryLightbox.addEventListener('wheel', event => {
    if (!galleryLightbox.classList.contains('open')) return;
    event.preventDefault();

    // While zoomed (or with Ctrl/Command), the wheel controls zoom.
    if (galleryScale > 1 || event.ctrlKey || event.metaKey) {
      setGalleryZoom(galleryScale + (event.deltaY < 0 ? 0.25 : -0.25));
      return;
    }

    // At 100%, normal wheel/trackpad movement changes photos.
    if (wheelLocked) return;
    if (Math.abs(event.deltaY) < 18 && Math.abs(event.deltaX) < 18) return;
    wheelLocked = true;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      event.deltaX > 0 ? showNextGalleryImage() : showPreviousGalleryImage();
    } else {
      event.deltaY > 0 ? showNextGalleryImage() : showPreviousGalleryImage();
    }
    setTimeout(() => { wheelLocked = false; }, 320);
  }, {passive:false});
}

function pointerDistance() {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
}

if (lightboxStage) {
  lightboxStage.addEventListener('pointerdown', event => {
    if (!galleryLightbox?.classList.contains('open')) return;
    activePointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    try { lightboxStage.setPointerCapture(event.pointerId); } catch (_) {}

    if (activePointers.size === 2) {
      pinchStartDistance = pointerDistance();
      pinchStartScale = galleryScale;
      isDraggingGallery = false;
      return;
    }

    if (activePointers.size === 1) {
      isDraggingGallery = true;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragBaseX = galleryOffsetX;
      dragBaseY = galleryOffsetY;
      lightboxStage.classList.add('dragging');
      lightboxImageWrap?.classList.add('dragging');
    }
  });

  lightboxStage.addEventListener('pointermove', event => {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.set(event.pointerId, {x:event.clientX, y:event.clientY});

    if (activePointers.size >= 2) {
      const distance = pointerDistance();
      if (pinchStartDistance > 0) {
        galleryScale = clamp(pinchStartScale * (distance / pinchStartDistance), 1, 4);
        updateZoomUI();
      }
      return;
    }

    if (!isDraggingGallery) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;

    if (galleryScale > 1) {
      galleryOffsetX = dragBaseX + dx;
      galleryOffsetY = dragBaseY + dy;
      updateZoomUI();
    } else if (Math.abs(dx) > Math.abs(dy)) {
      lightboxImage.style.transform = `translate3d(${dx}px, 0, 0) scale(1)`;
      lightboxImage.style.opacity = String(Math.max(.45, 1 - Math.abs(dx) / 700));
    }
  });

  const finishPointer = event => {
    const point = activePointers.get(event.pointerId);
    activePointers.delete(event.pointerId);
    try { lightboxStage.releasePointerCapture(event.pointerId); } catch (_) {}

    if (activePointers.size < 2) {
      pinchStartDistance = 0;
      pinchStartScale = galleryScale;
    }

    if (!isDraggingGallery) return;
    const dx = point ? point.x - dragStartX : 0;
    isDraggingGallery = false;
    lightboxStage.classList.remove('dragging');
    lightboxImageWrap?.classList.remove('dragging');

    if (galleryScale <= 1) {
      lightboxImage.style.transform = 'translate3d(0,0,0) scale(1)';
      lightboxImage.style.opacity = '1';
      if (Math.abs(dx) > 70) {
        dx < 0 ? showNextGalleryImage() : showPreviousGalleryImage();
      }
    }
  };

  lightboxStage.addEventListener('pointerup', finishPointer);
  lightboxStage.addEventListener('pointercancel', finishPointer);
}

document.addEventListener('keydown', event => {
  if (!galleryLightbox?.classList.contains('open')) return;
  if (event.key === 'Escape') closeGalleryLightbox();
  if (event.key === '+' || event.key === '=') setGalleryZoom(galleryScale + 0.5);
  if (event.key === '-' || event.key === '_') setGalleryZoom(galleryScale - 0.5);
  if (event.key === '0') resetGalleryZoom();
  if (galleryScale === 1) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') showNextGalleryImage();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') showPreviousGalleryImage();
  }
});

// V20: reveal static invitation text word-by-word as it enters the viewport.
// Each text block finishes quickly, so the effect feels cinematic rather than typewriter-like.
(function initScrollWordReveal(){
  const mainInvitation = document.getElementById('invitation');
  if (!mainInvitation || !('IntersectionObserver' in window)) return;

  const targets = mainInvitation.querySelectorAll(
    'h2, h3, p, blockquote, .micro-label, .portrait-name, .gallery-group-kicker, .preview-author'
  );

  const excludedAncestor = '.rsvp-form, .guestbook-list, .timer, .gallery-lightbox';

  function prepareElement(element){
    if (!element || element.closest(excludedAncestor) || element.dataset.wordRevealReady === 'true') return;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node){
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const parent = node.parentElement;
          if (!parent || parent.closest('script, style, button, input, textarea, select, option')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    if (!textNodes.length) return;

    const wordCount = textNodes.reduce((count,node) => {
      return count + (node.nodeValue.match(/\S+/g) || []).length;
    },0);
    if (!wordCount) return;

    // Spread all words over at most 620ms, regardless of paragraph length.
    const totalStagger = Math.min(620, Math.max(160, wordCount * 22));
    const step = wordCount > 1 ? totalStagger / (wordCount - 1) : 0;
    let wordIndex = 0;

    textNodes.forEach(node => {
      const fragment = document.createDocumentFragment();
      const parts = node.nodeValue.split(/(\s+)/);

      parts.forEach(part => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
          fragment.appendChild(document.createTextNode(part));
          return;
        }

        const span = document.createElement('span');
        span.className = 'reveal-word';
        span.style.setProperty('--word-delay', `${Math.round(wordIndex * step)}ms`);
        span.textContent = part;
        fragment.appendChild(span);
        wordIndex += 1;
      });

      node.parentNode.replaceChild(fragment,node);
    });

    element.classList.add('word-reveal');
    element.dataset.wordRevealReady = 'true';
  }

  targets.forEach(prepareElement);
  document.documentElement.classList.add('word-reveal-ready');

  const textObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('words-visible');
      textObserver.unobserve(entry.target);
    });
  }, {
    threshold:0.14,
    rootMargin:'0px 0px -7% 0px'
  });

  mainInvitation.querySelectorAll('.word-reveal').forEach(element => textObserver.observe(element));
})();
