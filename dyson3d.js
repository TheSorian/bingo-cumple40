// Modelo 3D animado de una Dyson V8 en Three.js
(function (root) {
  root.mountDyson3D = function (canvas) {
    if (!root.THREE || !canvas) return { start() {}, stop() {} };
    const THREE = root.THREE;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 1.35, 6.2);
    camera.lookAt(0, 0.85, 0);

    // Iluminación de estudio
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.45);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const rimPink = new THREE.PointLight(0xff4d80, 2.2, 16);
    rimPink.position.set(-4, 3, -2);
    scene.add(rimPink);

    const rimTeal = new THREE.PointLight(0x00e0c0, 2.0, 16);
    rimTeal.position.set(4, 2, -2);
    scene.add(rimTeal);

    // Materiales Dyson V8
    const matNickel = new THREE.MeshStandardMaterial({ color: 0xc2c6d1, metalness: 0.78, roughness: 0.25 });
    const matDarkGrey = new THREE.MeshStandardMaterial({ color: 0x2a2d36, metalness: 0.45, roughness: 0.45 });
    const matWandViolet = new THREE.MeshStandardMaterial({ color: 0x7b3fe4, metalness: 0.75, roughness: 0.22 });
    const matCyclonePurple = new THREE.MeshStandardMaterial({ color: 0x6229c9, metalness: 0.68, roughness: 0.28 });
    const matRed = new THREE.MeshStandardMaterial({ color: 0xe6203b, metalness: 0.35, roughness: 0.35 });
    const matBlue = new THREE.MeshStandardMaterial({ color: 0x1b76ff, metalness: 0.4, roughness: 0.35 });
    const matClearBin = new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.1,
      metalness: 0.1,
    });

    // Grupo giratorio principal
    const stage = new THREE.Group();
    scene.add(stage);

    // Pedestal brillante
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.65, 0.16, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e1333, metalness: 0.6, roughness: 0.3 })
    );
    pedBase.position.y = -0.95;
    stage.add(pedBase);

    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.035, 16, 64),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = -0.87;
    stage.add(pedRing);

    const pedGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.02, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x00e0c0 })
    );
    pedGlow.rotation.x = Math.PI / 2;
    pedGlow.position.y = -0.86;
    stage.add(pedGlow);

    // Ensamblaje Dyson V8 (inclinada ligeramente hacia adelante como en exposición)
    const dyson = new THREE.Group();
    dyson.position.set(0, -0.78, 0);
    stage.add(dyson);

    // 1. Cabezal motorizado (en la base, y = 0..0.28)
    const headGroup = new THREE.Group();
    dyson.add(headGroup);

    const headBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.64), matDarkGrey);
    headBody.position.set(0, 0.12, 0.15);
    headGroup.add(headBody);

    const headTopClear = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.1, 0.42), matClearBin);
    headTopClear.position.set(0, 0.23, 0.22);
    headGroup.add(headTopClear);

    // Rodillo giratorio interno (azul + espirales rojas)
    const brushBar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1.2, 24), matBlue);
    brushBar.rotation.z = Math.PI / 2;
    brushBar.position.set(0, 0.11, 0.24);
    headGroup.add(brushBar);

    for (let i = -2; i <= 2; i++) {
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.015, 8, 20), matRed);
      stripe.rotation.y = Math.PI / 2;
      stripe.rotation.x = 0.4;
      stripe.position.set(i * 0.22, 0.11, 0.24);
      headGroup.add(stripe);
    }

    // Ruedas laterales
    [-0.68, 0.68].forEach((x) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 24), matDarkGrey);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.13, -0.05);
      headGroup.add(wheel);
    });

    // Cuello articulado del cabezal
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.28, 20), matDarkGrey);
    neck.position.set(0, 0.28, -0.08);
    neck.rotation.x = -0.35;
    headGroup.add(neck);

    // 2. Cuerpo inclinado (tubo + depósito + ciclones + empuñadura)
    const stick = new THREE.Group();
    stick.position.set(0, 0.34, -0.14);
    stick.rotation.x = -0.22; // inclinación elegante
    dyson.add(stick);

    // Tubo largo morado característico de la Dyson V8
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.85, 24), matWandViolet);
    wand.position.set(0, 0.92, 0);
    stick.add(wand);

    // Anillo rojo de acople
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.07, 24), matRed);
    collar.position.set(0, 1.84, 0);
    stick.add(collar);

    // Unidad principal (motor + depósito + ciclones)
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, 2.28, -0.06);
    stick.add(bodyGroup);

    // Depósito transparente cilíndrico
    const binOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.56, 32), matClearBin);
    binOuter.position.set(0, 0, 0.16);
    bodyGroup.add(binOuter);

    // Tapa inferior del depósito con pestillo rojo
    const binCap = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.04, 32), matDarkGrey);
    binCap.position.set(0, -0.28, 0.16);
    bodyGroup.add(binCap);

    const binRedLatch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.06), matRed);
    binRedLatch.position.set(0, -0.24, 0.43);
    bodyGroup.add(binRedLatch);

    // Malla interior metálica del depósito
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.46, 24), matNickel);
    shroud.position.set(0, 0.02, 0.16);
    bodyGroup.add(shroud);

    // Bloque ciclónico superior (cabezal gris + 12 miniciclones morados)
    const cycloneBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.18, 32), matNickel);
    cycloneBase.position.set(0, 0.34, 0.16);
    bodyGroup.add(cycloneBase);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.22, 12), matCyclonePurple);
      cone.position.set(Math.cos(ang) * 0.21, 0.47, 0.16 + Math.sin(ang) * 0.21);
      cone.rotation.z = -Math.cos(ang) * 0.22;
      cone.rotation.x = Math.sin(ang) * 0.22;
      bodyGroup.add(cone);
    }

    // Cono filtro HEPA trasero (azul/violeta)
    const hepa = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.22, 24), matCyclonePurple);
    hepa.rotation.x = Math.PI / 2;
    hepa.position.set(0, 0.38, -0.08);
    bodyGroup.add(hepa);

    // Empuñadura trasera tipo pistola + gatillo rojo + batería
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.5, 16), matDarkGrey);
    handle.position.set(0, 0.06, -0.16);
    handle.rotation.x = 0.28;
    bodyGroup.add(handle);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.07), matRed);
    trigger.position.set(0, 0.14, -0.08);
    trigger.rotation.x = 0.25;
    bodyGroup.add(trigger);

    const battery = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.32), matDarkGrey);
    battery.position.set(0, -0.22, -0.18);
    bodyGroup.add(battery);

    const batteryAccent = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.03, 0.33), matNickel);
    batteryAccent.position.set(0, -0.17, -0.18);
    bodyGroup.add(batteryAccent);

    // Partículas brillantes flotantes
    const sparkCount = 48;
    const sparkPos = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.1 + Math.random() * 1.1;
      sparkPos[i * 3] = Math.cos(a) * r;
      sparkPos[i * 3 + 1] = -0.6 + Math.random() * 3.4;
      sparkPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
    const sparks = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({ color: 0xffd166, size: 0.07, transparent: true, opacity: 0.85 })
    );
    stage.add(sparks);

    function resize() {
      const w = canvas.clientWidth || 360;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    }

    let rafId = null;
    let t0 = performance.now();

    function animate(now) {
      resize();
      const dt = (now - t0) / 1000;
      stage.rotation.y = dt * 0.95;
      dyson.position.y = -0.78 + Math.sin(dt * 2.2) * 0.06;
      brushBar.rotation.x = dt * 8;
      sparks.rotation.y = -dt * 0.35;
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    }

    return {
      start() {
        if (rafId !== null) return;
        t0 = performance.now();
        resize();
        rafId = requestAnimationFrame(animate);
      },
      stop() {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
    };
  };

  root.mountPuzzle3D = function (canvas) {
    if (!root.THREE || !canvas) return { start() {}, stop() {} };
    const THREE = root.THREE;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0.6, 5.4);
    camera.lookAt(0, 0.2, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
    keyLight.position.set(3, 5, 5);
    scene.add(keyLight);

    const rimCyan = new THREE.PointLight(0x00e0c0, 2.0, 16);
    rimCyan.position.set(-4, 2, -2);
    scene.add(rimCyan);

    const rimPink = new THREE.PointLight(0xff4d80, 1.8, 16);
    rimPink.position.set(4, 2, -2);
    scene.add(rimPink);

    // Generar textura del cuadro puzzle (cielo cian, skyline blanco, barco Seaport + rejilla de piezas)
    const texCanvas = document.createElement("canvas");
    texCanvas.width = 720;
    texCanvas.height = 520;
    const ctx = texCanvas.getContext("2d");

    // Cielo azul/cian degradado
    const sky = ctx.createLinearGradient(0, 0, 0, 520);
    sky.addColorStop(0, "#0a7296");
    sky.addColorStop(0.55, "#1fa3c7");
    sky.addColorStop(1, "#0f6e8c");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 720, 520);

    // Edificios skyline en blanco/cian claro
    const buildings = [
      [155, 115, 52, 235], [215, 145, 44, 205], [268, 130, 62, 220],
      [340, 95, 56, 255], [405, 150, 48, 200], [462, 125, 54, 225],
      [525, 165, 42, 185], [105, 175, 42, 175]
    ];
    buildings.forEach(([x, y, w, h], idx) => {
      ctx.fillStyle = idx % 2 === 0 ? "rgba(235,248,255,0.88)" : "rgba(200,236,248,0.75)";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "rgba(15,110,140,0.28)";
      for (let wy = y + 10; wy < y + h - 10; wy += 14) {
        for (let wx = x + 6; wx < x + w - 8; wx += 10) {
          ctx.fillRect(wx, wy, 5, 8);
        }
      }
    });

    // Mástiles de veleros
    ctx.strokeStyle = "rgba(240,252,255,0.8)";
    ctx.lineWidth = 2;
    [95, 125, 560, 595, 625].forEach((mx, i) => {
      ctx.beginPath();
      ctx.moveTo(mx, 345);
      ctx.lineTo(mx, 165 + (i % 2) * 28);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 14, 210 + (i % 2) * 18);
      ctx.lineTo(mx + 14, 210 + (i % 2) * 18);
      ctx.stroke();
    });

    // Barco de vapor Seaport en primer plano
    ctx.fillStyle = "rgba(245,252,255,0.95)";
    ctx.beginPath();
    ctx.moveTo(95, 365);
    ctx.lineTo(620, 365);
    ctx.lineTo(590, 405);
    ctx.lineTo(120, 405);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(150, 325, 410, 40);
    ctx.fillRect(185, 295, 320, 30);
    ctx.fillStyle = "#1980a3";
    for (let x = 165; x < 540; x += 26) {
      ctx.fillRect(x, 335, 16, 16);
      if (x < 485) ctx.fillRect(x + 25, 303, 14, 14);
    }

    // Rueda de paletas del barco
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(215, 378, 34, 0, Math.PI * 2);
    ctx.stroke();
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(215, 378);
      ctx.lineTo(215 + Math.cos(ang) * 34, 378 + Math.sin(ang) * 34);
      ctx.stroke();
    }

    // Agua reflejo
    ctx.fillStyle = "rgba(7,82,110,0.55)";
    ctx.fillRect(0, 405, 720, 115);
    ctx.strokeStyle = "rgba(220,248,255,0.35)";
    ctx.lineWidth = 2;
    for (let y = 418; y < 510; y += 14) {
      ctx.beginPath();
      ctx.moveTo(40 + (y % 28), y);
      ctx.lineTo(670 - (y % 20), y);
      ctx.stroke();
    }

    // Líneas sutiles de piezas de puzzle
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.4;
    const cols = 12, rows = 9;
    const cw = 720 / cols, ch = 520 / rows;
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      for (let r = 0; r < rows; r++) {
        const x = c * cw, y0 = r * ch, ym = y0 + ch / 2;
        const dir = (r + c) % 2 === 0 ? 1 : -1;
        ctx.moveTo(x, y0);
        ctx.lineTo(x, ym - 6);
        ctx.arc(x + dir * 5, ym, 6, dir > 0 ? Math.PI : 0, dir > 0 ? -Math.PI : Math.PI * 2, dir < 0);
        ctx.lineTo(x, y0 + ch);
      }
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      for (let c = 0; c < cols; c++) {
        const y = r * ch, x0 = c * cw, xm = x0 + cw / 2;
        const dir = (r + c) % 2 === 0 ? 1 : -1;
        ctx.moveTo(x0, y);
        ctx.lineTo(xm - 6, y);
        ctx.arc(xm, y + dir * 5, 6, dir > 0 ? -Math.PI / 2 : Math.PI / 2, dir > 0 ? Math.PI * 1.5 : -Math.PI * 1.5, dir < 0);
        ctx.lineTo(x0 + cw, y);
      }
      ctx.stroke();
    }

    const artTex = new THREE.CanvasTexture(texCanvas);
    artTex.anisotropy = 4;

    const stage = new THREE.Group();
    scene.add(stage);

    // Pedestal luminoso
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.7, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e1333, metalness: 0.6, roughness: 0.3 })
    );
    pedBase.position.y = -1.25;
    stage.add(pedBase);

    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.52, 0.032, 16, 64),
      new THREE.MeshBasicMaterial({ color: 0x00e0c0 })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = -1.17;
    stage.add(pedRing);

    // Cuadro enmarcado
    const frameGroup = new THREE.Group();
    frameGroup.position.set(0, 0.25, 0);
    stage.add(frameGroup);

    const matFrame = new THREE.MeshStandardMaterial({ color: 0xd9dee8, metalness: 0.85, roughness: 0.2 });
    const matBack = new THREE.MeshStandardMaterial({ color: 0x242834, metalness: 0.2, roughness: 0.7 });
    const matArt = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.35, metalness: 0.08 });

    const W = 2.9, H = 2.1, D = 0.1, B = 0.09;
    // Lámina frontal (y trasera)
    const artMesh = new THREE.Mesh(new THREE.BoxGeometry(W - B, H - B, 0.03), [
      matBack, matBack, matBack, matBack, artTex ? matArt : matBack, matBack
    ]);
    frameGroup.add(artMesh);

    // 4 listones plateados del marco
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(W + B, B, D), matFrame);
    topBar.position.y = H / 2;
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(W + B, B, D), matFrame);
    botBar.position.y = -H / 2;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(B, H + B, D), matFrame);
    leftBar.position.x = -W / 2;
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(B, H + B, D), matFrame);
    rightBar.position.x = W / 2;
    frameGroup.add(topBar, botBar, leftBar, rightBar);

    function resize() {
      const w = canvas.clientWidth || 360;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    }

    let rafId = null;
    let t0 = performance.now();
    function animate(now) {
      resize();
      const dt = (now - t0) / 1000;
      stage.rotation.y = dt * 0.85;
      frameGroup.position.y = 0.25 + Math.sin(dt * 2.0) * 0.06;
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    }

    return {
      start() {
        if (rafId !== null) return;
        t0 = performance.now();
        resize();
        rafId = requestAnimationFrame(animate);
      },
      stop() {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
    };
  };
})(typeof window !== "undefined" ? window : globalThis);
