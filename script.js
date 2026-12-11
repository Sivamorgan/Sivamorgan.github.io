(function () {
  "use strict";

  /* ---------- language switching (every page) ---------- */
  const STORAGE_KEY = "siteLang";
  const supported = ["en", "de"];

  function detectLang() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    if (saved && supported.includes(saved)) return saved;
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    return supported.includes(nav) ? nav : "en";
  }

  function applyLang(lang) {
    const dict = translations[lang] || translations.en;
    document.documentElement.setAttribute("lang", lang);
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key] === undefined) return;
      if (el.hasAttribute("data-i18n-html")) el.innerHTML = dict[key];
      else el.textContent = dict[key];
    });
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.setAttribute("aria-pressed", String(active));
    });
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
  }

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLang(btn.dataset.lang));
  });

  applyLang(detectLang());

  /* ---------- hero background: multi-view capture around the portrait ----------
     Home page only. Camera frustums orbit the photo, one at a time casting a ray
     at it, amid sparse recovered feature points. The rig tracks the portrait's
     on-screen position, since the canvas is fixed while the page scrolls. */
  const canvas = document.getElementById("pointCloudBg");
  const portrait = document.querySelector(".hero-portrait");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (canvas && portrait && window.THREE) {
    const THREE = window.THREE;
    const isMobile = window.innerWidth < 760;
    const LIDAR = 0x48d1e0;
    const RADAR = 0xff9e4a;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setClearColor(0x0a0c0f, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const rig = new THREE.Group();
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    scene.add(rig);
    rig.add(tilt);
    tilt.add(spin);
    tilt.rotation.x = 0.42;

    /* ---- camera frustums on a unit ring; the rig is scaled to the portrait ---- */
    const K = 10;
    const frustums = [];
    const w = 0.07, h = 0.05, d = 0.1;
    const frustumVerts = [
      0, 0, 0, -w, -h, -d,  0, 0, 0, w, -h, -d,  0, 0, 0, w, h, -d,  0, 0, 0, -w, h, -d,
      -w, -h, -d, w, -h, -d,  w, -h, -d, w, h, -d,  w, h, -d, -w, h, -d,  -w, h, -d, -w, -h, -d,
    ];
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(frustumVerts, 3));
      const mat = new THREE.LineBasicMaterial({ color: RADAR, transparent: true, opacity: 0.4 });
      const f = new THREE.LineSegments(geo, mat);
      f.position.set(Math.cos(a), Math.sin(a * 3) * 0.06, Math.sin(a));
      f.lookAt(0, 0, 0);
      spin.add(f);
      frustums.push({ f, mat });
    }

    const ringPts = [];
    for (let s = 0; s <= 96; s++) {
      const a = (s / 96) * Math.PI * 2;
      ringPts.push(Math.cos(a), 0, Math.sin(a));
    }
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.Float32BufferAttribute(ringPts, 3));
    tilt.add(new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: LIDAR, transparent: true, opacity: 0.12 })));

    /* ---- sparse "recovered" feature points in a loose shell around the subject ---- */
    const P = [];
    const C = [];
    const cyan = new THREE.Color(LIDAR);
    const amber = new THREE.Color(RADAR);
    for (let i = 0; i < (isMobile ? 260 : 520); i++) {
      const th = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = 0.75 + Math.random() * 0.9;
      const s = Math.sqrt(1 - u * u);
      const c = Math.random() < 0.12 ? amber : cyan;
      P.push(Math.cos(th) * s * r * 1.15, u * r * 0.9, Math.sin(th) * s * r * 0.6);
      C.push(c.r, c.g, c.b);
    }
    const pointGeo = new THREE.BufferGeometry();
    pointGeo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    pointGeo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    const cloud = new THREE.Points(
      pointGeo,
      new THREE.PointsMaterial({ size: 0.012, vertexColors: true, transparent: true, opacity: 0.55 })
    );
    rig.add(cloud);

    /* ---- ray from the active camera to the subject ---- */
    const rayGeo = new THREE.BufferGeometry();
    rayGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    rig.add(new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: LIDAR, transparent: true, opacity: 0.45 })));

    function worldPerPx() {
      return (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z) / window.innerHeight;
    }

    function layout() {
      const r = portrait.getBoundingClientRect();
      const k = worldPerPx();
      rig.position.set(
        (r.left + r.width / 2 - window.innerWidth / 2) * k,
        -(r.top + r.height / 2 - window.innerHeight / 2) * k,
        0
      );
      rig.scale.setScalar(Math.max(r.width * 0.8, r.height * 0.55) * k);
    }

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const tmp = new THREE.Vector3();
    let t = 0;

    function renderFrame(dt) {
      t += dt;
      layout();
      spin.rotation.y += dt * 0.12;
      cloud.rotation.y += dt * 0.03;

      const active = Math.floor(t / 1.1) % K;
      frustums.forEach(({ mat }, i) => {
        mat.opacity = i === active ? 0.95 : 0.32;
      });
      frustums[active].f.getWorldPosition(tmp);
      rig.worldToLocal(tmp);
      const p = rayGeo.attributes.position.array;
      p[0] = tmp.x;
      p[1] = tmp.y;
      p[2] = tmp.z;
      rayGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    }

    if (reduceMotion) {
      renderFrame(0);
      window.addEventListener("scroll", () => renderFrame(0), { passive: true });
      window.addEventListener("resize", () => renderFrame(0));
    } else {
      let last = performance.now();
      (function loop(now) {
        const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
        last = now;
        renderFrame(dt);
        requestAnimationFrame(loop);
      })(last);
    }
  }
})();
