/*
 * Screen Blur - dedicated cover image picker window.
 * Runs in an extension window/tab instead of the action popup so opening the OS
 * file dialog never dismisses the page mid-selection.
 */
(function () {
  'use strict';
  const Shared = globalThis.WPSB.Shared;
  const ImageUtils = globalThis.WPSB.ImageUtils;

  const $ = function (id) { return document.getElementById(id); };
  const els = {
    status: $('status'),
    dropZone: $('dropZone'),
    previewWrap: $('previewWrap'),
    previewImg: $('previewImg'),
    emptyPrompt: $('emptyPrompt'),
    fileMeta: $('fileMeta'),
    fileInput: $('fileInput'),
    chooseBtn: $('chooseBtn'),
    removeBtn: $('removeBtn'),
    doneBtn: $('doneBtn')
  };

  function showStatus(text, isError) {
    els.status.hidden = !text;
    els.status.textContent = text || '';
    els.status.classList.toggle('error', Boolean(isError));
  }

  function renderImage(image) {
    const hasImage = Boolean(image);
    els.previewWrap.hidden = !hasImage;
    els.emptyPrompt.hidden = hasImage;
    els.fileMeta.hidden = !hasImage;
    els.removeBtn.hidden = !hasImage;
    els.chooseBtn.textContent = hasImage ? 'Change Cover Image' : 'Choose Image from Device';

    if (hasImage) {
      els.previewImg.src = image.dataUrl;
      const dims = image.width && image.height ? ' (' + image.width + ' \u00d7 ' + image.height + ' px)' : '';
      els.fileMeta.textContent = image.name + dims;
    } else {
      els.previewImg.removeAttribute('src');
      els.fileMeta.textContent = '';
    }
  }

  async function handleFile(file) {
    if (!file) return;
    showStatus('Preparing image...', false);
    try {
      const processed = await ImageUtils.processImageFile(file);
      const saved = await ImageUtils.saveCoverImage(processed, true);
      renderImage(saved);
      showStatus('Cover image saved! Active blurs now use this image.', false);
    } catch (error) {
      showStatus(error && error.message ? error.message : 'Could not load that image.', true);
    }
  }

  function bind() {
    els.chooseBtn.addEventListener('click', function () {
      els.fileInput.value = '';
      els.fileInput.click();
    });

    els.dropZone.addEventListener('click', function () {
      els.fileInput.value = '';
      els.fileInput.click();
    });

    els.dropZone.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        els.fileInput.value = '';
        els.fileInput.click();
      }
    });

    els.fileInput.addEventListener('change', function () {
      const file = els.fileInput.files && els.fileInput.files[0];
      if (file) handleFile(file);
    });

    ['dragenter', 'dragover'].forEach(function (name) {
      els.dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        els.dropZone.classList.add('dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function (name) {
      els.dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        els.dropZone.classList.remove('dragover');
      });
    });

    els.dropZone.addEventListener('drop', function (event) {
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    els.removeBtn.addEventListener('click', async function () {
      await ImageUtils.clearCoverImage();
      renderImage(null);
      showStatus('Cover image removed. Blur fallback will be used until you pick another.', false);
    });

    els.doneBtn.addEventListener('click', function () {
      window.close();
    });

    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (changes[Shared.STORAGE_SETTINGS_KEY]) {
        const next = Shared.normalizeSettings(changes[Shared.STORAGE_SETTINGS_KEY].newValue);
        document.documentElement.dataset.theme = next.theme;
      }
      if (changes[Shared.STORAGE_COVER_IMAGE_KEY]) {
        renderImage(Shared.normalizeCoverImage(changes[Shared.STORAGE_COVER_IMAGE_KEY].newValue));
      }
    });
  }

  async function init() {
    bind();
    const stored = await chrome.storage.local.get([Shared.STORAGE_SETTINGS_KEY, Shared.STORAGE_COVER_IMAGE_KEY]);
    const settings = Shared.normalizeSettings(stored[Shared.STORAGE_SETTINGS_KEY]);
    document.documentElement.dataset.theme = settings.theme;
    renderImage(Shared.normalizeCoverImage(stored[Shared.STORAGE_COVER_IMAGE_KEY]));
  }

  init().catch(function (error) {
    console.error('[Screen Blur]', error);
    showStatus('Could not initialize image picker.', true);
  });
})();
