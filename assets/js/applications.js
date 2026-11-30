"use strict";
window.TVAppsController = {
  // Applications & OTT Apps State
  activeOttList: [],
  activeAppFocusIndex: 0,
  lastAppCardIndex: 0,
  toastMessage: "",
  toastTimer: null,
  hasSyncedInstalled: false,
  isSyncingApps: false,
  // Icon cache for ultra-fast instant rendering
  iconCache: {},
  localOttSet: null,
  localOttIcons: [
    "aha.svg",
    "altbalaji.svg",
    "amazon-prime-video.svg",
    "chaupal.svg",
    "discovery-plus.svg",
    "disney-hotstar.svg",
    "eros-now.svg",
    "google-play-store.svg",
    "google-play.svg",
    "hoichoi.svg",
    "hotstar.svg",
    "hungama-play.svg",
    "hungama.svg",
    "jiocinema.svg",
    "manoramamax.svg",
    "mx-player.svg",
    "netflix.svg",
    "planet-marathi.svg",
    "prime-video.svg",
    "sony-liv.svg",
    "sonyliv.svg",
    "sun-nxt.svg",
    "voot.svg",
    "youtube.svg",
    "zee5.svg"
  ],
  getLocalOttSet() {
    if (!this.localOttSet) {
      this.localOttSet = new Set(this.localOttIcons.map((f) => f.toLowerCase().trim()));
    }
    return this.localOttSet;
  },
  getAppCacheKey(app) {
    if (!app) return "";
    return String(app.id || app.package_name || app.icon_name || app.name || "").toLowerCase().trim();
  },
  getActiveOttList() {
    var _a, _b;
    const isWebOS = typeof window !== "undefined" && Boolean(
      (window.WebOSDevice && window.WebOSDevice.isWebOS || window.parent && window.parent.WebOSDevice && window.parent.WebOSDevice.isWebOS) &&
      !(window.flutterBridge && typeof window.flutterBridge.isAvailable === "function" && window.flutterBridge.isAvailable()) &&
      !/android/i.test(navigator.userAgent || '')
    );

    const inst = window.tvAppInstance || this;
    const isSynced = Boolean(
      this.hasSyncedInstalled ||
      (window.tvAppInstance && window.tvAppInstance.hasSyncedInstalled) ||
      (window.TVAppsController && window.TVAppsController.hasSyncedInstalled)
    );

    let list = [];
    if (isSynced) {
      // Once synced with device installed apps, strictly return the filtered active list ONLY.
      // Do NOT fall back to unfiltered server/admin active_ott.
      if (window.tvAppInstance && Array.isArray(window.tvAppInstance.activeOttList)) {
        list = window.tvAppInstance.activeOttList;
      } else if (Array.isArray(this.activeOttList)) {
        list = this.activeOttList;
      } else if (window.TVAppsController && Array.isArray(window.TVAppsController.activeOttList)) {
        list = window.TVAppsController.activeOttList;
      } else {
        list = [];
      }
    } else {
      // Before sync completes: If running on TV with Flutter Bridge, wait for sync rather than flashing unfiltered mock apps
      const hasFlutter = Boolean(
        (window.flutterBridge && typeof window.flutterBridge.isAvailable === "function" && window.flutterBridge.isAvailable()) ||
        (window.FlutterBridge && typeof window.FlutterBridge.postMessage === "function") ||
        (window.flutterBridge && typeof window.flutterBridge.getInstalledApps === "function")
      );
      if (hasFlutter) {
        list = [];
      } else {
        if (Array.isArray(this.activeOttList) && this.activeOttList.length > 0) {
          list = this.activeOttList;
        } else if (window.tvAppInstance && Array.isArray(window.tvAppInstance.activeOttList) && window.tvAppInstance.activeOttList.length > 0) {
          list = window.tvAppInstance.activeOttList;
        } else if (inst && Array.isArray((_a = inst.hotelData) == null ? void 0 : _a.active_ott)) {
          list = inst.hotelData.active_ott;
        } else if (Array.isArray((_b = this.hotelData) == null ? void 0 : _b.active_ott)) {
          list = this.hotelData.active_ott;
        }
      }
    }

    if (isWebOS) {
      list = list.filter((app) => {
        const pkg = (app.package_name || app.id || "").toLowerCase();
        const name = (app.name || "").toLowerCase();
        return !pkg.includes("vending") && !pkg.includes("playstore") && !name.includes("play store") && !name.includes("playstore") && !name.includes("google play");
      });
    }

    // Strict Dynamic De-duplication: 1 Unique ID or Package = 1 Card
    const seen = new Set();
    const uniqueList = [];

    for (const app of list) {
      if (!app) continue;

      // Extract all potential unique identifiers from the backend/bridge app object
      const pkg = String(app.package_name || app.package || app.packageName || "").trim().toLowerCase();
      const id = String(app.id || "").trim().toLowerCase();
      const slug = String(app.icon_slug || "").trim().toLowerCase();
      const name = String(app.name || "").trim().toLowerCase();

      // Dynamic key resolution: Prioritize package name (standard unique reverse-DNS), then id, then slug, then normalized name
      const primaryKey = pkg || id || slug || name;
      if (!primaryKey) continue;

      // Normalize package name if it has extra dots/suffixes, or normalize name slug dynamically
      // e.g. "com.amazon.avod.thirdpartyclient" -> "amazon.avod", "prime-video" -> "prime-video"
      const normalizedKey = primaryKey
        .replace(/^in\.startv\./, "com.")
        .replace(/^tv\./, "com.")
        .replace(/\.thirdpartyclient$/, "")
        .replace(/\.tv$/, "");

      // Check against seen identifier, package, and display name so no duplicate OTT app slips through
      const nameKey = name.replace(/[^a-z0-9]/g, "");

      if (!seen.has(normalizedKey) && !seen.has(primaryKey) && (!nameKey || !seen.has(nameKey))) {
        seen.add(normalizedKey);
        seen.add(primaryKey);
        if (id) seen.add(id);
        if (pkg) seen.add(pkg);
        if (nameKey) seen.add(nameKey);
        uniqueList.push(app);
      }
    }

    return uniqueList;
  },
  filterInstalledOttApps(adminApps, deviceApps) {
    if (!Array.isArray(adminApps) || adminApps.length === 0) return [];
    if (!Array.isArray(deviceApps) || deviceApps.length === 0) return [];

    const ALIAS_GROUPS = [
      {
        keys: ["prime", "prime-video", "amazon-prime-video", "amazon", "primevideo", "amazon prime video"],
        packages: [
          "com.amazon.amazonvideo.livingroom",
          "com.amazon.avod.thirdpartyclient",
          "com.amazon.avod",
          "com.amazon.buho.livingroom",
          "com.amazon.app",
          "com.webos.app.amazon"
        ]
      },
      {
        keys: ["netflix"],
        packages: [
          "com.netflix.ninja",
          "com.netflix.mediaclient",
          "com.webos.app.netflix"
        ]
      },
      {
        keys: ["hotstar", "disney-hotstar", "disney+ hotstar", "disneyhotstar", "disney plus hotstar"],
        packages: [
          "in.startv.hotstar",
          "in.startv.hotstar.dplus",
          "com.hotstar",
          "com.hotstar.webos",
          "com.disney.hotstar"
        ]
      },
      {
        keys: ["youtube", "yt", "youtube tv"],
        packages: [
          "com.google.android.youtube.tv",
          "com.google.android.youtube",
          "com.google.android.youtube.googletv",
          "youtube.leanback.v4",
          "com.webos.app.youtube"
        ]
      },
      {
        keys: ["zee5"],
        packages: [
          "com.graymatrix.did",
          "com.zee5.tv",
          "in.zee5.app",
          "com.zee5.webos",
          "com.zee5.app",
          "com.zee5.zee5"
        ]
      },
      {
        keys: ["sony-liv", "sonyliv", "sony liv", "sony"],
        packages: [
          "com.sony.liv",
          "com.sonyliv",
          "com.sonyliv.tv",
          "com.sonyliv.webos"
        ]
      },
      {
        keys: ["jiocinema", "jio-cinema", "jio cinema", "jio"],
        packages: [
          "com.jio.media.ondemand",
          "com.jio.media.ondemand.tv",
          "com.jio.jiocinema"
        ]
      },
      {
        keys: ["playstore", "google-play", "google-play-store", "google play store", "play store"],
        packages: [
          "com.android.vending",
          "com.google.android.feedback"
        ]
      },
      {
        keys: ["mx-player", "mxplayer", "mx player"],
        packages: [
          "com.mxtech.videoplayer.ad",
          "com.mxtech.videoplayer.pro",
          "com.mxtech.videoplayer.television",
          "com.mxplayer.webos"
        ]
      },
      {
        keys: ["discovery", "discovery-plus", "discovery plus", "discovery+"],
        packages: [
          "com.discovery.discoveryplus.mobile",
          "com.discovery.discoveryplus.tv",
          "com.discovery.plus"
        ]
      },
      {
        keys: ["sun-nxt", "sunnxt", "sun nxt"],
        packages: [
          "com.suntv.sunnxt",
          "com.sunnxt.tv",
          "com.sunnxt.webos"
        ]
      },
      {
        keys: ["aha"],
        packages: [
          "ka.alua.aha",
          "in.aha.video",
          "com.aha.webos"
        ]
      },
      {
        keys: ["hoichoi"],
        packages: [
          "com.viewlift.hoichoi"
        ]
      },
      {
        keys: ["altbalaji", "alt-balaji", "alt balaji"],
        packages: [
          "com.balaji.alt"
        ]
      },
      {
        keys: ["hungama-play", "hungama", "hungama play"],
        packages: [
          "com.hungama.myplay.activity"
        ]
      },
      {
        keys: ["voot"],
        packages: [
          "com.tv.v18.viola"
        ]
      },
      {
        keys: ["chaupal"],
        packages: [
          "com.chaupal.app"
        ]
      },
      {
        keys: ["manoramamax", "manorama-max", "manorama max"],
        packages: [
          "com.manoramamax.app"
        ]
      },
      {
        keys: ["planet-marathi", "planetmarathi", "planet marathi"],
        packages: [
          "com.planetmarathi.ott"
        ]
      },
      {
        keys: ["eros-now", "erosnow", "eros now"],
        packages: [
          "com.erosnow"
        ]
      }
    ];

    const norm = (s) => String(s || "").trim().toLowerCase();

    const installedList = deviceApps.map((item) => {
      if (typeof item === "string") {
        const val = norm(item);
        return { package: val, id: val, name: "" };
      }
      return {
        package: norm(item.package_name || item.packageName || item.package || item.id || item.appId),
        id: norm(item.id || item.appId),
        name: norm(item.name || item.title || item.label)
      };
    }).filter((x) => Boolean(x.package || x.id || x.name));

    const matchedApps = [];
    const matchedAdminKeys = new Set();

    for (const adminApp of adminApps) {
      if (!adminApp) continue;
      const adminPkg = norm(adminApp.package_name || adminApp.package || adminApp.packageName);
      const adminId = norm(adminApp.id);
      const adminName = norm(adminApp.name);
      const adminSlug = norm(adminApp.icon_slug);
      const adminKey = adminId || adminPkg || adminName;

      if (matchedAdminKeys.has(adminKey)) continue;

      const aliasGroup = ALIAS_GROUPS.find((group) => {
        if (adminPkg && group.packages.includes(adminPkg)) return true;
        if (adminId && group.keys.includes(adminId)) return true;
        if (adminSlug && group.keys.includes(adminSlug)) return true;
        if (adminName && group.keys.includes(adminName)) return true;
        return false;
      });

      let matchedDev = null;

      for (const dev of installedList) {
        if (adminPkg && dev.package && adminPkg === dev.package) {
          matchedDev = dev;
          break;
        }
        if (adminId && dev.id && adminId === dev.id) {
          matchedDev = dev;
          break;
        }
        if (aliasGroup) {
          if (dev.package && aliasGroup.packages.includes(dev.package)) {
            matchedDev = dev;
            break;
          }
          if (dev.id && aliasGroup.keys.includes(dev.id)) {
            matchedDev = dev;
            break;
          }
          if (dev.name && aliasGroup.keys.includes(dev.name)) {
            matchedDev = dev;
            break;
          }
        }
        const cleanDevName = dev.name.replace(/[^a-z0-9]/g, "");
        const cleanAdminName = adminName.replace(/[^a-z0-9]/g, "");
        if (cleanAdminName && cleanDevName && cleanAdminName === cleanDevName) {
          matchedDev = dev;
          break;
        }
        if (adminId && adminId.length > 3 && dev.package && dev.package.includes(adminId)) {
          matchedDev = dev;
          break;
        }
      }

      if (matchedDev) {
        matchedAdminKeys.add(adminKey);
        const resolvedPkg = (matchedDev.package && matchedDev.package.includes("."))
          ? matchedDev.package
          : (adminApp.package_name || adminApp.package || matchedDev.package);

        matchedApps.push({
          ...adminApp,
          // ✅ Physical TV APK ka default icon use karo, agar na mile tabhi server fallback
          icon: (matchedDev.icon && matchedDev.icon.trim()) ? matchedDev.icon : (adminApp.icon || adminApp.icon_url || ""),
          package_name: resolvedPkg,
          packageName: resolvedPkg,
          is_installed: true
        });
      }
    }

    return matchedApps;
  },
  async syncInstalledApps() {
    var _a;
    const inst = window.tvAppInstance || this;
    let baseList = [];
    if (inst && inst.hotelData && Array.isArray(inst.hotelData.active_ott) && inst.hotelData.active_ott.length > 0) {
      baseList = inst.hotelData.active_ott;
    } else if (window.tvAppInstance && window.tvAppInstance.hotelData && Array.isArray(window.tvAppInstance.hotelData.active_ott) && window.tvAppInstance.hotelData.active_ott.length > 0) {
      baseList = window.tvAppInstance.hotelData.active_ott;
    } else if (window.TVAppsController && window.TVAppsController.hotelData && Array.isArray(window.TVAppsController.hotelData.active_ott) && window.TVAppsController.hotelData.active_ott.length > 0) {
      baseList = window.TVAppsController.hotelData.active_ott;
    } else if (Array.isArray(this.activeOttList) && this.activeOttList.length > 0) {
      baseList = this.activeOttList;
    } else if (window.tvAppInstance && Array.isArray(window.tvAppInstance.activeOttList) && window.tvAppInstance.activeOttList.length > 0) {
      baseList = window.tvAppInstance.activeOttList;
    }

    const isFlutter = Boolean(
      (window.flutterBridge && typeof window.flutterBridge.isAvailable === "function" && window.flutterBridge.isAvailable()) ||
      (window.FlutterBridge && typeof window.FlutterBridge.postMessage === "function")
    );

    const updateSyncedState = (filtered) => {
      const safeFiltered = Array.isArray(filtered) ? filtered : [];
      this.activeOttList = safeFiltered;
      this.hasSyncedInstalled = true;
      this.iconCache = {};
      if (window.tvAppInstance) {
        window.tvAppInstance.activeOttList = safeFiltered;
        window.tvAppInstance.hasSyncedInstalled = true;
        window.tvAppInstance.iconCache = {};
      }
      if (window.TVAppsController) {
        window.TVAppsController.activeOttList = safeFiltered;
        window.TVAppsController.hasSyncedInstalled = true;
        window.TVAppsController.iconCache = {};
      }
    };

    this.isSyncingApps = true;
    if (window.tvAppInstance) window.tvAppInstance.isSyncingApps = true;
    if (window.TVAppsController) window.TVAppsController.isSyncingApps = true;

    try {
      // 1. Android TV / Flutter Bridge (Highest priority)
      if (isFlutter) {
        try {
          if (typeof window.flutterBridge?.getInstalledApps === "function") {
            const installed = await window.flutterBridge.getInstalledApps();
            if (Array.isArray(installed)) {
              const filtered = this.filterInstalledOttApps(baseList, installed);
              updateSyncedState(filtered);
              console.log(`[TVApps] Synced with Flutter TV: ${filtered.length} of ${baseList.length} apps installed`);
              return;
            }
          }
        } catch (e) {
          console.warn("[TVApps] Error querying installed apps from bridge:", e);
        }
        // If bridge failed or returned non-array, do not fall back to 15 apps
        updateSyncedState(this.activeOttList && this.hasSyncedInstalled ? this.activeOttList : []);
        return;
      }

      // 2. LG webOS (Only if PalmServiceBridge exists and NOT Android)
      const isWebOS = typeof window !== "undefined" && Boolean(
        window.PalmServiceBridge &&
        (window.WebOSDevice?.isWebOS || window.parent?.WebOSDevice?.isWebOS) &&
        !/android/i.test(navigator.userAgent || "")
      );
      const webosDev = typeof window !== "undefined" && (window.WebOSDevice || window.parent?.WebOSDevice);

      if (isWebOS && webosDev && typeof webosDev.checkInstalledApps === "function") {
        try {
          console.log("[TVApps] Checking webOS installed status for " + baseList.length + " server apps...");
          const verified = await webosDev.checkInstalledApps(baseList);
          updateSyncedState(verified);
          console.log(`[TVApps] Synced with webOS TV: ${this.activeOttList.length} of ${baseList.length} configured apps are installed`);
          return;
        } catch (err) {
          console.warn("[TVApps] webOS checkInstalledApps error:", err);
        }
        updateSyncedState([]);
        return;
      }

      // 3. Browser / Emulator Developer Mode Fallback:
      // When running in a standard web browser (outside TV), display all configured apps so they can be previewed
      if (!isFlutter && !isWebOS) {
        updateSyncedState(baseList);
        return;
      }
    } finally {
      this.isSyncingApps = false;
      if (window.tvAppInstance) window.tvAppInstance.isSyncingApps = false;
      if (window.TVAppsController) window.TVAppsController.isSyncingApps = false;

      const safeNextTick = (fn) => {
        if (typeof this.$nextTick === "function") {
          this.$nextTick(fn);
        } else if (window.tvAppInstance && typeof window.tvAppInstance.$nextTick === "function") {
          window.tvAppInstance.$nextTick(fn);
        } else {
          setTimeout(fn, 0);
        }
      };
      safeNextTick(() => {
        this.activeAppFocusIndex = 0;
        if (window.tvAppInstance) window.tvAppInstance.activeAppFocusIndex = 0;
        if (typeof this.focusCurrentApp === "function") {
          this.focusCurrentApp(0);
        }
      });
    }
  },
  getAppIcon(app) {
    if (!app) return "";
    const key = this.getAppCacheKey(app);
    if (!this.iconCache) this.iconCache = {};

    // Check cache first for fast display
    if (this.iconCache[key] !== undefined) {
      return this.iconCache[key];
    }

    if (app.icon && typeof app.icon === 'string' && app.icon.trim() !== '') {
      this.iconCache[key] = app.icon.trim();
      return this.iconCache[key];
    }

    let resolvedIcon = "";
    const localSet = this.getLocalOttSet();

    // 1. Verify with icon_name: check if present in assets/images/ott folder
    const rawIconName = (app.icon_name || "").trim();
    const cleanIconName = rawIconName.split(/[\\/]/).pop().trim();

    if (cleanIconName && localSet.has(cleanIconName.toLowerCase())) {
      resolvedIcon = `assets/images/ott/${cleanIconName}`;
    }
    // 2. If not in local folder, fetch from icon_url
    else if (app.icon_url && typeof app.icon_url === "string" && app.icon_url.trim()) {
      resolvedIcon = app.icon_url.trim();
    }
    // 3. Smart Package & ID Fallback (Local SVG and PNG)
    else {
      const id = (app.id || "").toLowerCase();
      const pkg = (app.package_name || app.package || app.packageName || "").toLowerCase();

      if (id.includes("netflix") || pkg.includes("netflix") || pkg.includes("ninja")) resolvedIcon = "assets/images/apps/ic_netflix.png";
      else if (id.includes("prime") || id.includes("amazon") || pkg.includes("amazonvideo") || pkg.includes("avod")) resolvedIcon = "assets/images/apps/ic_primevideo.png";
      else if (id.includes("hotstar") || pkg.includes("hotstar")) resolvedIcon = "assets/images/apps/ic_hotstar.png";
      else if (id.includes("youtube") || pkg.includes("youtube")) resolvedIcon = "assets/images/apps/ic_youtube.png";
      else if (id.includes("zee5") || id.includes("zee") || pkg.includes("graymatrix")) resolvedIcon = "assets/images/apps/ic_zee5.png";
      else if (id.includes("playstore") || pkg.includes("vending")) resolvedIcon = "assets/images/apps/ic_googlecast.png";
      else {
        const candidates = [app.id, app.icon_slug].filter(Boolean);
        for (const cand of candidates) {
          const slug = String(cand).toLowerCase().trim();
          const slugFile = slug.endsWith(".svg") ? slug : `${slug}.svg`;
          if (slugFile && localSet.has(slugFile)) {
            resolvedIcon = `assets/images/ott/${slugFile}`;
            break;
          }
        }
      }
    }

    // Cache the resolved icon
    this.iconCache[key] = resolvedIcon;

    // Fast preloading into browser image cache
    if (resolvedIcon && typeof Image !== "undefined") {
      try {
        const img = new Image();
        img.decoding = "async";
        img.src = resolvedIcon;
      } catch (_) {}
    }

    return resolvedIcon;
  },
  handleAppIconError(event, app) {
    if (!app || !event || !event.target) return;
    const key = this.getAppCacheKey(app);
    const currentSrc = event.target.src || "";

    // 1. If local file failed, try remote icon_url
    const fallbackUrl = (app.icon_url || app.icon || "").trim();
    if (fallbackUrl && !currentSrc.includes(fallbackUrl)) {
      event.target.src = fallbackUrl;
      this.iconCache[key] = fallbackUrl;
      return;
    }

    // 2. If remote URL failed, try local fallback by id or slug if present
    const candidates = [app.id, app.icon_slug].filter(Boolean);
    for (const cand of candidates) {
      const slug = String(cand).toLowerCase().trim();
      const slugFile = slug.endsWith(".svg") ? slug : `${slug}.svg`;
      const localFallback = `assets/images/ott/${slugFile}`;
      if (this.getLocalOttSet().has(slugFile) && !currentSrc.includes(localFallback)) {
        event.target.src = localFallback;
        this.iconCache[key] = localFallback;
        return;
      }
    }

    // 3. If neither works, empty cache and hide image element to let acronym show
    this.iconCache[key] = "";
    event.target.style.display = "none";
  },
  getAppInitials(name) {
    if (!name) return "APP";
    const words = name.trim().split(/\s+/);
    if (words.length === 1) return words[0].substring(0, 3).toUpperCase();
    return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  },
  getAppBoxClass(app, isActive) {
    const id = (app.id || "").toLowerCase();
    let base = "bg-white/[0.06] border border-white/10 text-white";
    if (id.includes("playstore") || id.includes("vending")) {
      base = "bg-white border border-white/40 text-slate-900";
    } else if (id.includes("netflix")) {
      base = "bg-[#0f0000] border border-[#E50914]/40 text-[#E50914]";
    } else if (id.includes("hotstar")) {
      base = "bg-[#050b18] border border-[#1f80e0]/40 text-[#1f80e0]";
    } else if (id.includes("prime")) {
      base = "bg-[#00050d] border border-[#00a8e1]/40 text-[#00a8e1]";
    } else if (id.includes("zee5") || id.includes("zee")) {
      base = "bg-[#10031c] border border-[#8230c6]/40 text-[#a855f7]";
    } else if (id.includes("youtube")) {
      base = "bg-[#140000] border border-[#ff0000]/40 text-[#ff0000]";
    } else if (id.includes("sony")) {
      base = "bg-gradient-to-br from-[#003882] to-[#001433] border border-blue-400/40 text-white";
    } else if (id.includes("jio")) {
      base = "bg-gradient-to-br from-[#9c065f] to-[#3b0022] border border-pink-400/40 text-white";
    } else if (id.includes("aha")) {
      base = "bg-gradient-to-br from-[#ff3e00] to-[#7a1c00] border border-orange-400/40 text-white";
    } else if (id.includes("sun")) {
      base = "bg-gradient-to-br from-[#d32f2f] to-[#500000] border border-red-400/40 text-amber-300";
    } else if (id.includes("mx")) {
      base = "bg-gradient-to-br from-[#0052cc] to-[#071d49] border border-blue-400/40 text-white";
    } else if (id.includes("discovery")) {
      base = "bg-gradient-to-br from-[#00695c] to-[#002017] border border-emerald-400/40 text-emerald-300";
    } else if (id.includes("alt")) {
      base = "bg-gradient-to-br from-[#b71c1c] to-[#3a0000] border border-rose-400/40 text-white";
    } else if (id.includes("eros")) {
      base = "bg-gradient-to-br from-[#7b1fa2] to-[#250634] border border-fuchsia-400/40 text-white";
    } else if (id.includes("hungama")) {
      base = "bg-gradient-to-br from-[#e65100] to-[#451800] border border-orange-400/40 text-amber-300";
    } else if (id.includes("hoichoi")) {
      base = "bg-gradient-to-br from-[#c62828] to-[#400000] border border-red-400/40 text-white";
    } else if (id.includes("planet")) {
      base = "bg-gradient-to-br from-[#e65100] to-[#381200] border border-yellow-400/40 text-white";
    } else if (id.includes("chaupal")) {
      base = "bg-gradient-to-br from-[#d84315] to-[#450f00] border border-amber-400/40 text-white";
    } else if (id.includes("manorama")) {
      base = "bg-gradient-to-br from-[#1565c0] to-[#001c60] border border-blue-400/40 text-white";
    } else if (id.includes("voot")) {
      base = "bg-gradient-to-br from-[#4a148c] to-[#100050] border border-purple-400/40 text-white";
    }
    if (isActive) {
      return `${base} ring-2 ring-amber-400 shadow-[0_0_25px_rgba(255,215,0,0.6)]`;
    }
    return `${base} shadow-md`;
  },
  launchApp(app) {
    if (!app) return;
    const pkgName = app.package_name || app.id;
    console.log("[TV] Launching OTT App:", app.name, pkgName);

    const isFlutter = Boolean(
      (window.flutterBridge && typeof window.flutterBridge.isAvailable === "function" && window.flutterBridge.isAvailable()) ||
      (window.FlutterBridge && typeof window.FlutterBridge.postMessage === "function")
    );

    if (isFlutter) {
      if (window.flutterBridge?.launchApp) {
        window.flutterBridge.launchApp(pkgName).catch((e) => console.warn("[TV] Flutter launchApp warning:", e));
      } else if (window.FlutterBridge?.postMessage) {
        window.FlutterBridge.postMessage(JSON.stringify({ method: "launchApp", args: [pkgName], id: Date.now() }));
      }
      this.showToast(`Launching ${app.name}...`);
      return;
    }

    if (window.AndroidBridge?.launchApp) {
      window.AndroidBridge.launchApp(pkgName);
      this.showToast(`Launching ${app.name}...`);
      return;
    }

    const isWebOS = typeof window !== "undefined" && Boolean(
      window.PalmServiceBridge &&
      (window.WebOSDevice?.isWebOS || window.parent?.WebOSDevice?.isWebOS) &&
      !/android/i.test(navigator.userAgent || "")
    );
    const webosDev = typeof window !== "undefined" && (window.WebOSDevice || window.parent?.WebOSDevice);
    if (isWebOS && webosDev && typeof webosDev.launchApp === "function") {
      webosDev.launchApp(pkgName);
    }
    this.showToast(`Launching ${app.name}...`);
  },
  showToast(msg) {
    this.toastMessage = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage = "";
    }, 2500);
  },
  focusCurrentApp(index) {
    if (index === "header_back" || this.activeAppFocusIndex === "header_back") {
      const backBtn = document.getElementById("tv-header-back-btn");
      if (backBtn && typeof backBtn.focus === "function") {
        backBtn.focus();
      }
      document.querySelectorAll('[id^="app_card_"], [id^="app-card-"]').forEach((c) => {
        c.classList.remove("active-app-card", "focused", "ring-2", "ring-amber-300");
      });
      return;
    }

    let safeIndex = typeof index === "number" ? index : parseInt(this.activeAppFocusIndex, 10);
    if (isNaN(safeIndex) || safeIndex < 0) safeIndex = 0;
    this.activeAppFocusIndex = safeIndex;
    this.lastAppCardIndex = safeIndex;
    if (window.tvAppInstance) {
      window.tvAppInstance.activeAppFocusIndex = safeIndex;
      window.tvAppInstance.lastAppCardIndex = safeIndex;
    }

    const applyCardFocus = () => {
      const targetCard = document.getElementById(`app_card_${safeIndex}`) || document.getElementById(`app-card-${safeIndex}`);
      if (targetCard) {
        if (typeof targetCard.focus === "function") {
          targetCard.focus();
        }
        if (typeof targetCard.scrollIntoView === "function") {
          targetCard.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
      }
      document.querySelectorAll('[id^="app_card_"], [id^="app-card-"]').forEach((c, idx) => {
        const isCurrent = (idx === safeIndex);
        c.classList.toggle("active-app-card", isCurrent);
        c.classList.toggle("focused", isCurrent);
        if (isCurrent) {
          c.classList.add("ring-2", "ring-amber-300");
        } else {
          c.classList.remove("ring-2", "ring-amber-300");
        }
      });
    };

    if (typeof this.$nextTick === "function") {
      this.$nextTick(applyCardFocus);
    } else if (window.tvAppInstance && typeof window.tvAppInstance.$nextTick === "function") {
      window.tvAppInstance.$nextTick(applyCardFocus);
    } else {
      setTimeout(applyCardFocus, 0);
    }
  },
  handleApplicationsGridNavigation(e) {
    var _a, _b, _c;
    const list = this.getActiveOttList();
    const domCards = document.querySelectorAll('#apps-grid-container .app-card, #apps-grid-container [id^="app_card_"]');
    const total = domCards.length > 0 ? domCards.length : list.length;
    const cols = 5;

    if (total === 0) {
      if (TVRemoteManager.matches(e, "BACK") || TVRemoteManager.matches(e, "ENTER")) {
        if (typeof this.goBack === "function") this.goBack();
        else if (window.tvAppInstance && typeof window.tvAppInstance.goBack === "function") window.tvAppInstance.goBack();
        return true;
      }
      return false;
    }

    if (TVRemoteManager.matches(e, "LEFT")) {
      e.preventDefault();
      if (this.activeAppFocusIndex === "header_back" || document.activeElement === document.getElementById("tv-header-back-btn")) {
        return true;
      }
      let idx = parseInt(this.activeAppFocusIndex, 10);
      if (isNaN(idx)) idx = 0;
      if (idx % cols > 0) {
        idx -= 1;
        this.activeAppFocusIndex = idx;
        this.focusCurrentApp(idx);
      }
      return true;
    }

    if (TVRemoteManager.matches(e, "RIGHT")) {
      e.preventDefault();
      if (this.activeAppFocusIndex === "header_back" || document.activeElement === document.getElementById("tv-header-back-btn")) {
        return true;
      }
      let idx = parseInt(this.activeAppFocusIndex, 10);
      if (isNaN(idx)) idx = 0;
      if (idx % cols < cols - 1 && idx + 1 < total) {
        idx += 1;
        this.activeAppFocusIndex = idx;
        this.focusCurrentApp(idx);
      }
      return true;
    }

    if (TVRemoteManager.matches(e, "UP")) {
      e.preventDefault();
      if (this.activeAppFocusIndex === "header_back" || document.activeElement === document.getElementById("tv-header-back-btn")) {
        return true;
      }

      let idx = parseInt(this.activeAppFocusIndex, 10);
      if (isNaN(idx)) idx = 0;

      if (idx >= cols) {
        // Safe jump to row above
        idx -= cols;
        this.activeAppFocusIndex = idx;
        this.focusCurrentApp(idx);
      } else {
        // Top row (idx < cols): clamp focus inside grid so focus doesn't jump out
        this.activeAppFocusIndex = idx;
        this.focusCurrentApp(idx);
      }
      return true;
    }

    if (TVRemoteManager.matches(e, "DOWN")) {
      e.preventDefault();
      if (this.activeAppFocusIndex === "header_back" || document.activeElement === document.getElementById("tv-header-back-btn")) {
        const backBtn = document.getElementById("tv-header-back-btn");
        if (backBtn && typeof backBtn.blur === "function") backBtn.blur();
        let returnIdx = parseInt(this.lastAppCardIndex, 10);
        if (isNaN(returnIdx) || returnIdx < 0 || returnIdx >= total) returnIdx = 0;
        this.activeAppFocusIndex = returnIdx;
        this.focusCurrentApp(returnIdx);
        return true;
      }

      let idx = parseInt(this.activeAppFocusIndex, 10);
      if (isNaN(idx)) idx = 0;

      if (idx + cols < total) {
        // Direct jump to card below in the next row
        idx += cols;
        this.activeAppFocusIndex = idx;
        this.focusCurrentApp(idx);
      } else {
        // Last row boundary: clamp or jump to last element if row below has fewer items
        const currentRow = Math.floor(idx / cols);
        const lastRow = Math.floor((total - 1) / cols);
        if (currentRow < lastRow && idx !== total - 1) {
          idx = total - 1;
          this.activeAppFocusIndex = idx;
          this.focusCurrentApp(idx);
        } else {
          // Already in last row: maintain focus on current card (clamp)
          this.activeAppFocusIndex = idx;
          this.focusCurrentApp(idx);
        }
      }
      return true;
    }

    if (TVRemoteManager.matches(e, "ENTER")) {
      e.preventDefault();
      if (this.activeAppFocusIndex === "header_back" || document.activeElement === document.getElementById("tv-header-back-btn")) {
        if (typeof this.goBack === "function") this.goBack();
        else if (window.tvAppInstance && typeof window.tvAppInstance.goBack === "function") window.tvAppInstance.goBack();
      } else {
        let idx = parseInt(this.activeAppFocusIndex, 10);
        if (isNaN(idx)) idx = 0;
        const selected = list[idx];
        if (selected) {
          this.launchApp(selected);
        } else if (document.activeElement && typeof document.activeElement.click === "function") {
          document.activeElement.click();
        }
      }
      return true;
    }

    return false;
  }
};
