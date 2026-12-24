const siteTitle = document.title;
let activeModal = null;
let modalReturnFocus = null;
let lightboxReturnFocus = null;
let viewerImages = [];
let viewerIndex = 0;
let lockedScrollY = null;
let goingBack = false;

function closeMenu() {
  const menu = document.getElementById('primaryNav');
  const toggle = document.getElementById('menuToggle');
  menu.classList.remove('open');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Open navigation');
}

function syncScrollLock() {
  const lightboxOpen = document.getElementById('lightbox').classList.contains('active');
  const overlayOpen = Boolean(activeModal) || lightboxOpen;
  if (overlayOpen && lockedScrollY === null) {
    lockedScrollY = window.scrollY;
    document.body.style.top = `-${lockedScrollY}px`;
    document.body.classList.add('no-scroll');
  } else if (!overlayOpen && lockedScrollY !== null) {
    const position = lockedScrollY;
    lockedScrollY = null;
    document.body.classList.remove('no-scroll');
    document.body.style.removeProperty('top');
    window.scrollTo({ top: position, behavior: 'instant' });
  }
  document.querySelectorAll('.site-header, main, .site-footer').forEach(el => { el.inert = overlayOpen; });
  if (activeModal) activeModal.inert = lightboxOpen;
}

/* The address decides what is open: #project-<name> is a project, and history.state.viewer is the
   image viewer on top of it. Links, Back, Forward, and reload all end up in syncWithAddress(). */
function projectFromAddress() {
  const name = location.hash.startsWith('#project-') ? location.hash.slice('#project-'.length) : '';
  return name ? document.querySelector(`.modal[data-project="${CSS.escape(name)}"]`) : null;
}

function projectLink(modal) {
  return document.querySelector(`a[href="#project-${modal.dataset.project}"]`);
}

function syncWithAddress() {
  const viewerWanted = Boolean(history.state?.viewer);
  if (viewerWanted && !viewerImages.length) {
    // The page was reloaded with the viewer open, so return to what was underneath it.
    history.back();
    return;
  }
  const project = projectFromAddress();
  if (!viewerWanted) hideLightbox();
  if (activeModal && activeModal !== project) hideModal();
  if (project && !activeModal) showModal(project);
  if (viewerWanted) showLightbox();
  // Wait until the browser has finished going back before it may restore scroll positions again.
  if (!activeModal && !viewerWanted) setTimeout(() => { history.scrollRestoration = 'auto'; });
}

function openOverlay(state, address) {
  // Without this, Back can jump to the last section link. syncScrollLock() returns the page to its place.
  history.scrollRestoration = 'manual';
  history.pushState({ ...state, added: true }, '', address);
  syncWithAddress();
}

function closeOverlay() {
  if (goingBack) return;
  if (history.state?.added) {
    goingBack = true;
    history.back();
    return;
  }
  // Opened from a shared link, so going back would leave the site.
  history.replaceState(null, '', location.pathname + location.search);
  syncWithAddress();
}

function showModal(modal) {
  activeModal = modal;
  modalReturnFocus = projectLink(modal);
  closeMenu();
  modal.inert = false;
  modal.setAttribute('aria-hidden', 'false');
  modal.querySelectorAll('video').forEach(video => { video.poster = video.dataset.poster; });
  modal.querySelector('.modal-content').scrollTop = 0;
  document.title = `${modal.querySelector('.modal-title').textContent.replace(/\s+/g, ' ')} — Sabin Baral`;
  syncScrollLock();
  modal.querySelector('.close').focus();
  if (modal.dataset.project === '3d-printing') initPrintingGallery();
}

function hideModal() {
  activeModal.querySelectorAll('video').forEach(video => video.pause());
  activeModal.setAttribute('aria-hidden', 'true');
  activeModal = null;
  document.title = siteTitle;
  syncScrollLock();
  modalReturnFocus?.focus({ preventScroll: true });
}

let printingDataPromise = null;
let printingData = null;
let printingCategory = 'all';

function loadPrintingData() {
  if (!printingDataPromise) {
    printingDataPromise = fetch('./assets/projects/3d_printing/gallery.json')
      .then(response => {
        if (!response.ok) throw new Error('Gallery data could not be loaded.');
        return response.json();
      })
      .then(data => {
        if (!Array.isArray(data.images) || !Array.isArray(data.categories)) throw new Error('Invalid gallery data.');
        printingData = data;
        return data;
      })
      .catch(error => { printingDataPromise = null; throw error; });
  }
  return printingDataPromise;
}

