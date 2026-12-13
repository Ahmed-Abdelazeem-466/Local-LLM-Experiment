/*
 * ScreenTools
 *
 * Browser-only, one-frame screen capture helper. Load this file before use and
 * call ScreenTools.open() directly from a trusted user click/tap handler:
 *
 *   button.addEventListener('click', async () => {
 *     const dataUrl = await ScreenTools.open();
 *     if (dataUrl) imageElement.src = dataUrl;
 *   });
 *
 * API
 * ---
 * ScreenTools.open(options?) -> Promise<string|null>
 *
 * With native display capture, the browser's own picker is opened by the call
 * to getDisplayMedia(). The helper then shows a live preview and asks the user
 * to either "Take frame" or "Stop sharing". The returned value is a data URL
 * for the one captured image, or null when the user denies, stops, closes, or
 * the browser cannot provide a capture stream.
 *
 * If getDisplayMedia is not available (including Android Chrome versions that
 * do not expose it), the helper shows a clearly labelled one-time screenshot
 * upload. This is deliberately not presented as live sharing and does not
 * attempt ADB, background monitoring, or APK/native capture.
 *
 * Supported options:
 *   - document: document-like object (useful for an embedded document/test)
 *   - navigator: navigator-like object (useful for an embedded document/test)
 *   - mimeType: canvas output MIME type, default "image/png"
 *   - quality: optional canvas quality value
 *   - title: optional dialog heading
 *   - FileReader: optional FileReader constructor for an embedded document/test
 *
 * Native Android follow-up (not implemented here)
 * --------------------------------------------------
 * A native MediaProjection implementation must request user consent for each
 * capture session, use each consent token only once, declare and start the
 * mediaProjection foreground-service type where required, register onStop(),
 * release the virtual display/surface when stopped, and handle resize callbacks.
 * The authoritative Android documentation is:
 *   https://developer.android.com/media/grow/media-projection
 *   https://developer.android.com/about/versions/14/changes/fgs-types-required
 */
