"use strict";
(function () {
  var CACHE_NAME = "hotel-bg-video-v1";
  var URL_KEY = "hotel_bg_video_url";
  var hlsInstance = null;
  var activeVideoUrl = null;
  var retryTimer = null;

  function extractYouTubeId(url) {
    if (!url) return null;
    var m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function clearVideoCache() {
    try {
      if (typeof caches !== "undefined") {
        return caches.delete(CACHE_NAME).catch(function () {});
      }
    } catch (e) {}
    return Promise.resolve();
  }

  function createCachedLoader(BaseLoader) {
    return function CachedLoader(config) {
      var loader = new BaseLoader(config);
      var origLoad = loader.load.bind(loader);

      loader.load = function (context, cfg, callbacks) {
        var url = context.url;
        if (typeof caches === "undefined" || !url || url.indexOf("http") !== 0) {
          return origLoad(context, cfg, callbacks);
        }

        caches.open(CACHE_NAME).then(function (cache) {
          return cache.match(url).then(function (cachedRes) {
            if (cachedRes) {
              var isText = context.responseType === "text" || url.indexOf(".m3u8") !== -1;
              return (isText ? cachedRes.text() : cachedRes.arrayBuffer()).then(function (data) {
                var len = isText ? data.length : data.byteLength;
                callbacks.onSuccess(
                  { url: url, data: data },
                  { trequest: performance.now(), tfirst: performance.now(), tload: performance.now(), loaded: len, total: len },
                  context,
                  null
                );
              });
            }

            var origOnSuccess = callbacks.onSuccess;
            callbacks.onSuccess = function (response, stats, ctx, networkDetails) {
              try {
                if (response && response.data) {
                  var blob = typeof response.data === "string"
                    ? new Blob([response.data], { type: "application/vnd.apple.mpegurl" })
                    : new Blob([response.data], { type: "video/mp2t" });
                  cache.put(url, new Response(blob, { status: 200 })).catch(function () {});
                }
              } catch (e) {}
              origOnSuccess(response, stats, ctx, networkDetails);
            };
            origLoad(context, cfg, callbacks);
          });
        }).catch(function () {
          origLoad(context, cfg, callbacks);
        });
      };

      return loader;
    };
  }

  window.TVVideoManager = {
    init: function (videoUrl, onReadyState) {
      var video = document.getElementById("bg-video-player");
      if (!video) return;

      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      var prevUrl = localStorage.getItem(URL_KEY);
      if (!videoUrl) {
        if (prevUrl) {
          localStorage.removeItem(URL_KEY);
          clearVideoCache();
        }
        this.destroy();
        if (onReadyState) onReadyState(false);
        return;
      }

      if (prevUrl && prevUrl !== videoUrl) {
        clearVideoCache();
      }
      localStorage.setItem(URL_KEY, videoUrl);

      if (activeVideoUrl === videoUrl && (hlsInstance || video.src || document.getElementById("bg-youtube-iframe"))) {
        return;
      }
      this.destroy();
      activeVideoUrl = videoUrl;

      var ytId = extractYouTubeId(videoUrl);
      if (ytId) {
        var ytBox = document.getElementById("bg-youtube-player");
        if (ytBox && navigator.onLine) {
          var iframe = document.createElement("iframe");
          iframe.id = "bg-youtube-iframe";
          iframe.src = "https://www.youtube.com/embed/" + ytId +
            "?autoplay=1&mute=1&loop=1&playlist=" + ytId +
            "&controls=0&modestbranding=1&rel=0&iv_load_policy=3&cc_load_policy=0&disablekb=1&fs=0&playsinline=1&vq=hd720&enablejsapi=1";
          iframe.allow = "autoplay; encrypted-media";
          iframe.style.cssText = "width:100%;height:100%;border:0;pointer-events:none;";
          iframe.onload = function () {
            if (onReadyState) onReadyState(true);
            var sendCmd = function (func, args) {
              try {
                if (iframe.contentWindow) {
                  iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func: func, args: args || [] }), "*");
                }
              } catch (e) {}
            };
            var canUnmute = (window.flutterBridge && typeof window.flutterBridge.isAvailable === "function" && window.flutterBridge.isAvailable()) || /android|web0s|tizen/i.test(navigator.userAgent || "");
            sendCmd("setPlaybackQuality", ["hd720"]);
            sendCmd("setPlaybackRate", [1]);
            sendCmd("playVideo");
            setTimeout(function () {
              sendCmd("setPlaybackRate", [1]);
              if (canUnmute) {
                sendCmd("unMute");
                sendCmd("setVolume", [100]);
              }
              sendCmd("playVideo");
            }, 800);
          };
          ytBox.innerHTML = "";
          ytBox.appendChild(iframe);
        } else if (onReadyState) {
          onReadyState(false);
        }
        return;
      }

      video.muted = true;
      video.playsInline = true;
      video.loop = true;

      var markPlaying = function () {
        video.removeAttribute("paused");
        if (onReadyState) onReadyState(true);
      };
      var markFallback = function () {
        video.setAttribute("paused", "true");
        if (onReadyState) onReadyState(false);
      };

      video.onplaying = markPlaying;
      video.onerror = function () {
        markFallback();
        retryTimer = setTimeout(function () {
          activeVideoUrl = null;
          window.TVVideoManager.init(videoUrl, onReadyState);
        }, 15000);
      };

      var isHls = videoUrl.indexOf(".m3u8") !== -1;
      if (isHls && typeof window.Hls !== "undefined" && window.Hls.isSupported()) {
        var DefaultLoader = window.Hls.DefaultConfig.loader;
        hlsInstance = new window.Hls({
          enableWorker: false,
          lowLatencyMode: false,
          maxBufferLength: 12,
          maxMaxBufferLength: 20,
          maxBufferSize: 15 * 1000 * 1000,
          loader: createCachedLoader(DefaultLoader)
        });
        hlsInstance.loadSource(videoUrl);
        hlsInstance.attachMedia(video);
        hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, function () {
          video.play().catch(markFallback);
        });
        hlsInstance.on(window.Hls.Events.ERROR, function (event, data) {
          if (data && data.fatal) {
            markFallback();
            if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
              retryTimer = setTimeout(function () {
                if (hlsInstance) hlsInstance.startLoad();
              }, 10000);
            } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
              hlsInstance.recoverMediaError();
            }
          }
        });
      } else {
        video.src = videoUrl;
        video.play().catch(markFallback);
      }
    },

    setPaused: function (shouldPause) {
      var ytFrame = document.getElementById("bg-youtube-iframe");
      if (ytFrame && ytFrame.contentWindow) {
        try {
          ytFrame.contentWindow.postMessage(
            JSON.stringify({ event: "command", func: shouldPause ? "pauseVideo" : "playVideo", args: [] }),
            "*"
          );
        } catch (e) {}
        return;
      }
      var video = document.getElementById("bg-video-player");
      if (!video || !activeVideoUrl) return;
      try {
        if (shouldPause) {
          video.pause();
          video.setAttribute("paused", "true");
        } else {
          video.removeAttribute("paused");
          video.play().catch(function () {});
        }
      } catch (e) {}
    },

    destroy: function () {
      activeVideoUrl = null;
      if (window._ytWatchdog) {
        clearInterval(window._ytWatchdog);
        window._ytWatchdog = null;
      }
      var ytBox = document.getElementById("bg-youtube-player");
      if (ytBox) ytBox.innerHTML = "";
      if (hlsInstance) {
        try { hlsInstance.destroy(); } catch (e) {}
        hlsInstance = null;
      }
      var video = document.getElementById("bg-video-player");
      if (video) {
        try {
          video.pause();
          video.removeAttribute("src");
          video.setAttribute("paused", "true");
          video.load();
        } catch (e) {}
      }
    }
  };
})();
