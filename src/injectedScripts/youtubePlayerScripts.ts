/**
 * YouTube IFrame Player Native Scripts & HTML Generator
 *
 * Dedicated injection scripts and embed HTML for RealYouTubePlayer.native.tsx.
 * Isolates DOM manipulation, CSS hiding rules, Picture-in-Picture bridges,
 * audio track enforcement, and postMessage communication protocols.
 */

export interface PlayerEmbedHtmlOptions {
  initialVideoId: string;
  isPlaying: boolean;
  initialTime?: number;
  forceOriginalAudio?: boolean;
  preferredAudioLanguage?: string;
  audioLanguageOrder?: string[];
  originalLanguage?: string;
}

// Runs in EVERY frame (injectedJavaScriptForMainFrameOnly={false}) so the rules
// land inside the cross-origin YouTube iframe, where the app's own CSS can never
// reach. YouTube's iOS pause UI (center pause circle, channel header, More
// videos, logo) is drawn from its own DOM, so instead of guessing class names we
// hide every child of the player root except the video container. That is
// class-name agnostic and also covers UI variants YouTube ships over time.
// Runs in EVERY frame (injectedJavaScriptForMainFrameOnly={false})
// ⭐️ aria-label + 화면 중앙(30~70%) 위치 기반 감지로 이전, 일시정지, 다음 버튼을 완벽하게 숨김
export const INJECTED_HIDE_SPINNER_JS = `
  (function() {
    // ⭐️ 1. 백그라운드 전환 시 YouTube iframe 강제 일시정지(visibilitychange, blur) 무력화 (백그라운드 오디오 및 PiP 유지 필수)
    try {
      Object.defineProperty(document, 'hidden', { get: function() { return false; }, configurable: true });
      Object.defineProperty(document, 'webkitHidden', { get: function() { return false; }, configurable: true });
      Object.defineProperty(document, 'visibilityState', { get: function() { return 'visible'; }, configurable: true });
      Object.defineProperty(document, 'webkitVisibilityState', { get: function() { return 'visible'; }, configurable: true });
      ['visibilitychange', 'webkitvisibilitychange', 'blur', 'pagehide'].forEach(function(evt) {
        window.addEventListener(evt, function(e) { e.stopImmediatePropagation(); }, true);
        document.addEventListener(evt, function(e) { e.stopImmediatePropagation(); }, true);
      });
    } catch (e) {}

    // ⭐️ 2. YouTube의 disablePictureInPicture 방어 무력화 (iOS WebKit PiP 항시 허용)
    try {
      if (typeof HTMLVideoElement !== 'undefined') {
        Object.defineProperty(HTMLVideoElement.prototype, 'disablePictureInPicture', {
          get: function() { return false; },
          set: function() {},
          configurable: true
        });
        var origSetAttr = HTMLVideoElement.prototype.setAttribute;
        HTMLVideoElement.prototype.setAttribute = function(name, val) {
          if (name && name.toLowerCase() === 'disablepictureinpicture') return;
          return origSetAttr.apply(this, arguments);
        };
      }
    } catch(e) {}

    var LABELS = [
      'pause', 'play', 'replay', 'previous', 'next', 'rewind', 'forward', 'seek',
      '일시중지', '일시 정지', '재생', '다시 재생', '다시', '이전', '다음', '되감기', '빨리감기'
    ];

    var CSS =
      '.player-controls-middle button, .player-controls-middle, ' +
      '.player-control-play-pause-icon, .player-control-play-pause, .player-control-previous, .player-control-next, ' +
      '[class*="player-control-previous"], [class*="player-control-next"], [class*="player-control-play"], [class*="player-control-pause"], [class*="player-controls-middle"], ' +
      '.ytp-chrome-top, .ytp-title, .ytp-title-link, .ytp-title-text, .ytp-title-channel, .ytp-title-channel-logo, [class*="chrome-top"], [class*="ytp-title"], .ytp-header, ' +
      '.ytp-prev-button, .ytp-next-button, .ytp-play-button, .ytp-large-play-button, ' +
      '.ytp-button.ytp-large-play-button, .ytp-button.ytp-play-button, .ytp-button.ytp-prev-button, .ytp-button.ytp-next-button, ' +
      'button.ytp-play-button, button.ytp-prev-button, button.ytp-next-button, ' +
      '.ytp-mobile-controls, .ytp-modern-mobile-controls, .ytp-mobile-bezel, .ytp-touch-feedback, .ytp-doubletap-ui, .ytp-doubletap-feedback, ' +
      '[class*="prev-button"], [class*="next-button"], [class*="play-button"], [class*="mobile-controls"], [class*="mobile-bezel"], ' +
      'video::-webkit-media-controls-overlay-play-button, video::-webkit-media-controls-panel, ' +
      '.ytp-copylink-button, .ytp-share-button, .ytp-share-panel, .ytp-share-title, ' +
      '[class*="copylink"], [class*="share-button"], [class*="share-panel"], ' +
      '.ytp-paid-content-overlay, .ytp-paid-content-overlay-text, .ytm-paid-content-overlay-renderer, ' +
      '[class*="paid-content"], [class*="paid-promotion"], ' +
      '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, ' +
      '.ytp-scroll-min, .ytp-suggestion-set, .ytp-suggestion, .ytp-videowall-still, ' +
      '.ytp-cued-thumbnail-overlay, .ytp-cued-thumbnail-overlay-image, .ytp-info-panel-preview, ' +
      '[class*="pause-overlay"], [class*="suggestion"], [class*="videowall"], [class*="cued-thumbnail"], ' +
      '.ytp-watermark, .ytp-cards-button, .ytp-cards-teaser, .ytp-gradient-top, .ytp-gradient-bottom, ' +
      '.ytp-spinner, .ytp-spinner-container, .ytp-spinner-rotator, .ytp-spinner-left, .ytp-spinner-right, .ytp-spinner-circle, ' +
      '.ytp-bezel, .ytp-bezel-icon, .ytp-bezel-text, .ytp-bezel-text-wrapper, .ytp-bezel-action, ' +
      '.ytp-chrome-bottom, .ytp-youtube-button, .ytp-endscreen-content, ' +
      '.ytp-ce-element, .ytp-ce-video, .ytp-ce-playlist, .ytp-ce-channel, .ytp-ce-covering-overlay, [class*="ce-element"], [class*="ytp-ce"], ' +
      '.ytp-cards-container, .ytp-cards-content, .ytp-card, ytm-card-renderer, ytm-standalone-card-renderer, [class*="cards-teaser"], ' +
      '.ytp-spinner-message, [class*="spinner"], [class*="bezel"], [class*="pause-overlay"], [class*="endscreen"] ' +
      '{ display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; transform: scale(0) !important; height: 0 !important; }';

    function ensureStyle(doc) {
      try {
        var d = doc || document;
        var head = d.head || d.getElementsByTagName('head')[0] || d.documentElement || d.body;
        if (head) {
          var s = d.getElementById('__hide_center_and_chrome');
          if (!s) {
            s = d.createElement('style');
            s.id = '__hide_center_and_chrome';
            s.type = 'text/css';
            head.appendChild(s);
          }
          s.textContent = CSS;
        }
      } catch(e) {}
    }

    // ⭐️ aria-label + 영상 높이의 가운데 25~75% 구간에 있는 버튼을 확실하게 숨김
    function sweep(doc) {
      try {
        var d = doc || document;
        ensureStyle(d);
        var v = d.querySelector('video') || d.querySelector('.html5-main-video');
        if (!v) return;
        var vr = v.getBoundingClientRect();
        if (!vr || !vr.height) return;

        var btns = d.querySelectorAll('button, [role="button"], .ytp-button');
        for (var i = 0; i < btns.length; i++) {
          var el = btns[i];
          var label = (el.getAttribute('aria-label') || el.title || el.innerText || '').toLowerCase();
          var cls = (el.className || '').toString().toLowerCase();

          var matchLabel = LABELS.some(function(k) { return label.indexOf(k) !== -1; });
          var matchClass = cls.indexOf('play') !== -1 || cls.indexOf('prev') !== -1 || cls.indexOf('next') !== -1 || cls.indexOf('bezel') !== -1 || cls.indexOf('mobile') !== -1;

          if (!matchLabel && !matchClass) continue;

          var r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          var cy = r.top + r.height / 2;
          if (cy > vr.top + vr.height * 0.25 && cy < vr.top + vr.height * 0.75) {
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('opacity', '0', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
            el.style.setProperty('transform', 'scale(0)', 'important');
          }
        }

        // ⭐️ 광고 건너뛰기 버튼 즉시 클릭
        var adSkipBtns = d.querySelectorAll(
          '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button-text, ' +
          'button[class*="skip-button"], button[class*="ytp-ad-skip"], button[aria-label*="건너뛰기"], button[aria-label*="Skip"]'
        );
        for (var ak = 0; ak < adSkipBtns.length; ak++) {
          try { adSkipBtns[ak].click(); } catch(e) {}
        }

        // ⭐️ URL 카피 링크 & 공유 버튼 강제 탐색 및 제거
        var shareEls = d.querySelectorAll(
          '.ytp-share-button, .ytp-copylink-button, .ytp-share-panel, .ytp-share-title, ' +
          '[class*="copylink"], [class*="share-button"], [class*="share-panel"], ' +
          'button[aria-label*="복사"], button[aria-label*="copy"], button[aria-label*="Copy"], ' +
          'button[aria-label*="공유"], button[aria-label*="Share"], ' +
          'button[title*="복사"], button[title*="Copy"], button[title*="공유"], button[title*="Share"]'
        );
        for (var s = 0; s < shareEls.length; s++) {
          shareEls[s].style.setProperty('display', 'none', 'important');
          shareEls[s].style.setProperty('visibility', 'hidden', 'important');
          shareEls[s].style.setProperty('opacity', '0', 'important');
          shareEls[s].style.setProperty('pointer-events', 'none', 'important');
          shareEls[s].style.setProperty('transform', 'scale(0)', 'important');
        }

        // ⭐️ 하단 중앙 썸네일 & 일시정지 오버레이 및 추천/최종화면 카드 완전 제거
        var pauseEls = d.querySelectorAll(
          '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, ' +
          '.ytp-scroll-min, .ytp-suggestion-set, .ytp-suggestion, .ytp-videowall-still, ' +
          '.ytp-cued-thumbnail-overlay, .ytp-cued-thumbnail-overlay-image, .ytp-info-panel-preview, ' +
          '.ytp-ce-element, .ytp-ce-video, .ytp-ce-playlist, .ytp-ce-channel, .ytp-ce-covering-overlay, ' +
          '.ytp-ce-expanding-overlay, .ytp-ce-element-show, [class*="ce-element"], [class*="ytp-ce"], ' +
          '.html5-endscreen, .ytp-endscreen-content, .ytp-upnext, ytm-card-renderer, ytm-standalone-card-renderer, ' +
          '[class*="pause-overlay"], [class*="suggestion"], [class*="videowall"], [class*="cued-thumbnail"], [class*="endscreen"], ' +
          '.ytp-watermark, .ytp-cards-button, .ytp-cards-teaser, .ytp-cards-container, .ytp-cards-content, [class*="cards-teaser"]'
        );
        for (var p = 0; p < pauseEls.length; p++) {
          pauseEls[p].style.setProperty('display', 'none', 'important');
          pauseEls[p].style.setProperty('visibility', 'hidden', 'important');
          pauseEls[p].style.setProperty('opacity', '0', 'important');
          pauseEls[p].style.setProperty('pointer-events', 'none', 'important');
          pauseEls[p].style.setProperty('transform', 'scale(0)', 'important');
          pauseEls[p].style.setProperty('height', '0px', 'important');
          pauseEls[p].style.setProperty('width', '0px', 'important');
        }

        // ⭐️ 유료 광고 고지 배너 ("This channel got money or free things...", "Includes paid promotion") 완전 제거
        var paidEls = d.querySelectorAll(
          '.ytp-paid-content-overlay, .ytp-paid-content-overlay-text, .ytm-paid-content-overlay-renderer, ' +
          '[class*="paid-content"], [class*="paid-promotion"]'
        );
        for (var pd = 0; pd < paidEls.length; pd++) {
          paidEls[pd].style.setProperty('display', 'none', 'important');
          paidEls[pd].style.setProperty('visibility', 'hidden', 'important');
          paidEls[pd].style.setProperty('opacity', '0', 'important');
          paidEls[pd].style.setProperty('pointer-events', 'none', 'important');
          paidEls[pd].style.setProperty('transform', 'scale(0)', 'important');
          paidEls[pd].style.setProperty('height', '0px', 'important');
        }

        // ⭐️ 상단 제목 헤더(영상 제목, 채널 프로필, 링크) 및 상단 그라디언트 완전 제거
        var headerEls = d.querySelectorAll(
          '.ytp-chrome-top, .ytp-title, .ytp-title-text, .ytp-title-link, ' +
          '.ytp-title-channel, .ytp-title-channel-logo, .ytp-gradient-top, ' +
          '[class*="chrome-top"], [class*="ytp-title"], .ytp-header'
        );
        for (var h = 0; h < headerEls.length; h++) {
          headerEls[h].style.setProperty('display', 'none', 'important');
          headerEls[h].style.setProperty('visibility', 'hidden', 'important');
          headerEls[h].style.setProperty('opacity', '0', 'important');
          headerEls[h].style.setProperty('pointer-events', 'none', 'important');
          headerEls[h].style.setProperty('height', '0px', 'important');
          headerEls[h].style.setProperty('transform', 'scale(0)', 'important');
        }

        // ⭐️ 비디오 가로/세로 비율 감지 (쇼츠 여부 리포트)
        if (v && v.videoWidth && v.videoHeight) {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'videoDimensions',
              width: v.videoWidth,
              height: v.videoHeight,
              isShorts: v.videoHeight > v.videoWidth
            }));
          }
        }

        // ⭐️ PiP 속성 및 상태 바인딩 (iOS WebKit 필수)
        if (v) {
          try {
            v.setAttribute('playsinline', 'true');
            v.setAttribute('webkit-playsinline', 'true');
            v.setAttribute('x-webkit-airplay', 'allow');
            v.removeAttribute('disablepictureinpicture');
            v.removeAttribute('disablePictureInPicture');
            v.disablePictureInPicture = false;
          } catch(e) {}
        }

        if (v && !v.__loopyPiPBound) {
          v.__loopyPiPBound = true;

          v.addEventListener('webkitpresentationmodechanged', function() {
            var isPip = v.webkitPresentationMode === 'picture-in-picture';
            var msg = JSON.stringify({
              type: 'pipMode',
              isPip: isPip,
              isPaused: Boolean(v.paused)
            });
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msg);
            } else if (window.parent && window.parent !== window) {
              window.parent.postMessage(msg, '*');
            }
          });
          v.addEventListener('enterpictureinpicture', function() {
            var msg = JSON.stringify({
              type: 'pipMode',
              isPip: true,
              isPaused: false
            });
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msg);
            } else if (window.parent && window.parent !== window) {
              window.parent.postMessage(msg, '*');
            }
          });
          v.addEventListener('leavepictureinpicture', function() {
            var msg = JSON.stringify({
              type: 'pipMode',
              isPip: false,
              isPaused: Boolean(v.paused)
            });
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msg);
            } else if (window.parent && window.parent !== window) {
              window.parent.postMessage(msg, '*');
            }
          });
        }
      } catch(e) {}
    }

    function triggerPiPInternal(isToggle) {
      try {
        var v = document.querySelector('video') || document.querySelector('.html5-main-video');
        if (v) {
          try {
            v.removeAttribute('disablepictureinpicture');
            v.removeAttribute('disablePictureInPicture');
            v.disablePictureInPicture = false;
            v.setAttribute('playsinline', 'true');
            v.setAttribute('webkit-playsinline', 'true');
            v.setAttribute('x-webkit-airplay', 'allow');
          } catch(eAttr) {}

          // ⭐️ 영상이 일시정지 중이면 WebKit 이 PiP 진입을 거부하므로 재생 시도
          if (v.paused) {
            try { v.play(); } catch(ePlay) {}
          }

          if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) {
            var curMode = v.webkitPresentationMode;
            var targetMode = (isToggle && curMode === 'picture-in-picture') ? 'inline' : 'picture-in-picture';
            if (curMode !== targetMode) {
              v.webkitSetPresentationMode(targetMode);
            }
            var isPip = targetMode === 'picture-in-picture';
            var msg = JSON.stringify({
              type: 'pipMode',
              isPip: isPip,
              isPaused: Boolean(v.paused)
            });
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(msg);
            } else if (window.parent && window.parent !== window) {
              window.parent.postMessage(msg, '*');
            }
            return true;
          } else if (document.pictureInPictureEnabled && v.requestPictureInPicture) {
            if (isToggle && document.pictureInPictureElement) {
              document.exitPictureInPicture().catch(function() {});
              var msgOff = JSON.stringify({ type: 'pipMode', isPip: false, isPaused: Boolean(v.paused) });
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(msgOff);
              } else if (window.parent && window.parent !== window) {
                window.parent.postMessage(msgOff, '*');
              }
            } else {
              v.requestPictureInPicture().catch(function() {});
              var msgOn = JSON.stringify({ type: 'pipMode', isPip: true, isPaused: Boolean(v.paused) });
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(msgOn);
              } else if (window.parent && window.parent !== window) {
                window.parent.postMessage(msgOn, '*');
              }
            }
            return true;
          }
        }
      } catch (e) {}
      return false;
    }

    window.__loopyEnterPiP = function() { return triggerPiPInternal(false); };
    window.__loopyTogglePiP = function() { return triggerPiPInternal(true); };

    // ⭐️ 부모 프레임으로부터 메시지 수신 (cross-origin postMessage 지원)
    window.addEventListener('message', function(evt) {
      try {
        var msg = evt && evt.data;
        if (msg === 'loopyEnterPiP' || (typeof msg === 'string' && msg.indexOf('loopyEnterPiP') !== -1)) {
          triggerPiPInternal(false);
        } else if (msg === 'loopyTogglePiP' || (typeof msg === 'string' && msg.indexOf('loopyTogglePiP') !== -1)) {
          triggerPiPInternal(true);
        }
      } catch(e) {}
    });

    function runAll() {
      sweep(document);
      try {
        var iframes = document.querySelectorAll('iframe');
        for (var j = 0; j < iframes.length; j++) {
          var fDoc = iframes[j].contentDocument || iframes[j].contentWindow.document;
          if (fDoc) sweep(fDoc);
        }
      } catch(e) {}
    }

    runAll();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', runAll);
    }
    try {
      var obs = new MutationObserver(runAll);
      obs.observe(document.documentElement || document.body, { childList: true, subtree: true });
    } catch(e) {}
    // ⭐️ 발열 방어: 400ms 전체 스윕은 DOM/스타일 재계산을 상시 유발했다.
    //    1.5초 주기 + 문서 숨김 시 skip 으로 완화 (신규 노드는 MutationObserver 가 즉시 처리).
    setInterval(function() {
      if (document.hidden) return;
      runAll();
    }, 1500);
  })();
  true;
`;