function applyPrintingFilter(category) {
  printingCategory = category;
  const cards = [...document.querySelectorAll('#printingGalleryGrid .design-card')];
  cards.forEach(card => { card.hidden = category !== 'all' && card.dataset.category !== category; });
  document.querySelectorAll('#printingGalleryFilters button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  });
  const count = cards.filter(card => !card.hidden).length;
  document.getElementById('printingGalleryStatus').textContent = `Showing ${count} of ${printingData.images.length} images`;
}

function openPrintingImage(filename, trigger) {
  const items = printingData.images.filter(item => printingCategory === 'all' || item.gallery_category === printingCategory);
  const images = items.map(item => ({
    src: item.src, caption: item.display_title, category: item.gallery_category, width: item.width, height: item.height
  }));
  openViewer(images, items.findIndex(item => item.portfolio_filename === filename), trigger);
}

async function initPrintingGallery() {
  const grid = document.getElementById('printingGalleryGrid');
  const filters = document.getElementById('printingGalleryFilters');
  const status = document.getElementById('printingGalleryStatus');
  const retry = document.getElementById('printingGalleryRetry');
  retry.hidden = true;
  grid.setAttribute('aria-busy', 'true');
  try {
    const data = await loadPrintingData();
    if (!grid.dataset.rendered) {
      const categories = [{ name: 'All Designs', count: data.images.length, value: 'all' }, ...data.categories.map(item => ({ ...item, value: item.name }))];
      filters.replaceChildren(...categories.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gallery-filter';
        button.dataset.category = item.value;
        button.append(document.createTextNode(item.name + ' '));
        const count = document.createElement('span');
        count.textContent = item.count;
        button.append(count);
        button.addEventListener('click', () => applyPrintingFilter(item.value));
        return button;
      }));
      grid.replaceChildren(...data.images.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'design-card';
        button.dataset.category = item.gallery_category;
        button.dataset.filename = item.portfolio_filename;
        button.setAttribute('aria-label', `Enlarge ${item.display_title} — ${item.gallery_category}`);
        const frame = document.createElement('span');
        frame.className = 'design-image';
        const image = document.createElement('img');
        image.src = item.thumbnail;
        image.srcset = item.srcset;
        image.sizes = '(max-width: 520px) calc(100vw - 96px), (max-width: 920px) 40vw, 330px';
        image.width = item.thumbnail_width;
        image.height = item.thumbnail_height;
        image.loading = 'lazy';
        image.decoding = 'async';
        image.alt = item.display_title;
        frame.append(image);
        frame.append(document.querySelector('.project-media .expand-icon').cloneNode(true));
        const caption = document.createElement('span');
        caption.className = 'design-caption';
        const title = document.createElement('strong');
        title.textContent = item.display_title;
        const category = document.createElement('span');
        category.textContent = item.gallery_category;
        caption.append(title, category);
        button.append(frame, caption);
        button.addEventListener('click', () => openPrintingImage(item.portfolio_filename, button));
        return button;
      }));
      grid.dataset.rendered = 'true';
    }
    applyPrintingFilter(printingCategory);
  } catch (_) {
    status.textContent = 'The design gallery could not be loaded. Please try again.';
    retry.hidden = false;
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

/* Every picture the viewer can open is a button with data-image-src. Its alt text is also its caption,
   and buttons that share a .gallery-grid form one gallery, in page order. */
function openFromButton(button) {
  const grid = button.closest('.gallery-grid');
  const buttons = grid ? [...grid.querySelectorAll('[data-image-src]')] : [button];
  const images = buttons.map(item => {
    const image = item.querySelector('img');
    return { src: item.dataset.imageSrc, caption: image.alt, width: image.getAttribute('width'), height: image.getAttribute('height') };
  });
  openViewer(images, buttons.indexOf(button), button);
}

function openViewer(images, index, trigger) {
  viewerImages = images;
  viewerIndex = index;
  lightboxReturnFocus = trigger;
  openOverlay({ viewer: true });
}

/* scripts/build-previews.py makes a 2000 px copy of each picture under this name. */
function viewerCopy(src) {
  return src.replace('/projects/', '/optimized/').replace(/\.\w+$/, '-2000.webp');
}

function showLightbox() {
  const lightbox = document.getElementById('lightbox');
  if (lightbox.classList.contains('active')) return;
  lightbox.classList.add('active');
  lightbox.setAttribute('aria-hidden', 'false');
  updateLightbox();
  syncScrollLock();
  lightbox.querySelector('.lightbox-close').focus();
}

function hideLightbox() {
  const lightbox = document.getElementById('lightbox');
  if (!lightbox.classList.contains('active')) return;
  lightbox.classList.remove('active');
  lightbox.setAttribute('aria-hidden', 'true');
  document.getElementById('lightbox-img').removeAttribute('src');
  document.getElementById('lightbox-original').removeAttribute('href');
  syncScrollLock();
  lightboxReturnFocus?.focus({ preventScroll: true });
}

function updateLightbox() {
  const item = viewerImages[viewerIndex];
  const img = document.getElementById('lightbox-img');
  // Until the picture is ready, CSS hides the previous one and these sizes hold its place.
  document.getElementById('lightbox').dataset.status = 'loading';
  img.width = 2000;
  img.height = Math.round(2000 * item.height / item.width);
  img.alt = item.caption;
  img.src = viewerCopy(item.src);
  document.getElementById('lightbox-caption').textContent = item.caption;
  const category = document.getElementById('lightbox-category');
  category.textContent = item.category || '';
  category.hidden = !item.category;
  document.getElementById('lightbox-original').href = item.src;
  const counter = document.getElementById('lightbox-counter');
  counter.textContent = `${viewerIndex + 1} / ${viewerImages.length}`;
  counter.hidden = viewerImages.length === 1;
  document.querySelectorAll('.lightbox-prev, .lightbox-next').forEach(button => { button.hidden = viewerImages.length === 1; });
}

function handleViewerLoad(event) {
  const img = event.currentTarget;
  if (!img.complete) return; // A late event from the previous picture.
  document.getElementById('lightbox').dataset.status = 'ready';
  img.removeAttribute('width');
  img.removeAttribute('height');
  if (viewerImages.length > 1) new Image().src = viewerCopy(viewerImages[(viewerIndex + 1) % viewerImages.length].src);
}

function handleViewerError(event) {
  const { src } = viewerImages[viewerIndex];
  if (event.currentTarget.getAttribute('src') === src) document.getElementById('lightbox').dataset.status = 'error';
  else event.currentTarget.src = src; // No smaller copy, so show the original.
}

function navigateLightbox(direction) {
  if (viewerImages.length < 2) return;
  viewerIndex = (viewerIndex + direction + viewerImages.length) % viewerImages.length;
  updateLightbox();
}

function trapFocus(event, container) {
  const focusable = [...container.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"], input, textarea, video[controls]')].filter(el => el.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

async function handleContact(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const error = document.getElementById('formError');
  form.setAttribute('aria-busy', 'true');
  error.hidden = true;
  button.disabled = true;
  button.textContent = 'Sending…';
  try {
    const response = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Form submission failed: ${response.status}`);
    form.hidden = true;
    const success = document.getElementById('formSuccess');
    success.hidden = false;
    success.focus();
    form.reset();
  } catch (err) {
    error.hidden = false;
    button.disabled = false;
    button.innerHTML = 'Send message <span aria-hidden="true">↗</span>';
  } finally {
    form.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('copyrightYear').textContent = new Date().getFullYear();
  const menuToggle = document.getElementById('menuToggle');
  const menu = document.getElementById('primaryNav');
  menuToggle.addEventListener('click', () => {
    const open = menu.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  matchMedia('(min-width: 921px)').addEventListener('change', event => { if (event.matches) closeMenu(); });
  document.addEventListener('click', event => { if (!event.target.closest('.nav-shell') || event.target.closest('#themeToggle')) closeMenu(); });
  document.addEventListener('focusin', event => { if (!event.target.closest('.nav-shell')) closeMenu(); });
  document.querySelectorAll('[data-image-src]').forEach(button => {
    button.setAttribute('aria-label', `Enlarge image: ${button.querySelector('img').alt}`);
    button.addEventListener('click', () => openFromButton(button));
  });
  document.getElementById('printingGalleryRetry').addEventListener('click', initPrintingGallery);
  document.querySelectorAll('.modal').forEach(modal => {
    modal.setAttribute('aria-hidden', 'true');
    modal.addEventListener('click', event => { if (event.target === modal) closeOverlay(); });
    modal.querySelector('.close').addEventListener('click', closeOverlay);
    projectLink(modal).addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; // Let the browser open a new tab or window.
      event.preventDefault();
      openOverlay({}, event.currentTarget.hash);
    });
  });
  const viewer = document.getElementById('lightbox');
  viewer.addEventListener('click', event => { if (event.target === viewer) closeOverlay(); });
  viewer.querySelector('.lightbox-close').addEventListener('click', closeOverlay);
  viewer.querySelector('.lightbox-prev').addEventListener('click', () => navigateLightbox(-1));
  viewer.querySelector('.lightbox-next').addEventListener('click', () => navigateLightbox(1));
  const viewerImage = document.getElementById('lightbox-img');
  viewerImage.addEventListener('load', handleViewerLoad);
  viewerImage.addEventListener('error', handleViewerError);
  document.getElementById('contactForm').addEventListener('submit', handleContact);
  document.addEventListener('keydown', event => {
    const lightbox = document.getElementById('lightbox');
    if (lightbox.classList.contains('active')) {
      if (event.key === 'Escape') closeOverlay();
      if (event.key === 'ArrowLeft') navigateLightbox(-1);
      if (event.key === 'ArrowRight') navigateLightbox(1);
      if (event.key === 'Tab') trapFocus(event, lightbox);
      return;
    }
    if (activeModal) {
      if (event.key === 'Escape') closeOverlay();
      if (event.key === 'Tab') trapFocus(event, activeModal);
      return;
    }
    if (event.key === 'Escape' && menu.classList.contains('open')) { closeMenu(); menuToggle.focus(); }
  });
  window.addEventListener('popstate', () => { goingBack = false; syncWithAddress(); });
  // A shared project link opens the project with its card behind it, ready for when it is closed.
  const linkedProject = projectFromAddress();
  if (linkedProject) projectLink(linkedProject).closest('.project').scrollIntoView({ block: 'center', behavior: 'instant' });
  syncWithAddress();
});