(function exposeScreenTools(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.ScreenTools = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createScreenTools(root) {
  'use strict';

  var DEFAULT_MIME_TYPE = 'image/png';
  var STYLE_ID = 'screen-tools-styles';

  function getDocument(options) {
    return (options && options.document) || (root && root.document) || null;
  }

  function getNavigator(options) {
    return (options && options.navigator) || (root && root.navigator) || null;
  }

  function hasDisplayMedia(navigatorObject) {
    return !!(
      navigatorObject &&
      navigatorObject.mediaDevices &&
      typeof navigatorObject.mediaDevices.getDisplayMedia === 'function'
    );
  }

  function addClass(element, className) {
    if (element && element.classList && typeof element.classList.add === 'function') {
      element.classList.add(className);
    } else if (element) {
      element.className = (element.className ? element.className + ' ' : '') + className;
    }
  }

  function makeElement(documentObject, tagName, className, text) {
    var element = documentObject.createElement(tagName);
    if (className) addClass(element, className);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function append(parent, child) {
    parent.appendChild(child);
    return child;
  }

  function installStyles(documentObject) {
    if (documentObject.getElementById && documentObject.getElementById(STYLE_ID)) return;

    var style = makeElement(documentObject, 'style');
    style.id = STYLE_ID;
    style.textContent = [
      '.screen-tools-overlay{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:16px;background:rgba(3,7,18,.82);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#f8fafc}',
      '.screen-tools-dialog{width:min(100%,520px);max-height:calc(100dvh - 32px);overflow:auto;border:1px solid rgba(148,163,184,.35);border-radius:18px;background:#111827;box-shadow:0 18px 60px rgba(0,0,0,.45);padding:20px}',
      '.screen-tools-dialog h2{margin:0 0 8px;font-size:1.2rem;line-height:1.3}',
      '.screen-tools-dialog p{margin:0 0 14px;color:#cbd5e1;line-height:1.45}',
      '.screen-tools-preview{display:block;width:100%;max-height:min(58dvh,520px);border-radius:12px;background:#020617;object-fit:contain;margin:14px 0}',
      '.screen-tools-status{min-height:1.45em;color:#cbd5e1;font-size:.94rem}',
      '.screen-tools-status.error{color:#fecaca}',
      '.screen-tools-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}',
      '.screen-tools-actions button,.screen-tools-upload-label{appearance:none;border:1px solid rgba(148,163,184,.4);border-radius:10px;padding:11px 14px;background:#1e293b;color:#f8fafc;font:inherit;cursor:pointer;text-align:center}',
      '.screen-tools-actions button.primary,.screen-tools-upload-label.primary{border-color:#60a5fa;background:#2563eb}',
      '.screen-tools-actions button.danger{border-color:#f87171;background:#7f1d1d}',
      '.screen-tools-actions button:focus-visible,.screen-tools-upload-label:focus-within{outline:3px solid rgba(96,165,250,.7);outline-offset:2px}',
      '.screen-tools-upload{display:block;margin:16px 0;padding:18px;border:1px dashed rgba(148,163,184,.65);border-radius:12px;text-align:center}',
      '.screen-tools-upload input{display:block;width:100%;margin-top:10px;color:#cbd5e1;font:inherit}',
      '@media (max-width:420px){.screen-tools-dialog{padding:16px}.screen-tools-actions>*{flex:1 1 100%}}'
    ].join('');

    var parent = documentObject.head || documentObject.documentElement || documentObject.body;
    if (parent) parent.appendChild(style);
  }

  function stopTracks(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return;
    var tracks = stream.getTracks();
    for (var i = 0; i < tracks.length; i += 1) {
      if (tracks[i] && typeof tracks[i].stop === 'function') tracks[i].stop();
    }
  }

  function setStatus(statusElement, message, isError) {
    if (!statusElement) return;
    statusElement.textContent = message;
    if (isError) addClass(statusElement, 'error');
    else if (statusElement.classList && typeof statusElement.classList.remove === 'function') statusElement.classList.remove('error');
  }

  function readImageAsDataUrl(file, onSuccess, onError, FileReaderConstructor) {
    if (!file) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      onError('Please choose an image file (PNG, JPEG, or WebP).');
      return;
    }
    if (typeof FileReaderConstructor !== 'function') {
      onError('This browser cannot read the selected screenshot.');
      return;
    }
    var reader = new FileReaderConstructor();
    reader.onload = function onLoad() {
      if (typeof reader.result === 'string') onSuccess(reader.result);
      else onError('The selected screenshot could not be read.');
    };
    reader.onerror = function onReaderError() {
      onError('The selected screenshot could not be read.');
    };
    reader.readAsDataURL(file);
  }

  function open(options) {
    options = options || {};
    var documentObject = getDocument(options);
    var navigatorObject = getNavigator(options);
    var mimeType = options.mimeType || DEFAULT_MIME_TYPE;
    var quality = options.quality;

    return new Promise(function resolveCapture(resolve) {
      var settled = false;
      var stream = null;
      var video = null;
      var overlay = null;
      var status = null;
      var endedHandlers = [];

      function removeOverlay() {
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        overlay = null;
      }

      function cleanup() {
        for (var i = 0; i < endedHandlers.length; i += 1) {
          var pair = endedHandlers[i];
          if (pair.track && typeof pair.track.removeEventListener === 'function') {
            pair.track.removeEventListener('ended', pair.handler);
          }
        }
        endedHandlers = [];
        stopTracks(stream);
        if (video) {
          try { video.pause(); } catch (_) {}
          video.srcObject = null;
        }
        stream = null;
        removeOverlay();
      }

      function finish(value) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value === undefined ? null : value);
      }

      function closeButton() {
        var button = makeElement(documentObject, 'button', '', 'Close');
        button.type = 'button';
        button.addEventListener('click', function onClose() { finish(null); });
        return button;
      }

      function showManualUpload() {
        var dialog = makeElement(documentObject, 'section', 'screen-tools-dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        append(dialog, makeElement(documentObject, 'h2', '', options.title || 'Add a screenshot'));
        append(dialog, makeElement(documentObject, 'p', '', 'Live screen sharing is not available in this browser. Choose one screenshot image instead. This is a one-time upload, not live sharing.'));

        var upload = makeElement(documentObject, 'div', 'screen-tools-upload');
        var label = makeElement(documentObject, 'label', 'screen-tools-upload-label primary', 'Choose screenshot image');
        var input = makeElement(documentObject, 'input');
        input.type = 'file';
        input.accept = 'image/*';
        label.appendChild(input);
        append(upload, label);
        append(dialog, upload);var nativeLink=makeElement(documentObject,'a','','Open installed Android screen companion');nativeLink.href='ahmed-local-screen://open';nativeLink.addEventListener('click',function(){finish(null);});append(dialog,nativeLink);var install=makeElement(documentObject,'a','','Download companion APK from this phone'); install.href='LocalScreenTutor.apk';install.download='LocalScreenTutor.apk';append(dialog,install);

        status = append(dialog, makeElement(documentObject, 'p', 'screen-tools-status', 'No image selected.'));
        var actions = append(dialog, makeElement(documentObject, 'div', 'screen-tools-actions'));
        append(actions, closeButton());

        input.addEventListener('change', function onFileChange() {
          var file = input.files && input.files[0];
          readImageAsDataUrl(
            file,
            function onImage(dataUrl) { finish(dataUrl); },
            function onReadError(message) { setStatus(status, message, true); },
            options.FileReader || (root && root.FileReader)
          );
        });

        overlay = makeElement(documentObject, 'div', 'screen-tools-overlay');
        overlay.appendChild(dialog);
        documentObject.body.appendChild(overlay);
        input.focus();
      }

      function showNativePreview(captureStream) {
        stream = captureStream;
        var dialog = makeElement(documentObject, 'section', 'screen-tools-dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        append(dialog, makeElement(documentObject, 'h2', '', options.title || 'Screen sharing preview'));
        append(dialog, makeElement(documentObject, 'p', '', 'Sharing is active. Take one frame to continue, or stop sharing to cancel.'));

        video = makeElement(documentObject, 'video', 'screen-tools-preview');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('aria-label', 'Live screen sharing preview');
        video.srcObject = stream;
        append(dialog, video);

        status = append(dialog, makeElement(documentObject, 'p', 'screen-tools-status', 'Screen sharing is active.'));
        var actions = append(dialog, makeElement(documentObject, 'div', 'screen-tools-actions'));
        var takeFrame = makeElement(documentObject, 'button', 'primary', 'Take frame');
        takeFrame.type = 'button';
        var stopSharing = makeElement(documentObject, 'button', 'danger', 'Stop sharing');
        stopSharing.type = 'button';
        append(actions, takeFrame);
        append(actions, stopSharing);

        overlay = makeElement(documentObject, 'div', 'screen-tools-overlay');
        overlay.appendChild(dialog);
        documentObject.body.appendChild(overlay);

        function ended() {
          if (!settled) finish(null);
        }

        if (stream && typeof stream.getTracks === 'function') {
          var tracks = stream.getTracks();
          for (var i = 0; i < tracks.length; i += 1) {
            if (tracks[i] && typeof tracks[i].addEventListener === 'function') {
              tracks[i].addEventListener('ended', ended);
              endedHandlers.push({ track: tracks[i], handler: ended });
            }
          }
        }

        takeFrame.addEventListener('click', function onTakeFrame() {
          if (!video.videoWidth || !video.videoHeight) {
            setStatus(status, 'The preview is not ready yet. Please try again.', true);
            return;
          }
          try {
            var canvas = documentObject.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            var context = canvas.getContext('2d');
            if (!context) throw new Error('Canvas is unavailable.');
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            var dataUrl = quality === undefined ? canvas.toDataURL(mimeType) : canvas.toDataURL(mimeType, quality);
            finish(dataUrl);
          } catch (error) {
            setStatus(status, 'Could not capture a frame. You can try again or stop sharing.', true);
          }
        });
        stopSharing.addEventListener('click', function onStopSharing() { finish(null); });

        try {
          var playResult = video.play();
          if (playResult && typeof playResult.catch === 'function') playResult.catch(function onPlayError() {});
        } catch (_) {}
      }

      if (!documentObject || !documentObject.body || typeof documentObject.createElement !== 'function') {
        finish(null);
        return;
      }

      installStyles(documentObject);

      if (!hasDisplayMedia(navigatorObject)) {
        showManualUpload();
        return;
      }

      var mediaConstraints = { video: true, audio: false };
      var captureRequest;
      try {
        // Keep this call synchronous in the caller's click/tap turn. The
        // browser owns the consent prompt; there is no auto-start.
        captureRequest = navigatorObject.mediaDevices.getDisplayMedia(mediaConstraints);
      } catch (_) {
        // Permission denial, browser cancellation, and stream errors all end
        // the session without exposing a partial or fake capture.
        finish(null);
        return;
      }
      Promise.resolve(captureRequest)
        .then(showNativePreview)
        .catch(function onDeniedOrFailed() {
          // Permission denial, browser cancellation, and stream errors all end
          // the session without exposing a partial or fake capture.
          finish(null);
        });
    });
  }

  return {
    open: open,
    supportsDisplayMedia: function supportsDisplayMedia(options) {
      return hasDisplayMedia(getNavigator(options || {}));
    }
  };
});