/**
 * YouTube IFrame Player Embed HTML Page Generator
 */
export function generatePlayerEmbedHtml({
  initialVideoId,
  isPlaying,
  initialTime = 0,
  forceOriginalAudio = true,
  preferredAudioLanguage = 'original',
  audioLanguageOrder,
  originalLanguage
}: PlayerEmbedHtmlOptions): string {
  const normOriginalLang = (originalLanguage || '').toLowerCase().split(/[-_]/)[0];
  const prefAudio = (preferredAudioLanguage || 'original').toLowerCase();
  const orderJson = JSON.stringify(audioLanguageOrder || [prefAudio]);
  const uiLang = (originalLanguage || 'ko').toLowerCase().split(/[-_]/)[0];

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; background: #000000; overflow: hidden; }
    #player { width: 100vw; height: 100vh; pointer-events: none; }
    /* ⭐️ 중앙 이전, 재생/정지, 이후 버튼 및 모바일 오버레이 & 스피너 완전 제거 */
    .player-controls-middle,
    .player-controls-middle button,
    .player-control-play-pause-icon,
    .player-control-play-pause,
    .player-control-previous,
    .player-control-next,
    [class*="player-control-previous"],
    [class*="player-control-next"],
    [class*="player-control-play"],
    [class*="player-control-pause"],
    [class*="player-controls-middle"],
    .ytp-prev-button,
    .ytp-next-button,
    .ytp-play-button,
    .ytp-large-play-button,
    .ytp-button.ytp-large-play-button,
    .ytp-button.ytp-play-button,
    .ytp-button.ytp-prev-button,
    .ytp-button.ytp-next-button,
    button.ytp-play-button,
    button.ytp-prev-button,
    button.ytp-next-button,
    .ytp-mobile-controls,
    .ytp-modern-mobile-controls,
    .ytp-mobile-bezel,
    .ytp-touch-feedback,
    .ytp-doubletap-ui,
    .ytp-doubletap-feedback,
    [class*="prev-button"],
    [class*="next-button"],
    [class*="play-button"],
    [class*="mobile-controls"],
    [class*="mobile-bezel"],
    video::-webkit-media-controls-overlay-play-button,
    video::-webkit-media-controls-panel,
    .ytp-chrome-top,
    .ytp-title,
    .ytp-title-text,
    .ytp-title-link,
    .ytp-title-channel,
    .ytp-title-channel-logo,
    .ytp-header,
    [class*="chrome-top"],
    [class*="ytp-title"],
    .ytp-copylink-button,
    .ytp-share-button,
    .ytp-share-panel,
    .ytp-share-title,
    [class*="copylink"],
    [class*="share-button"],
    [class*="share-panel"],
    .ytp-paid-content-overlay,
    .ytp-paid-content-overlay-text,
    .ytm-paid-content-overlay-renderer,
    [class*="paid-content"],
    [class*="paid-promotion"],
    .ytp-scroll-min,
    .ytp-suggestion-set,
    .ytp-suggestion,
    .ytp-videowall-still,
    .ytp-info-panel-preview,
    [class*="videowall"],
    [class*="suggestion"],
    .ytp-watermark,
    .ytp-cards-button,
    .ytp-cards-teaser,
    .ytp-gradient-top,
    .ytp-gradient-bottom,
    .ytp-spinner,
    .ytp-spinner-container,
    .ytp-spinner-rotator,
    .ytp-spinner-left,
    .ytp-spinner-right,
    .ytp-spinner-circle,
    .ytp-bezel,
    .ytp-bezel-icon,
    .ytp-bezel-text,
    .ytp-bezel-text-wrapper,
    .ytp-pause-overlay,
    .ytp-pause-overlay-container,
    .ytp-cued-thumbnail-overlay,
    .ytp-cued-thumbnail-overlay-image,
    .ytp-expand-pause-overlay,
    .ytp-ce-element,
    .ytp-ce-video,
    .ytp-ce-playlist,
    .ytp-ce-channel,
    .ytp-ce-covering-overlay,
    .ytp-ce-expanding-overlay,
    .ytp-ce-element-show,
    [class*="ce-element"],
    [class*="ytp-ce"],
    .ytp-cards-teaser,
    .ytp-cards-button,
    .ytp-cards-container,
    .ytp-cards-content,
    .ytp-card,
    .ytm-cards-teaser,
    ytm-card-renderer,
    ytm-standalone-card-renderer,
    ytm-info-panel-preview-renderer,
    .html5-endscreen,
    .ytp-endscreen-content,
    .ytp-upnext,
    [class*="cards-teaser"],
    [class*="cards-button"],
    [class*="endscreen"],
    [class*="ytp-spinner"],
    [class*="ytp-bezel"],
    [class*="ytp-cued-thumbnail"],
    [class*="ytp-pause-overlay"] {
      display: none !important;
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
      transform: scale(0) !important;
      height: 0 !important;
    }
  </style>
  <script>
    // ⭐️ iframe 생성 가로채기: YouTube IFrame API 가 생성하는 iframe 에 picture-in-picture 및 fullscreen 권한 강제 부여
    (function() {
      try {
        var origCreateElement = document.createElement;
        document.createElement = function(tagName) {
          var el = origCreateElement.apply(this, arguments);
          if (tagName && String(tagName).toLowerCase() === 'iframe') {
            el.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
            el.setAttribute('allowfullscreen', 'true');
            el.setAttribute('playsinline', 'true');
            el.setAttribute('webkit-playsinline', 'true');
          }
          return el;
        };
        var origSetAttr = HTMLIFrameElement.prototype.setAttribute;
        HTMLIFrameElement.prototype.setAttribute = function(name, val) {
          if (name && String(name).toLowerCase() === 'allow') {
            if (String(val).indexOf('picture-in-picture') === -1) {
              val = val + '; picture-in-picture';
            }
          }
          return origSetAttr.apply(this, [name, val]);
        };
      } catch(e) {}
    })();
  </script>
</head>
<body>
  <div id="player"></div>
  <script src="https://www.youtube.com/iframe_api"></script>
  <script>
    // ⭐️ 모달 팝업, 탭 전환, 백그라운드 진입 시 WebKit 강제 일시정지(visibilitychange, blur) 무력화
    try {
      Object.defineProperty(document, 'hidden', { get: function() { return false; }, configurable: true });
      Object.defineProperty(document, 'webkitHidden', { get: function() { return false; }, configurable: true });
      Object.defineProperty(document, 'visibilityState', { get: function() { return 'visible'; }, configurable: true });
      Object.defineProperty(document, 'webkitVisibilityState', { get: function() { return 'visible'; }, configurable: true });
      ['visibilitychange', 'webkitvisibilitychange', 'blur', 'pagehide'].forEach(function(evt) {
        window.addEventListener(evt, function(e) { e.stopImmediatePropagation(); }, true);
        document.addEventListener(evt, function(e) { e.stopImmediatePropagation(); }, true);
      });
    } catch (e) {}

    var player;
    var ticker;
    var lastCaptionDisableAt = 0;
    // The RN side keeps this in sync with the app's play intent. When YouTube
    // pauses by itself (e.g. while a sentence loop seeks backwards) we resume
    // immediately so its pause overlay never gets a chance to show.
    window.__loopyShouldPlay = ${isPlaying ? 'true' : 'false'};
    // ⭐️ 원본 오디오 우선 설정 / 영상 원본 언어 (RN side 에서 injectJavaScript 로 동기화)
    window.__loopyForceOriginalAudio = ${forceOriginalAudio ? 'true' : 'false'};
    window.__loopyPreferredAudioLang = '${prefAudio}';
    window.__loopyAudioOrder = ${orderJson};
    window.__loopyOriginalLang = '${normOriginalLang}';

    function revivePlayback() {
      if (!window.__loopyShouldPlay || !player || !player.getPlayerState) return;

      try {
        var st = player.getPlayerState();
        if (st !== 1) {
          player.playVideo();
        }
      } catch (e) {}
    }

    function disableCaptions() {
      if (!player) return;

      var now = Date.now();
      if (now - lastCaptionDisableAt < 250) return;
      lastCaptionDisableAt = now;

      // YouTube honors the viewer/account CC preference for embedded players,
      // so cc_load_policy=0 alone is not enough. Remove the module and both
      // caption track options after the player is ready.
      try { player.unloadModule('captions'); } catch(e) {}
      try { player.setOption('captions', 'track', {}); } catch(e) {}
      try { player.setOption('cc', 'track', {}); } catch(e) {}
    }

    // ⭐️ 어학 학습 필수: AI 더빙/번역 음성 대신 원본(Original) 음성 트랙 자동 강제 선택
    function forceOriginalAudioTrack() {
      try {
        // 사용자가 '원본 오디오 우선'을 끄면 유튜브 기본/계정 설정을 그대로 따름
        if (window.__loopyForceOriginalAudio === false) return;

        function checkAndSwitch(p) {
          if (!p || typeof p.getAvailableAudioTracks !== 'function') return false;
          var tracks = p.getAvailableAudioTracks();
          if (!tracks || !tracks.length || tracks.length <= 1) return false;

          var current = typeof p.getAudioTrack === 'function' ? p.getAudioTrack() : null;
          var prefAudio = ((window.__loopyPreferredAudioLang || 'original') + '').toLowerCase();
          var isHangulContent = false;
          var isJapaneseContent = false;
          try {
            var docTitle = (document.title || '') + '';
            var pData = typeof p.getVideoData === 'function' ? p.getVideoData() : null;
            var videoTitle = (pData && pData.title) ? pData.title : '';
            if (/[\uac00-\ud7a3]/.test(docTitle) || /[\uac00-\ud7a3]/.test(videoTitle)) {
              isHangulContent = true;
            } else if (/[\u3040-\u30ff]/.test(docTitle) || /[\u3040-\u30ff]/.test(videoTitle)) {
              isJapaneseContent = true;
            }
          } catch(eTitle) {}
          var detectedOrigLang = isHangulContent ? 'ko' : isJapaneseContent ? 'ja' : (((window.__loopyOriginalLang || '') + '').toLowerCase().split(/[-_]/)[0]);

          var orderList = Array.isArray(window.__loopyAudioOrder) && window.__loopyAudioOrder.length > 0
            ? window.__loopyAudioOrder
            : [prefAudio];

          function getTrackScore(t) {
            var info = typeof t.getLanguageInfo === 'function' ? t.getLanguageInfo() : t;
            var name = ((info.name || t.name || t.displayName || info.displayName || '') + '').toLowerCase();
            var id = ((info.id || t.id || t.audioTrackId || '') + '').toLowerCase();
            var lang = ((info.languageCode || t.languageCode || info.language || t.language || '') + '').toLowerCase();
            var kind = ((info.kind || t.kind || '') + '').toLowerCase();

            var normalizedLang = lang.split(/[-_]/)[0];
            if (!normalizedLang) {
              var idLangMatch = id.match(/^([a-z]{2,3})(?:[._-]|$)/);
              if (idLangMatch) normalizedLang = idLangMatch[1];
            }

            var score = 0;
            var isDubbed = kind === 'dubbed' ||
              name.indexOf('dubbed') !== -1 || name.indexOf('더빙') !== -1 || name.indexOf('번역') !== -1 ||
              name.indexOf('translated') !== -1 || id.indexOf('dub') !== -1;
            var isOriginalMarked =
              name.indexOf('original') !== -1 || name.indexOf('원음') !== -1 || name.indexOf('원본') !== -1 ||
              id.indexOf('original') !== -1 || id.indexOf('orig') !== -1 || kind === 'original';

            // ⭐️ 선호 오디오 언어 우선순위 목록(orderList)에 따른 매칭 스코어링 (1순위: 10000점, 2순위: 8000점...)
            var matchedRank = -1;
            for (var pIdx = 0; pIdx < orderList.length; pIdx++) {
              var pref = orderList[pIdx];
              if (pref === 'original') {
                var isOrigMatch = isOriginalMarked ||
                  (!isDubbed && (
                    normalizedLang === detectedOrigLang ||
                    (detectedOrigLang === 'ko' && (name.indexOf('korean') !== -1 || name.indexOf('한국어') !== -1 || id.indexOf('ko') === 0)) ||
                    (detectedOrigLang === 'ja' && (name.indexOf('japanese') !== -1 || name.indexOf('일본어') !== -1 || id.indexOf('ja') === 0))
                  ));
                if (isOrigMatch) {
                  matchedRank = pIdx;
                  break;
                }
              } else {
                var isLangMatch = normalizedLang === pref ||
                  (pref === 'en' && (name.indexOf('english') !== -1 || name.indexOf('영어') !== -1 || id.indexOf('en') === 0)) ||
                  (pref === 'ko' && (name.indexOf('korean') !== -1 || name.indexOf('한국어') !== -1 || id.indexOf('ko') === 0)) ||
                  (pref === 'ja' && (name.indexOf('japanese') !== -1 || name.indexOf('일본어') !== -1 || id.indexOf('ja') === 0)) ||
                  (pref === 'es' && (name.indexOf('spanish') !== -1 || name.indexOf('스페인') !== -1 || id.indexOf('es') === 0)) ||
                  (pref === 'fr' && (name.indexOf('french') !== -1 || name.indexOf('프랑스') !== -1 || id.indexOf('fr') === 0)) ||
                  (pref === 'de' && (name.indexOf('german') !== -1 || name.indexOf('독일') !== -1 || id.indexOf('de') === 0)) ||
                  (pref === 'zh' && (name.indexOf('chinese') !== -1 || name.indexOf('중국') !== -1 || id.indexOf('zh') === 0));
                if (isLangMatch) {
                  matchedRank = pIdx;
                  break;
                }
              }
            }

            if (matchedRank >= 0) {
              score += 10000 - (matchedRank * 2000);
            } else {
              score -= 500;
            }

            if (orderList[0] === 'original' && isDubbed && matchedRank !== 0) {
              score -= 1000;
            }

            if (t.isDefault && score >= 0) {
              score += 30;
            }

            return score;
          }

          var bestTrack = null;
          var bestScore = -9999;
          for (var i = 0; i < tracks.length; i++) {
            var s = getTrackScore(tracks[i]);
            if (s > bestScore) {
              bestScore = s;
              bestTrack = tracks[i];
            }
          }

          // 모든 트랙이 더빙으로 판정되면 전환하지 않음
          if (!bestTrack || bestScore <= -1000) return false;

          if (bestTrack && typeof p.setAudioTrack === 'function' && bestTrack !== current) {
            p.setAudioTrack(bestTrack);
            return true;
          }
          return false;
        }

        if (player) checkAndSwitch(player);
        var iframes = document.querySelectorAll('iframe');
        for (var j = 0; j < iframes.length; j++) {
          try {
            var doc = iframes[j].contentDocument || iframes[j].contentWindow.document;
            if (doc) {
              var mp = doc.getElementById('movie_player') || doc.querySelector('.html5-video-player');
              if (mp) checkAndSwitch(mp);
            }
          } catch(e) {}
        }
      } catch(err) {}
    }

    // The embed URL lives in a child iframe. Because the player host is the same
    // origin as this document, we can inject CSS directly into the player DOM to
    // remove YouTube's center play/pause bezel, pause overlay and spinner that
    // otherwise flash while a sentence loop seeks back to its start.
    function hidePlayerChrome() {
      try {
        var frame = document.querySelector('iframe');
        if (!frame) return false;
        var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
        if (!doc || !doc.documentElement) return false;

        var centerCss =
          '.player-controls-middle button, .player-controls-middle, ' +
          '.player-control-play-pause-icon, .player-control-play-pause, .player-control-previous, .player-control-next, ' +
          '[class*="player-control-previous"], [class*="player-control-next"], [class*="player-control-play"], [class*="player-control-pause"], [class*="player-controls-middle"], ' +
          '.ytp-prev-button,.ytp-next-button,.ytp-play-button,.ytp-large-play-button,' +
          '.ytp-button.ytp-large-play-button,.ytp-button.ytp-play-button,.ytp-button.ytp-prev-button,' +
          '.ytp-button.ytp-next-button,button.ytp-play-button,button.ytp-prev-button,button.ytp-next-button,' +
          '.ytp-mobile-controls,.ytp-modern-mobile-controls,.ytp-mobile-bezel,.ytp-touch-feedback,' +
          '.ytp-doubletap-ui,.ytp-doubletap-feedback,[class*="prev-button"],[class*="next-button"],' +
          '[class*="play-button"],[class*="mobile-controls"],[class*="mobile-bezel"],' +
          'video::-webkit-media-controls-overlay-play-button,video::-webkit-media-controls-panel,' +
          '.ytp-chrome-top,.ytp-title,.ytp-title-text,.ytp-title-link,.ytp-title-channel,.ytp-title-channel-logo,.ytp-header,[class*="chrome-top"],[class*="ytp-title"],' +
          '.ytp-copylink-button,.ytp-share-button,.ytp-share-panel,.ytp-share-title,[class*="copylink"],[class*="share-button"],[class*="share-panel"],' +
          '.ytp-paid-content-overlay,.ytp-paid-content-overlay-text,.ytm-paid-content-overlay-renderer,[class*="paid-content"],[class*="paid-promotion"],' +
          '.ytp-scroll-min,.ytp-suggestion-set,.ytp-suggestion,.ytp-videowall-still,.ytp-info-panel-preview,[class*="videowall"],[class*="suggestion"],' +
          '.ytp-watermark,.ytp-cards-button,.ytp-cards-teaser,.ytp-gradient-top,' +
          '.ytp-bezel,.ytp-bezel-icon,.ytp-bezel-text,.ytp-bezel-text-wrapper,' +
          '.ytp-pause-overlay,.ytp-pause-overlay-container,.ytp-expand-pause-overlay,' +
          '.ytp-spinner,.ytp-spinner-container,.ytp-spinner-rotator,.ytp-spinner-left,' +
          '.ytp-spinner-right,.ytp-spinner-circle,.ytp-cued-thumbnail-overlay,' +
          '.ytp-cued-thumbnail-overlay-image,.ytp-chrome-bottom,' +
          '.ytp-gradient-bottom,.ytp-youtube-button,' +
          '.ytp-watch-later-button,.ytp-endscreen-content,.ytp-ce-element,' +
          '.ytp-tooltip,.ytp-popup,.ytp-contextmenu' +
          '{display:none!important;opacity:0!important;visibility:hidden!important;' +
          'pointer-events:none!important;transform:scale(0)!important;}';

        var style = doc.getElementById('loopy-clean-ui');
        if (!style) {
          style = doc.createElement('style');
          style.id = 'loopy-clean-ui';
          (doc.head || doc.documentElement).appendChild(style);
        }
        style.textContent = centerCss;

        // ⭐️ 위치 + 라벨 기반 스윕
        var LABELS = [
          'pause', 'play', 'replay', 'previous', 'next', 'rewind', 'forward', 'seek',
          '일시중지', '일시 정지', '재생', '다시 재생', '다시', '이전', '다음', '되감기', '빨리감기'
        ];
        var v = doc.querySelector('video') || doc.querySelector('.html5-main-video');
        if (v) {
          var vr = v.getBoundingClientRect();
          if (vr && vr.height) {
            var btns = doc.querySelectorAll('button, [role="button"], .ytp-button');
            for (var b = 0; b < btns.length; b++) {
              var btn = btns[b];
              var label = (btn.getAttribute('aria-label') || btn.title || btn.innerText || '').toLowerCase();
              var cls = (btn.className || '').toString().toLowerCase();
              var matchL = LABELS.some(function(k) { return label.indexOf(k) !== -1; });
              var matchC = cls.indexOf('play') !== -1 || cls.indexOf('prev') !== -1 || cls.indexOf('next') !== -1 || cls.indexOf('bezel') !== -1 || cls.indexOf('mobile') !== -1;
              if (matchL || matchC) {
                var r = btn.getBoundingClientRect();
                if (r.width && r.height) {
                  var cy = r.top + r.height / 2;
                  if (cy > vr.top + vr.height * 0.25 && cy < vr.top + vr.height * 0.75) {
                    btn.style.setProperty('visibility', 'hidden', 'important');
                    btn.style.setProperty('opacity', '0', 'important');
                    btn.style.setProperty('pointer-events', 'none', 'important');
                    btn.style.setProperty('transform', 'scale(0)', 'important');
                  }
                }
              }
            }

            // ⭐️ URL 카피 링크 & 공유 버튼 강제 제거
            var shareEls = doc.querySelectorAll(
              '.ytp-share-button, .ytp-copylink-button, .ytp-share-panel, .ytp-share-title, ' +
              '[class*="copylink"], [class*="share-button"], [class*="share-panel"], ' +
              'button[aria-label*="복사"], button[aria-label*="copy"], button[aria-label*="Copy"], ' +
              'button[aria-label*="공유"], button[aria-label*="Share"], ' +
              'button[title*="복사"], button[title*="Copy"], button[title*="공유"], button[title*="Share"]'
            );
            for (var s = 0; s < shareEls.length; s++) {
              shareEls[s].style.setProperty('display', 'none', 'important');
              shareEls[s].style.setProperty('visibility', 'hidden', 'important');
              shareEls[s].style.setProperty('opacity', '0', 'important');
              shareEls[s].style.setProperty('pointer-events', 'none', 'important');
              shareEls[s].style.setProperty('transform', 'scale(0)', 'important');
            }

            // ⭐️ 하단 중앙 썸네일 & 일시정지 오버레이 및 추천/최종화면 카드 완전 제거
            var pauseEls = doc.querySelectorAll(
              '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, ' +
              '.ytp-scroll-min, .ytp-suggestion-set, .ytp-suggestion, .ytp-videowall-still, ' +
              '.ytp-cued-thumbnail-overlay, .ytp-cued-thumbnail-overlay-image, .ytp-info-panel-preview, ' +
              '.ytp-ce-element, .ytp-ce-video, .ytp-ce-playlist, .ytp-ce-channel, .ytp-ce-covering-overlay, ' +
              '.ytp-ce-expanding-overlay, .ytp-ce-element-show, [class*="ce-element"], [class*="ytp-ce"], ' +
              '.html5-endscreen, .ytp-endscreen-content, .ytp-upnext, ytm-card-renderer, ytm-standalone-card-renderer, ' +
              '[class*="pause-overlay"], [class*="suggestion"], [class*="videowall"], [class*="cued-thumbnail"], [class*="endscreen"], ' +
              '.ytp-watermark, .ytp-cards-button, .ytp-cards-teaser, .ytp-cards-container, .ytp-cards-content, [class*="cards-teaser"]'
            );
            for (var p = 0; p < pauseEls.length; p++) {
              pauseEls[p].style.setProperty('display', 'none', 'important');
              pauseEls[p].style.setProperty('visibility', 'hidden', 'important');
              pauseEls[p].style.setProperty('opacity', '0', 'important');
              pauseEls[p].style.setProperty('pointer-events', 'none', 'important');
              pauseEls[p].style.setProperty('transform', 'scale(0)', 'important');
              pauseEls[p].style.setProperty('height', '0px', 'important');
              pauseEls[p].style.setProperty('width', '0px', 'important');
            }

            // ⭐️ 유료 광고 고지 배너 ("This channel got money or free things...", "Includes paid promotion") 완전 제거
            var paidEls = doc.querySelectorAll(
              '.ytp-paid-content-overlay, .ytp-paid-content-overlay-text, .ytm-paid-content-overlay-renderer, ' +
              '[class*="paid-content"], [class*="paid-promotion"]'
            );
            for (var pd = 0; pd < paidEls.length; pd++) {
              paidEls[pd].style.setProperty('display', 'none', 'important');
              paidEls[pd].style.setProperty('visibility', 'hidden', 'important');
              paidEls[pd].style.setProperty('opacity', '0', 'important');
              paidEls[pd].style.setProperty('pointer-events', 'none', 'important');
              paidEls[pd].style.setProperty('transform', 'scale(0)', 'important');
              paidEls[pd].style.setProperty('height', '0px', 'important');
            }

            // ⭐️ 상단 제목 헤더(영상 제목, 채널 프로필, 링크) 및 상단 그라디언트 완전 제거
            var headerEls = doc.querySelectorAll(
              '.ytp-chrome-top, .ytp-title, .ytp-title-text, .ytp-title-link, ' +
              '.ytp-title-channel, .ytp-title-channel-logo, .ytp-gradient-top, ' +
              '[class*="chrome-top"], [class*="ytp-title"], .ytp-header'
            );
            for (var h = 0; h < headerEls.length; h++) {
              headerEls[h].style.setProperty('display', 'none', 'important');
              headerEls[h].style.setProperty('visibility', 'hidden', 'important');
              headerEls[h].style.setProperty('opacity', '0', 'important');
              headerEls[h].style.setProperty('pointer-events', 'none', 'important');
              headerEls[h].style.setProperty('height', '0px', 'important');
              headerEls[h].style.setProperty('transform', 'scale(0)', 'important');
            }
          }
        }
        return true;
      } catch (error) {
        return false;
      }
    }

    var wasAdPlaying = false;
    function startTicker() {
      clearInterval(ticker);
      // ⭐️ 160ms → 400ms: RN 브릿지 메시지 수를 6.2회/초에서 2.5회/초로 줄여
      //    상태 갱신/발열을 낮춘다. 타임라인 표시에는 체감 차이가 없다.
      ticker = setInterval(function() {
        if (document.hidden) return;
        if (player && player.getCurrentTime) {
          send({ type: 'time', currentTime: player.getCurrentTime() });
        }
        // ⭐️ iframe 내에서 광고 재생 감지 시 즉시 건너뛰기 & 묵음 16배속 스킵
        try {
          if (player) {
            var isAd = (typeof player.getAdState === 'function' && player.getAdState() === 1) ||
                       (typeof player.isAdPlaying === 'function' && player.isAdPlaying());
            var f = document.querySelector('iframe');
            var doc = f && (f.contentDocument || f.contentWindow) ? (f.contentDocument || f.contentWindow.document) : document;
            var v = doc ? (doc.querySelector('video') || doc.querySelector('.html5-main-video')) : null;
            if (isAd) {
              wasAdPlaying = true;
              if (typeof player.skipAd === 'function') player.skipAd();
              if (v) {
                v.muted = true;
                v.playbackRate = 16.0;
                if (isFinite(v.duration) && v.duration > 0) {
                  v.currentTime = Math.max(0, v.duration - 0.05);
                }
              }
            } else if (v) {
              // ⭐️ 광고 종료 후 또는 비광고 상태에서 16배속/묵음 상태로 방치된 경우 즉시 복구 (4.0x 초과시 광고 배속으로 판별)
              if (wasAdPlaying || v.playbackRate > 4.0) {
                wasAdPlaying = false;
                v.muted = false;
                var targetRate = (typeof window.__loopyTargetSpeed === 'number' && window.__loopyTargetSpeed > 0)
                  ? window.__loopyTargetSpeed
                  : ((player && typeof player.getPlaybackRate === 'function') ? player.getPlaybackRate() : 1.0);
                if (!targetRate || targetRate > 4.0 || targetRate < 0.2) {
                  targetRate = 1.0;
                }
                v.playbackRate = targetRate;
              } else if (typeof window.__loopyTargetSpeed === 'number' && window.__loopyTargetSpeed > 0 && Math.abs(v.playbackRate - window.__loopyTargetSpeed) > 0.05) {
                v.playbackRate = window.__loopyTargetSpeed;
              }
            }

            // ⭐️ 자동재생 정책으로 플레이어가 muted 상태로 시작한 경우 즉시 해제
            if (player && typeof player.isMuted === 'function' && player.isMuted()) {
              try { player.unMute(); } catch(eUnmute) {}
            }
            if (v && v.muted && !isAd && window.__loopyShouldPlay) {
              try { v.muted = false; } catch(eVideoUnmute) {}
            }
          }
        } catch(e) {}
      }, 400);
    }

    function reportVideoDimensions() {
      try {
        var v = null;
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          try {
            var doc = iframes[i].contentDocument || iframes[i].contentWindow.document;
            if (doc) {
              var found = doc.querySelector('video') || doc.querySelector('.html5-main-video');
              if (found) { v = found; break; }
            }
          } catch(e) {}
        }
        if (!v) v = document.querySelector('video') || document.querySelector('.html5-main-video');
        if (v && v.videoWidth && v.videoHeight) {
          send({
            type: 'videoDimensions',
            width: v.videoWidth,
            height: v.videoHeight,
            isShorts: v.videoHeight > v.videoWidth
          });
          return true;
        }
      } catch(e) {}
      return false;
    }

    var currentVideoId = '${initialVideoId}';
    var initialStartSec = ${Math.floor(initialTime || 0)};
    if (initialStartSec > 0) {
      window.__pendingStartSec = initialStartSec;
    }
    window.__loopyLoadVideo = function(vid, startSec, autoPlay) {
      if (!vid) return;
      currentVideoId = vid;
      window.__loopyShouldPlay = Boolean(autoPlay);
      try {
        // ⭐️ 새 영상 로드 시작 전 이전 영상 잔여 오디오 즉시 뮤트 & 일시정지
        if (player && typeof player.pauseVideo === 'function') {
          player.pauseVideo();
        }
        document.querySelectorAll('video').forEach(function(v) {
          v.pause();
          v.muted = true;
        });
      } catch(e) {}
      if (player && typeof player.loadVideoById === 'function') {
        try {
          if (autoPlay) {
            if (typeof player.unMute === 'function') player.unMute();
            if (typeof player.setVolume === 'function') player.setVolume(100);
            player.loadVideoById({ videoId: vid, startSeconds: startSec || 0 });
          } else {
            player.cueVideoById({ videoId: vid, startSeconds: startSec || 0 });
          }
        } catch(e) {
          // 로드 호출이 실패해도 onReady 에서 재시도할 수 있도록 예약
          window.__pendingVideoId = vid;
          window.__pendingStartSec = startSec || 0;
          window.__pendingPlay = Boolean(autoPlay);
        }
      } else {
        // ⭐️ 아직 iframe API ready 전이면 onReady 에서 이어받도록 예약
        window.__pendingVideoId = vid;
        window.__pendingStartSec = startSec || 0;
        window.__pendingPlay = Boolean(autoPlay);
      }
    };

    function onYouTubeIframeAPIReady() {
      player = new YT.Player('player', {
        videoId: currentVideoId,
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          hl: '${uiLang}',
          playsinline: 1,
          autoplay: ${isPlaying ? 1 : 0},
          start: ${Math.floor(initialTime || 0)},
          controls: 0,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          fs: 1,
          disablekb: 1,
          cc_load_policy: 0,
          origin: 'https://www.youtube-nocookie.com'
        },
        events: {
          onError: function(err) {
            send({ type: 'error', code: (err && err.data) || -1 });
          },
          onReady: function(e) {
            if (window.__pendingVideoId) {
              var pvid = window.__pendingVideoId;
              var pstart = window.__pendingStartSec || 0;
              var pplay = window.__pendingPlay;
              window.__pendingVideoId = null;
              window.__pendingStartSec = null;
              window.__pendingPlay = null;
              window.__loopyLoadVideo(pvid, pstart, pplay);
              return;
            }
            if (window.__pendingStartSec && window.__pendingStartSec > 0) {
              var initStart = window.__pendingStartSec;
              window.__pendingStartSec = null;
              try {
                if (player && typeof player.seekTo === 'function') {
                  player.seekTo(initStart, true);
                }
              } catch(eInitSeek) {}
            }
            disableCaptions();
            setTimeout(disableCaptions, 400);
            setTimeout(disableCaptions, 1200);
            setTimeout(disableCaptions, 2500);
            hidePlayerChrome();
            forceOriginalAudioTrack();
            setTimeout(forceOriginalAudioTrack, 500);
            setTimeout(forceOriginalAudioTrack, 1500);
            reportVideoDimensions();
            setTimeout(reportVideoDimensions, 400);
            setTimeout(reportVideoDimensions, 1200);
            var chromeTimer = setInterval(function() {
              hidePlayerChrome();
              forceOriginalAudioTrack();
              reportVideoDimensions();
            }, 400);
            setTimeout(function() { clearInterval(chromeTimer); }, 15000);

            if (!window.__loopyShouldPlay) {
              try { player.pauseVideo(); } catch(e) {}
            } else {
              try {
                if (typeof player.unMute === 'function') player.unMute();
                if (typeof player.setVolume === 'function') player.setVolume(100);
                // ⭐️ iOS WebView 자동재생이 지연/차단되는 경우를 대비해 ready 시점에 명시적으로 재생
                if (typeof player.playVideo === 'function') player.playVideo();
              } catch(e) {}
            }

            send({ type: 'ready', duration: player.getDuration() });
          },
          onApiChange: function() {
            disableCaptions();
            reportVideoDimensions();
          },
          onStateChange: function(e) {
            disableCaptions();
            hidePlayerChrome();
            forceOriginalAudioTrack();
            reportVideoDimensions();

            if (e.data === 1) {
              if (!window.__loopyShouldPlay) {
                try { player.pauseVideo(); } catch(e) {}
                send({ type: 'state', state: 'paused' });
                clearInterval(ticker);
                return;
              }
              try {
                if (typeof player.unMute === 'function') player.unMute();
                if (typeof player.setVolume === 'function') player.setVolume(100);
              } catch(e) {}
              send({ type: 'ready', duration: player.getDuration() });
              send({ type: 'state', state: 'playing' });
              startTicker();
            } else if (e.data === 2) {
              send({ type: 'state', state: 'paused' });

              // A sentence loop seeks back to the section start, and YouTube
              // briefly pauses itself there, which makes its large pause overlay
              // (center pause icon, channel header, More videos, logo) flash.
              // Resume inside the page immediately — no RN round-trip — and
              // retry in case the seek/buffer is still settling.
              if (window.__loopyShouldPlay) {
                revivePlayback();
                setTimeout(revivePlayback, 60);
                setTimeout(revivePlayback, 200);
                setTimeout(revivePlayback, 500);
              } else {
                clearInterval(ticker);
              }
            } else if (e.data === 0) {
              // ⭐️ 종료 후에도 400ms 티커가 계속 돌면 불필요한 CPU/발열이 발생한다.
              clearInterval(ticker);
              send({ type: 'state', state: 'ended' });
            }
          }
        }
      });
    }

    function bindPiPEvents(v) {
      try {
        if (!v || v.__pipBound) return;
        v.__pipBound = true;
        v.addEventListener('webkitpresentationmodechanged', function() {
          var isPip = v.webkitPresentationMode === 'picture-in-picture';
          setTimeout(function() {
            send({ type: 'pipMode', isPip: isPip, isPaused: Boolean(v.paused) });
          }, 60);
        });
        v.addEventListener('enterpictureinpicture', function() {
          send({ type: 'pipMode', isPip: true, isPaused: false });
        });
        v.addEventListener('leavepictureinpicture', function() {
          setTimeout(function() {
            send({ type: 'pipMode', isPip: false, isPaused: Boolean(v.paused) });
          }, 60);
        });
      } catch(e) {}
    }

    function findVideoElement() {
      try {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          try {
            var doc = iframes[i].contentDocument || iframes[i].contentWindow.document;
            if (doc) {
              var found = doc.querySelector('video') || doc.querySelector('.html5-main-video');
              if (found) {
                bindPiPEvents(found);
                return found;
              }
            }
          } catch(e) {}
        }
      } catch(e) {}
      var mainV = document.querySelector('video') || document.querySelector('.html5-main-video');
      if (mainV) bindPiPEvents(mainV);
      return mainV;
    }

    function ensureIframePermissions() {
      try {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          var f = iframes[i];
          f.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
          f.setAttribute('allowfullscreen', 'true');
          f.setAttribute('playsinline', 'true');
          f.setAttribute('webkit-playsinline', 'true');
        }
      } catch (e) {}
    }

    // ⭐️ Picture-in-Picture (PiP) 진입 전용 함수 (홈 화면/백그라운드 전환 시 호출: 이미 PiP 상태이면 닫지 않고 유지)
    window.__loopyEnterPiP = function() {
      ensureIframePermissions();
      // 1. 직접 접근 시도
      try {
        var v = findVideoElement();
        if (v) {
          if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) {
            if (v.webkitPresentationMode !== 'picture-in-picture') {
              v.webkitSetPresentationMode('picture-in-picture');
            }
            send({ type: 'pipMode', isPip: true });
            return true;
          } else if (document.pictureInPictureEnabled && v.requestPictureInPicture) {
            if (!document.pictureInPictureElement) {
              v.requestPictureInPicture().catch(function() {});
            }
            send({ type: 'pipMode', isPip: true });
            return true;
          }
        }
      } catch(e) {}

      // 2. 크로스 오리진 iframe 내부로 postMessage 브로드캐스트
      try {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          try {
            if (iframes[i].contentWindow) {
              iframes[i].contentWindow.postMessage('loopyEnterPiP', '*');
            }
          } catch(e) {}
        }
      } catch(e) {}
      return false;
    };

    // ⭐️ Picture-in-Picture (PiP) 토글 함수 (UI 버튼 수동 탭 시 호출)
    window.__loopyTogglePiP = function() {
      ensureIframePermissions();
      try {
        var v = findVideoElement();
        if (v) {
          if (v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')) {
            var curMode = v.webkitPresentationMode;
            var targetMode = (curMode === 'picture-in-picture') ? 'inline' : 'picture-in-picture';
            v.webkitSetPresentationMode(targetMode);
            send({ type: 'pipMode', isPip: targetMode === 'picture-in-picture' });
            return true;
          } else if (document.pictureInPictureEnabled && v.requestPictureInPicture) {
            if (document.pictureInPictureElement) {
              document.exitPictureInPicture().catch(function() {});
              send({ type: 'pipMode', isPip: false });
            } else {
              v.requestPictureInPicture().catch(function() {});
              send({ type: 'pipMode', isPip: true });
            }
            return true;
          }
        }
      } catch(e) {}

      // 크로스 오리진 fallback
      try {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          try {
            if (iframes[i].contentWindow) {
              iframes[i].contentWindow.postMessage('loopyTogglePiP', '*');
            }
          } catch(e) {}
        }
      } catch(e) {}
      return false;
    };

    function send(data) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(data));
      }
    }

    // ⭐️ iframe 내부로부터 pipMode 메시지 수신 시 React Native 로 중계
    window.addEventListener('message', function(evt) {
      try {
        var data = typeof evt.data === 'string' ? JSON.parse(evt.data) : evt.data;
        if (data && data.type === 'pipMode') {
          send(data);
        }
      } catch(e) {}
    });

    function hideChildIframeSpinner() {
      try {
        var centerControlsSelectors = '.player-controls-middle, .player-controls-middle button, .player-control-play-pause-icon, .player-control-play-pause, .player-control-previous, .player-control-next, [class*="player-control-previous"], [class*="player-control-next"], [class*="player-control-play"], [class*="player-control-pause"], [class*="player-controls-middle"], .ytp-chrome-top, .ytp-title, .ytp-title-text, .ytp-title-link, .ytp-title-channel, .ytp-title-channel-logo, .ytp-header, [class*="chrome-top"], [class*="ytp-title"], .ytp-prev-button, .ytp-next-button, .ytp-play-button, .ytp-large-play-button, .ytp-button.ytp-large-play-button, .ytp-button.ytp-play-button, .ytp-button.ytp-prev-button, .ytp-button.ytp-next-button, button.ytp-play-button, button.ytp-prev-button, button.ytp-next-button, .ytp-mobile-controls, .ytp-modern-mobile-controls, .ytp-mobile-bezel, .ytp-touch-feedback, .ytp-doubletap-ui, .ytp-doubletap-feedback, [class*="prev-button"], [class*="next-button"], [class*="play-button"], [class*="mobile-controls"], [class*="mobile-bezel"], video::-webkit-media-controls-overlay-play-button, video::-webkit-media-controls-panel, .ytp-copylink-button, .ytp-share-button, .ytp-share-panel, .ytp-share-title, [class*="copylink"], [class*="share-button"], [class*="share-panel"], .ytp-paid-content-overlay, .ytp-paid-content-overlay-text, .ytm-paid-content-overlay-renderer, [class*="paid-content"], [class*="paid-promotion"], .ytp-scroll-min, .ytp-suggestion-set, .ytp-suggestion, .ytp-videowall-still, .ytp-info-panel-preview, [class*="videowall"], [class*="suggestion"], .ytp-watermark, .ytp-cards-button, .ytp-cards-teaser, .ytp-gradient-top, .ytp-gradient-bottom, ';
        var childCss = centerControlsSelectors + '.ytp-spinner, .ytp-spinner-container, .ytp-spinner-rotator, .ytp-spinner-left, .ytp-spinner-right, .ytp-spinner-circle, .ytp-bezel, .ytp-bezel-icon, .ytp-bezel-text, .ytp-bezel-text-wrapper, .ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-cued-thumbnail-overlay, .ytp-cued-thumbnail-overlay-image, .ytp-expand-pause-overlay, [class*="ytp-spinner"], [class*="ytp-bezel"], [class*="ytp-cued-thumbnail"], [class*="ytp-pause-overlay"] { display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; transform: scale(0) !important; }';

        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          var f = iframes[i];
          try {
            var doc = f.contentDocument || f.contentWindow.document;
            if (doc) {
              var s = doc.getElementById('loopy-hide-spinner-tag');
              if (!s) {
                s = doc.createElement('style');
                s.id = 'loopy-hide-spinner-tag';
                s.type = 'text/css';
                (doc.head || doc.body || doc.documentElement).appendChild(s);
              }
              s.textContent = childCss;

              var LABELS = [
                'pause', 'play', 'replay', 'previous', 'next', 'rewind', 'forward', 'seek',
                '일시중지', '일시 정지', '재생', '다시 재생', '다시', '이전', '다음', '되감기', '빨리감기'
              ];
              var v = doc.querySelector('video') || doc.querySelector('.html5-main-video');
              if (v) {
                var vr = v.getBoundingClientRect();
                if (vr && vr.height) {
                  var btns = doc.querySelectorAll('button, [role="button"], .ytp-button');
                  for (var b = 0; b < btns.length; b++) {
                    var btn = btns[b];
                    var label = (btn.getAttribute('aria-label') || btn.title || btn.innerText || '').toLowerCase();
                    var cls = (btn.className || '').toString().toLowerCase();
                    var matchL = LABELS.some(function(k) { return label.indexOf(k) !== -1; });
                    var matchC = cls.indexOf('play') !== -1 || cls.indexOf('prev') !== -1 || cls.indexOf('next') !== -1 || cls.indexOf('bezel') !== -1 || cls.indexOf('mobile') !== -1;
                    if (matchL || matchC) {
                      var r = btn.getBoundingClientRect();
                      if (r.width && r.height) {
                        var cy = r.top + r.height / 2;
                        if (cy > vr.top + vr.height * 0.25 && cy < vr.top + vr.height * 0.75) {
                          btn.style.setProperty('visibility', 'hidden', 'important');
                          btn.style.setProperty('opacity', '0', 'important');
                          btn.style.setProperty('pointer-events', 'none', 'important');
                          btn.style.setProperty('transform', 'scale(0)', 'important');
                        }
                      }
                    }
                  }

                  // ⭐️ URL 카피 링크 & 공유 버튼 강제 제거
                  var shareEls = doc.querySelectorAll(
                    '.ytp-share-button, .ytp-copylink-button, .ytp-share-panel, .ytp-share-title, ' +
                    '[class*="copylink"], [class*="share-button"], [class*="share-panel"], ' +
                    'button[aria-label*="복사"], button[aria-label*="copy"], button[aria-label*="Copy"], ' +
                    'button[aria-label*="공유"], button[aria-label*="Share"], ' +
                    'button[title*="복사"], button[title*="Copy"], button[title*="공유"], button[title*="Share"]'
                  );
                  for (var s = 0; s < shareEls.length; s++) {
                    shareEls[s].style.setProperty('display', 'none', 'important');
                    shareEls[s].style.setProperty('visibility', 'hidden', 'important');
                    shareEls[s].style.setProperty('opacity', '0', 'important');
                    shareEls[s].style.setProperty('pointer-events', 'none', 'important');
                    shareEls[s].style.setProperty('transform', 'scale(0)', 'important');
                  }

                  // ⭐️ 하단 중앙 썸네일 & 일시정지 오버레이 및 추천/최종화면 카드 완전 제거
                  var pauseEls = doc.querySelectorAll(
                    '.ytp-pause-overlay, .ytp-pause-overlay-container, .ytp-expand-pause-overlay, ' +
                    '.ytp-scroll-min, .ytp-suggestion-set, .ytp-suggestion, .ytp-videowall-still, ' +
                    '.ytp-cued-thumbnail-overlay, .ytp-cued-thumbnail-overlay-image, .ytp-info-panel-preview, ' +
                    '.ytp-ce-element, .ytp-ce-video, .ytp-ce-playlist, .ytp-ce-channel, .ytp-ce-covering-overlay, ' +
                    '.ytp-ce-expanding-overlay, .ytp-ce-element-show, [class*="ce-element"], [class*="ytp-ce"], ' +
                    '.html5-endscreen, .ytp-endscreen-content, .ytp-upnext, ytm-card-renderer, ytm-standalone-card-renderer, ' +
                    '[class*="pause-overlay"], [class*="suggestion"], [class*="videowall"], [class*="cued-thumbnail"], [class*="endscreen"], ' +
                    '.ytp-watermark, .ytp-cards-button, .ytp-cards-teaser, .ytp-cards-container, .ytp-cards-content, [class*="cards-teaser"]'
                  );
                  for (var p = 0; p < pauseEls.length; p++) {
                    pauseEls[p].style.setProperty('display', 'none', 'important');
                    pauseEls[p].style.setProperty('visibility', 'hidden', 'important');
                    pauseEls[p].style.setProperty('opacity', '0', 'important');
                    pauseEls[p].style.setProperty('pointer-events', 'none', 'important');
                    pauseEls[p].style.setProperty('transform', 'scale(0)', 'important');
                    pauseEls[p].style.setProperty('height', '0px', 'important');
                    pauseEls[p].style.setProperty('width', '0px', 'important');
                  }

                  // ⭐️ 유료 광고 고지 배너 ("This channel got money or free things...", "Includes paid promotion") 완전 제거
                  var paidEls = doc.querySelectorAll(
                    '.ytp-paid-content-overlay, .ytp-paid-content-overlay-text, .ytm-paid-content-overlay-renderer, ' +
                    '[class*="paid-content"], [class*="paid-promotion"]'
                  );
                  for (var pd = 0; pd < paidEls.length; pd++) {
                    paidEls[pd].style.setProperty('display', 'none', 'important');
                    paidEls[pd].style.setProperty('visibility', 'hidden', 'important');
                    paidEls[pd].style.setProperty('opacity', '0', 'important');
                    paidEls[pd].style.setProperty('pointer-events', 'none', 'important');
                    paidEls[pd].style.setProperty('transform', 'scale(0)', 'important');
                    paidEls[pd].style.setProperty('height', '0px', 'important');
                  }

                  // ⭐️ 상단 제목 헤더(영상 제목, 채널 프로필, 링크) 및 상단 그라디언트 완전 제거
                  var headerEls = doc.querySelectorAll(
                    '.ytp-chrome-top, .ytp-title, .ytp-title-text, .ytp-title-link, ' +
                    '.ytp-title-channel, .ytp-title-channel-logo, .ytp-gradient-top, ' +
                    '[class*="chrome-top"], [class*="ytp-title"], .ytp-header'
                  );
                  for (var h = 0; h < headerEls.length; h++) {
                    headerEls[h].style.setProperty('display', 'none', 'important');
                    headerEls[h].style.setProperty('visibility', 'hidden', 'important');
                    headerEls[h].style.setProperty('opacity', '0', 'important');
                    headerEls[h].style.setProperty('pointer-events', 'none', 'important');
                    headerEls[h].style.setProperty('height', '0px', 'important');
                    headerEls[h].style.setProperty('transform', 'scale(0)', 'important');
                  }
                }
              }
            }
          } catch(e) {}
        }
      } catch(e) {}
    }
    setInterval(function() {
      if (document.hidden) return;
      hideChildIframeSpinner();
    }, 1500);
  </script>
