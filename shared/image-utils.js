/*
 * Screen Blur - image processing helpers for the popup and image picker page.
 * Validates, resizes, and compresses user-selected images so they fit comfortably
 * in chrome.storage.local and decode reliably across all websites.
 */
(function () {
  'use strict';
  const NS = globalThis.WPSB;
  const Shared = NS.Shared;

  const MAX_DIMENSION = 1280;
  const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i;

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read this file as an image.'));
      };
      img.src = url;
    });
  }

  function encodeScaled(img, maxSide, quality) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) throw new Error('Image has invalid dimensions.');

    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
    }
    return { dataUrl: dataUrl, width: width, height: height };
  }

  async function processImageFile(file) {
    if (!file) throw new Error('No file selected.');
    const looksLikeImage =
      (typeof file.type === 'string' && file.type.indexOf('image/') === 0) ||
      (typeof file.name === 'string' && IMAGE_EXT_RE.test(file.name));
    if (!looksLikeImage) {
      throw new Error('Please choose an image file (PNG, JPG, WebP, GIF, or SVG).');
    }

    const img = await loadImageFromFile(file);
    const attempts = [
      { maxSide: MAX_DIMENSION, quality: 0.88 },
      { maxSide: 960, quality: 0.78 },
      { maxSide: 720, quality: 0.68 }
    ];

    for (let i = 0; i < attempts.length; i++) {
      const encoded = encodeScaled(img, attempts[i].maxSide, attempts[i].quality);
      if (encoded.dataUrl.length <= Shared.MAX_COVER_IMAGE_BYTES) {
        return Shared.normalizeCoverImage({
          dataUrl: encoded.dataUrl,
          name: file.name || 'Custom image',
          width: encoded.width,
          height: encoded.height,
          updated: Date.now()
        });
      }
    }

    throw new Error('This image is too large to save locally. Try a smaller image.');
  }

  async function saveCoverImage(image, switchToImageMode) {
    const clean = Shared.normalizeCoverImage(image);
    if (!clean) throw new Error('Invalid image data.');
    await chrome.storage.local.set({ [Shared.STORAGE_COVER_IMAGE_KEY]: clean });
    if (switchToImageMode) {
      const stored = await chrome.storage.local.get(Shared.STORAGE_SETTINGS_KEY);
      const next = Shared.normalizeSettings(
        Object.assign({}, Shared.normalizeSettings(stored[Shared.STORAGE_SETTINGS_KEY]), { coverMode: 'image' })
      );
      await chrome.storage.local.set({ [Shared.STORAGE_SETTINGS_KEY]: next });
    }
    return clean;
  }

  async function clearCoverImage() {
    await chrome.storage.local.remove(Shared.STORAGE_COVER_IMAGE_KEY);
  }

  NS.ImageUtils = Object.freeze({
    processImageFile: processImageFile,
    saveCoverImage: saveCoverImage,
    clearCoverImage: clearCoverImage
  });
})();
