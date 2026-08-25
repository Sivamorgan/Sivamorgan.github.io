(function () {
  "use strict";

  /* ---------- language switching ---------- */
  const STORAGE_KEY = "siteLang";
  const supported = ["en", "de"];

  function detectLang() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && supported.includes(saved)) return saved;
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    return supported.includes(nav) ? nav : "en";
  }

  function applyLang(lang) {
    const dict = translations[lang] || translations.en;
    document.documentElement.setAttribute("lang", lang);
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key] !== undefined) el.textContent = dict[key];
    });
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.setAttribute("aria-pressed", String(active));
    });
    localStorage.setItem(STORAGE_KEY, lang);
  }

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLang(btn.dataset.lang));
  });

  applyLang(detectLang());

  /* ---------- 3D bird's-eye-view (BEV) perception background ----------
     A top-down radar/LiDAR console: range rings, a rotating sweep, an
     ego marker at the centre, a scattered ground-return point cloud and
     drifting object bounding boxes, the way a BEV occupancy/detection
     grid looks in autonomous-driving perception stacks. */
  const canvas = document.getElementById("pointCloudBg");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (canvas && window.THREE) {
    const THREE = window.THREE;
    const isMobile = window.innerWidth < 760;

    const LIDAR = 0x48d1e0; // cyan
    const RADAR = 0xff9e4a; // amber
    const LINE = 0x2a323c;
    const MAX_RADIUS = 15;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0c0f, 0.045);

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    const camBase = new THREE.Vector3(0, 13.5, 9);
    camera.position.copy(camBase);
    camera.lookAt(0, 0, -1.5);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const world = new THREE.Group();
    scene.add(world);

    /* range rings */
    const RING_RADII = [3, 6, 9, 12, 15];
    RING_RADII.forEach((r, i) => {
      const ringGeo = new THREE.BufferGeometry();
      const segs = 72;
      const pts = new Float32Array((segs + 1) * 3);
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        pts[s * 3] = Math.cos(a) * r;
        pts[s * 3 + 1] = 0;
        pts[s * 3 + 2] = Math.sin(a) * r;
      }
      ringGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      const ringMat = new THREE.LineBasicMaterial({
        color: LINE,
        transparent: true,
        opacity: 0.5 - i * 0.07,
      });
      world.add(new THREE.LineLoop(ringGeo, ringMat));
    });

    /* radial spokes */
    const SPOKES = 12;
    const spokeGeo = new THREE.BufferGeometry();
    const spokePts = new Float32Array(SPOKES * 2 * 3);
    for (let s = 0; s < SPOKES; s++) {
      const a = (s / SPOKES) * Math.PI * 2;
      spokePts[s * 6] = 0;
      spokePts[s * 6 + 1] = 0;
      spokePts[s * 6 + 2] = 0;
      spokePts[s * 6 + 3] = Math.cos(a) * MAX_RADIUS;
      spokePts[s * 6 + 4] = 0;
      spokePts[s * 6 + 5] = Math.sin(a) * MAX_RADIUS;
    }
    spokeGeo.setAttribute("position", new THREE.BufferAttribute(spokePts, 3));
    world.add(
      new THREE.LineSegments(
        spokeGeo,
        new THREE.LineBasicMaterial({ color: LINE, transparent: true, opacity: 0.25 })
      )
    );

    /* ground-return point cloud, scattered radially, cyan near / amber far */
    const POINT_COUNT = isMobile ? 2400 : 5200;
    const ptGeo = new THREE.BufferGeometry();
    const ptPos = new Float32Array(POINT_COUNT * 3);
    const ptCol = new Float32Array(POINT_COUNT * 3);
    const near = new THREE.Color(LIDAR);
    const far = new THREE.Color(RADAR);
    const tmp = new THREE.Color();

    for (let i = 0; i < POINT_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * MAX_RADIUS;
      ptPos[i * 3] = Math.cos(a) * r;
      ptPos[i * 3 + 1] = Math.random() * 0.25;
      ptPos[i * 3 + 2] = Math.sin(a) * r;

      tmp.copy(near).lerp(far, THREE.MathUtils.clamp(r / MAX_RADIUS, 0, 1));
      ptCol[i * 3] = tmp.r;
      ptCol[i * 3 + 1] = tmp.g;
      ptCol[i * 3 + 2] = tmp.b;
    }
    ptGeo.setAttribute("position", new THREE.BufferAttribute(ptPos, 3));
    ptGeo.setAttribute("color", new THREE.BufferAttribute(ptCol, 3));
    const points = new THREE.Points(
      ptGeo,
      new THREE.PointsMaterial({
        size: isMobile ? 0.05 : 0.04,
        vertexColors: true,
        transparent: true,
        opacity: 0.7,
        sizeAttenuation: true,
      })
    );
    world.add(points);

    /* tracked-object bounding boxes, drifting slowly like live detections */
    const BOX_COUNT = isMobile ? 7 : 12;
    const boxes = [];
    for (let i = 0; i < BOX_COUNT; i++) {
      const w = 0.5 + Math.random() * 0.8;
      const d = 0.5 + Math.random() * 1.6;
      const h = 0.4 + Math.random() * 0.4;
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
      const mesh = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: RADAR, transparent: true, opacity: 0.85 })
      );
      const a = Math.random() * Math.PI * 2;
      const r = 3.5 + Math.random() * (MAX_RADIUS - 4);
      mesh.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      world.add(mesh);
      boxes.push({
        mesh,
        angle: a,
        radius: r,
        speed: (Math.random() - 0.5) * 0.06,
      });
    }

    /* ego marker at the centre */
    const ego = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 0.7, 3),
      new THREE.MeshBasicMaterial({ color: LIDAR })
    );
    ego.rotation.x = Math.PI / 2;
    ego.position.y = 0.35;
    world.add(ego);

    /* radar sweep: a fan of fading slices rotating around the ego */
    const sweep = new THREE.Group();
    const SLICES = 26;
    const SWEEP_SPAN = (Math.PI / 180) * 55;
    for (let i = 0; i < SLICES; i++) {
      const a0 = -(i / SLICES) * SWEEP_SPAN;
      const a1 = -((i + 1) / SLICES) * SWEEP_SPAN;
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        0, 0, 0,
        Math.cos(a0) * MAX_RADIUS, 0, Math.sin(a0) * MAX_RADIUS,
        Math.cos(a1) * MAX_RADIUS, 0, Math.sin(a1) * MAX_RADIUS,
      ]);
      geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
      const mat = new THREE.MeshBasicMaterial({
        color: RADAR,
        transparent: true,
        opacity: 0.22 * (1 - i / SLICES),
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      sweep.add(new THREE.Mesh(geo, mat));
    }
    world.add(sweep);

    /* pulsing "ping" ring, echoing outward from the ego marker */
    const pingGeo = new THREE.RingGeometry(1, 1.05, 48);
    const pingMat = new THREE.MeshBasicMaterial({
      color: LIDAR,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ping = new THREE.Mesh(pingGeo, pingMat);
    ping.rotation.x = -Math.PI / 2;
    ping.position.y = 0.01;
    world.add(ping);

    let targetTiltX = 0;
    let targetTiltY = 0;

    window.addEventListener("pointermove", (e) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      targetTiltY = nx * 0.5;
      targetTiltX = ny * 0.2;
    });

    function onResize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    window.addEventListener("resize", onResize);

    let tiltX = 0;
    let tiltY = 0;
    let sweepAngle = 0;
    let pingT = 0;

    function renderFrame(dt) {
      sweepAngle += dt * 0.6;
      sweep.rotation.y = sweepAngle;

      boxes.forEach((b) => {
        b.angle += b.speed * dt;
        b.mesh.position.x = Math.cos(b.angle) * b.radius;
        b.mesh.position.z = Math.sin(b.angle) * b.radius;
      });

      pingT = (pingT + dt * 0.18) % 1;
      const pingR = pingT * MAX_RADIUS;
      ping.scale.setScalar(Math.max(pingR, 0.001));
      pingMat.opacity = 0.5 * (1 - pingT);

      tiltX += (targetTiltX - tiltX) * 0.04;
      tiltY += (targetTiltY - tiltY) * 0.04;
      camera.position.x = camBase.x + tiltY * 4;
      camera.position.y = camBase.y - tiltX * 3;
      camera.lookAt(0, 0, -1.5);

      renderer.render(scene, camera);
    }

    if (reduceMotion) {
      renderFrame(0);
    } else {
      let last = performance.now();
      (function loop(now) {
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        renderFrame(dt);
        requestAnimationFrame(loop);
      })(last);
    }
  }
})();