</body>
</html>`;
}

/**
 * ⭐️ Script Generators for RealYouTubePlayer.native.tsx
 */

export function createLoadVideoScript(
  videoId: string,
  startSec: number,
  isPlaying: boolean,
  originalLanguage?: string
): string {
  const lang = (originalLanguage || '').toLowerCase().split(/[-_]/)[0];
  return `
    (function() {
      try {
        window.__loopyOriginalLang = '${lang}';
        // ⭐️ 이전 영상 잔여 재생 즉각 음소거 및 정지 (새 영상 로딩 중 이전 영상 누출 원천 차단)
        if (window.player && typeof window.player.pauseVideo === 'function') {
          window.player.pauseVideo();
        }
        document.querySelectorAll('video').forEach(function(v) {
          v.pause();
          v.muted = true;
        });

        if (typeof window.__loopyLoadVideo === 'function') {
          window.__loopyLoadVideo('${videoId}', ${startSec}, ${isPlaying ? 'true' : 'false'});
        } else if (window.player && typeof window.player.loadVideoById === 'function') {
          if (${isPlaying ? 'true' : 'false'}) {
            window.player.loadVideoById({ videoId: '${videoId}', startSeconds: ${startSec} });
          } else {
            window.player.cueVideoById({ videoId: '${videoId}', startSeconds: ${startSec} });
          }
        }
      } catch(e) {}
    })();
    true;
  `;
}

export function createPendingVideoScript(
  videoId: string,
  startSec: number,
  isPlaying: boolean,
  originalLanguage?: string
): string {
  const lang = (originalLanguage || '').toLowerCase().split(/[-_]/)[0];
  return `
    window.__loopyOriginalLang = '${lang}';
    window.__pendingVideoId = '${videoId}';
    window.__pendingStartSec = ${startSec};
    window.__pendingPlay = ${isPlaying ? 'true' : 'false'};
    true;
  `;
}

export function createForceAudioScript(
  originalLanguage?: string,
  forceOriginalAudio?: boolean,
  preferredAudioLanguage?: string,
  audioLanguageOrder?: string[]
): string {
  const lang = (originalLanguage || '').toLowerCase().split(/[-_]/)[0];
  const prefAudio = (preferredAudioLanguage || 'original').toLowerCase();
  const orderJson = JSON.stringify(audioLanguageOrder || [prefAudio]);
  const forceFlag = forceOriginalAudio === undefined || forceOriginalAudio
    ? 'true'
    : 'false';
  return `
    window.__loopyOriginalLang = '${lang}';
    window.__loopyPreferredAudioLang = '${prefAudio}';
    window.__loopyAudioOrder = ${orderJson};
    window.__loopyForceOriginalAudio = ${forceFlag};
    if (typeof forceOriginalAudioTrack === 'function') {
      forceOriginalAudioTrack();
    }
    true;
  `;
}

export function createStopAudioLeakScript(): string {
  return `
    (function() {
      try {
        if (window.player && typeof window.player.stopVideo === 'function') {
          window.player.stopVideo();
        }
        document.querySelectorAll('video').forEach(function(v) {
          v.pause();
          v.removeAttribute('src');
          v.load();
        });
      } catch(e) {}
    })();
    true;
  `;
}

export function createTogglePipScript(): string {
  return `
    (function() {
      try {
        if (typeof window.__loopyTogglePiP === 'function') {
          window.__loopyTogglePiP();
        } else if (typeof window.__loopyEnterPiP === 'function') {
          window.__loopyEnterPiP();
        }
      } catch(e) {}
    })();
    true;
  `;
}

export function createEnterPipScript(): string {
  return `
    (function() {
      try {
        if (typeof window.__loopyEnterPiP === 'function') {
          window.__loopyEnterPiP();
        }
      } catch(e) {}
    })();
    true;
  `;
}

export function createSetPlaybackRateScript(speed: number): string {
  return `
    (function() {
      try {
        window.__loopyTargetSpeed = ${speed};
        if (window.player && window.player.setPlaybackRate) {
          window.player.setPlaybackRate(${speed});
        }
      } catch(e) {}
      try {
        var v = document.querySelector('video') || document.querySelector('.html5-main-video');
        if (v) { v.playbackRate = ${speed}; }
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          try {
            var doc = iframes[i].contentDocument || (iframes[i].contentWindow ? iframes[i].contentWindow.document : null);
            if (doc) {
              var iv = doc.querySelector('video') || doc.querySelector('.html5-main-video');
              if (iv) { iv.playbackRate = ${speed}; }
            }
          } catch(eIf) {}
        }
      } catch(eRate) {}
    })();
    true;
  `;
}

export function createSetVolumeScript(volume: number): string {
  const vol = Math.round(volume * 100);
  return `if (window.player) { try { if (window.player.unMute) window.player.unMute(); } catch(e) {} if (window.player.setVolume) { window.player.setVolume(${vol}); } } true;`;
}

export function createPlayPauseScript(isPlaying: boolean): string {
  const action = isPlaying ? 'playVideo' : 'pauseVideo';
  return `
    window.__loopyShouldPlay = ${isPlaying ? 'true' : 'false'};
    if (window.player && window.player.${action}) {
      try {
        ${isPlaying ? 'if (window.player.unMute) window.player.unMute(); if (window.player.getPlayerState && window.player.getPlayerState() === 0 && window.player.seekTo) window.player.seekTo(0, true);' : ''}
        window.player.${action}();
      } catch(e) {}
    }
    try {
      var v = document.querySelector('video');
      if (!v) {
        var iframes = document.querySelectorAll('iframe');
        for (var i = 0; i < iframes.length; i++) {
          var doc = iframes[i].contentDocument || iframes[i].contentWindow.document;
          if (doc && doc.querySelector('video')) { v = doc.querySelector('video'); break; }
        }
      }
      if (v) {
        ${isPlaying ? 'if (v.ended) { v.currentTime = 0; } v.muted = false; v.volume = 1.0; v.play();' : 'v.pause();'}
      }
    } catch(e) {}
    if (typeof hidePlayerChrome === 'function') { hidePlayerChrome(); }
    true;
  `;
}

export function createSeekScript(seekTime: number, isPlaying: boolean): string {
  return `
    window.__loopyShouldPlay = ${isPlaying ? 'true' : 'false'};
    if (window.player && window.player.seekTo) {
      window.player.seekTo(${seekTime}, true);
      if (${isPlaying ? 'true' : 'false'}) {
        try { window.player.playVideo(); } catch(e) {}
      } else {
        try { window.player.pauseVideo(); } catch(e) {}
      }
    }
    if (typeof hidePlayerChrome === 'function') { hidePlayerChrome(); }
    if (${isPlaying ? 'true' : 'false'} && typeof revivePlayback === 'function') {
      revivePlayback();
      setTimeout(revivePlayback, 60);
      setTimeout(revivePlayback, 200);
      setTimeout(revivePlayback, 500);
    }
    true;
  `;
}

export function createApplyReadyStateScript({
  isPlaying,
  speed,
  volumePercent,
  target
}: {
  isPlaying: boolean;
  speed: number;
  volumePercent: number;
  target: number | null;
}): string {
  const seekScript = target !== null
    ? `try { window.player.seekTo(${target}, true); } catch(e) {}`
    : '';
  const playScript = isPlaying
    ? `try { window.player.playVideo(); } catch(e) {}`
    : `try { window.player.pauseVideo(); } catch(e) {}`;

  return `
    window.__loopyShouldPlay = ${isPlaying ? 'true' : 'false'};
    window.__loopyTargetSpeed = ${speed};
    if (window.player) {
      try { if (window.player.unMute) window.player.unMute(); } catch(e) {}
      try { window.player.setPlaybackRate(${speed}); } catch(e) {}
      try { window.player.setVolume(${volumePercent}); } catch(e) {}
      ${seekScript}
      ${playScript}
    }
    try {
      var v = document.querySelector('video') || document.querySelector('.html5-main-video');
      if (v) { v.playbackRate = ${speed}; }
      var iframes = document.querySelectorAll('iframe');
      for (var i = 0; i < iframes.length; i++) {
        try {
          var doc = iframes[i].contentDocument || (iframes[i].contentWindow ? iframes[i].contentWindow.document : null);
          if (doc) {
            var iv = doc.querySelector('video') || doc.querySelector('.html5-main-video');
            if (iv) { iv.playbackRate = ${speed}; }
          }
        } catch(eIf) {}
      }
    } catch(eRate) {}
    true;
  `;
}

export function createResumeIfPausedScript(): string {
  return `
    if (window.player && window.player.getPlayerState) {
      var s = window.player.getPlayerState();
      if (s !== 1) {
        try { window.player.playVideo(); } catch(e) {}
      }
    }
    if (typeof hidePlayerChrome === 'function') { hidePlayerChrome(); }
    true;
  `;
}

export function createDeferredLoadScript(videoId: string, startSec: number, isPlaying: boolean): string {
  return `
    (function() {
      try {
        if (typeof window.__loopyLoadVideo === 'function') {
          window.__loopyLoadVideo('${videoId}', ${startSec}, ${isPlaying ? 'true' : 'false'});
        }
      } catch(e) {}
    })();
    true;
  `;
}
