/* Experience Wild Sumatra - pelacak pengunjung real-time (ringan, tanpa library).
   Dipakai oleh index.html (mencatat pengunjung) dan realtime.html (menampilkan grafik). */
(function () {
  // ====== PENGATURAN ======
  // Tempel URL Firebase Realtime Database di sini, contoh:
  // "https://nama-proyek-default-rtdb.asia-southeast1.firebasedatabase.app"
  // Dikosongkan = MODE LOKAL (hanya menghitung perangkat ini, untuk uji coba).
  var DB_URL = ["https://explore-wild-sumatra-default-rtdb.asia-southeast1.firebasedatabase.app",
                "https://explore-wild-sumatra-default-rtdb.firebaseio.com",
                "https://explore-wild-sumatra-default-rtdb.europe-west1.firebasedatabase.app"];
  var WINDOW_MIN = 30;      // rentang "pengguna aktif"
  var BEAT_MS = 60000;      // kirim sinyal tiap 1 menit
  // ========================

  var LOCAL = !DB_URL || !DB_URL.length;
  var cands = [].concat(DB_URL || []);
  var db = "", dbReady = Promise.resolve();
  if (!LOCAL) dbReady = cands.reduce(function (p, u) {
    return p.then(function () {
      if (db) return;
      u = u.replace(/\/+$/, "");
      return fetch(u + "/pings.json?shallow=true").then(function (r) { if (r.ok) db = u; }).catch(function () {});
    });
  }, Promise.resolve());
  var now = function () { return Date.now(); };
  var bucketOf = function (t) { return Math.floor(t / 60000); };

  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function vid() {
    var id = lsGet("rt_vid");
    if (!id) { id = Math.random().toString(36).slice(2, 10) + now().toString(36).slice(-4); lsSet("rt_vid", id); }
    return id;
  }
  function device() {
    var ua = navigator.userAgent || "", w = Math.min(screen.width || 0, screen.height || 0) || innerWidth;
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
    if (/Mobi|iPhone|Android/i.test(ua) || w < 600) return "mobile";
    return "desktop";
  }
  function city() {
    var c = null; try { c = sessionStorage.getItem("rt_city"); } catch (e) {}
    if (c) return Promise.resolve(c);
    return fetch("https://ipwho.is/").then(function (r) { return r.json(); }).then(function (j) {
      var v = j && j.success && j.city ? j.city : "Tidak diketahui";
      try { sessionStorage.setItem("rt_city", v); } catch (e) {}
      return v;
    }).catch(function () { return "Tidak diketahui"; });
  }

  // ----- penyimpanan: Firebase REST atau localStorage -----
  function put(path, val) {
    if (LOCAL) {
      var d = lsGet("rt_local") || {}, p = path.split("/"), o = d;
      for (var i = 0; i < p.length - 1; i++) o = o[p[i]] = o[p[i]] || {};
      o[p[p.length - 1]] = val; lsSet("rt_local", d); return Promise.resolve();
    }
    return dbReady.then(function () {
      if (!db) throw new Error("db");
      return fetch(db + "/" + path + ".json", { method: "PUT", body: JSON.stringify(val) });
    });
  }
  function read(path, query) {
    if (LOCAL) { var d = lsGet("rt_local") || {}; return Promise.resolve(d[path] || null); }
    return dbReady.then(function () {
      if (!db) throw new Error("db");
      return fetch(db + "/" + path + ".json" + (query || ""));
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status); return r.json();
    });
  }

  // ----- mencatat pengunjung -----
  function track() {
    var id = vid(), dev = device();
    function beat() {
      if (document.hidden) return;
      city().then(function (c) {
        var t = now();
        put("visitors/" + id, { t: t, d: dev, c: c });
        put("pings/" + bucketOf(t) + "/" + id, 1);
      });
    }
    beat();
    setInterval(beat, BEAT_MS);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) beat(); });
  }

  // ----- membaca statistik -----
  function stats() {
    var t = now(), nowB = bucketOf(t), startB = nowB - (WINDOW_MIN - 1), since = t - WINDOW_MIN * 60000;
    var qv = '?orderBy=%22t%22&startAt=' + since;
    var qp = '?orderBy=%22%24key%22&startAt=%22' + startB + '%22';
    return Promise.all([
      read("visitors", qv).catch(function () { return read("visitors"); }),
      read("pings", qp).catch(function () { return read("pings"); })
    ]).then(function (res) {
      var vs = res[0] || {}, ps = res[1] || {};
      var perMin = [], i;
      for (i = startB; i <= nowB; i++) perMin.push(ps[i] ? Object.keys(ps[i]).length : 0);
      var dev = {}, cities = {}, active = 0;
      Object.keys(vs).forEach(function (k) {
        var v = vs[k]; if (!v || v.t < since) return;
        active++; dev[v.d] = (dev[v.d] || 0) + 1; cities[v.c] = (cities[v.c] || 0) + 1;
      });
      return { active: active, perMin: perMin, devices: dev, cities: cities, local: LOCAL, minutes: WINDOW_MIN };
    });
  }

  window.RT = { stats: stats, local: LOCAL, windowMin: WINDOW_MIN };
  if (!window.RT_NOTRACK) track();
})();
