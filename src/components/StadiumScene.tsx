import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export const StadiumScene: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallbackImage, setFallbackImage] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setFallbackImage(true);
      return;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setFallbackImage(true);
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererInfo);

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 420;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x03060c, 0.022);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 160);
    camera.position.set(0, 14, 24);
    camera.lookAt(0, 0, 0);

    const disposables: { dispose: () => void }[] = [];

    // Pitch base with mowed stripes canvas texture
    const pitchCanvas = document.createElement('canvas');
    pitchCanvas.width = 512;
    pitchCanvas.height = 512;
    const ctx = pitchCanvas.getContext('2d');
    if (ctx) {
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#0d3b24' : '#11482c';
        ctx.fillRect((i * 512) / 16, 0, 512 / 16, 512);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, 476, 476);
      ctx.beginPath();
      ctx.moveTo(256, 18);
      ctx.lineTo(256, 494);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(256, 256, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(18, 150, 74, 212);
      ctx.strokeRect(420, 150, 74, 212);
    }
    const pitchTexture = new THREE.CanvasTexture(pitchCanvas);
    pitchTexture.colorSpace = THREE.SRGBColorSpace;
    const pitchGeo = new THREE.PlaneGeometry(24, 15);
    const pitchMat = new THREE.MeshStandardMaterial({ map: pitchTexture, roughness: 0.85, metalness: 0.05 });
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
    pitchMesh.rotation.x = -Math.PI / 2;
    scene.add(pitchMesh);
    disposables.push(pitchTexture, pitchGeo, pitchMat);

    // Goalposts
    const postMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const postGeo = new THREE.BoxGeometry(0.14, 1.1, 3.2);
    const leftGoal = new THREE.Mesh(postGeo, postMat);
    leftGoal.position.set(-11.2, 0.55, 0);
    const rightGoal = new THREE.Mesh(postGeo, postMat);
    rightGoal.position.set(11.2, 0.55, 0);
    scene.add(leftGoal, rightGoal);
    disposables.push(postMat, postGeo);

    // Stadium bowl stands
    const standGeo = new THREE.BoxGeometry(27, 4.2, 3.6);
    const standMat = new THREE.MeshStandardMaterial({ color: 0x101725, roughness: 0.9 });
    const northStand = new THREE.Mesh(standGeo, standMat);
    northStand.position.set(0, 2.1, -10.2);
    const southStand = new THREE.Mesh(standGeo, standMat);
    southStand.position.set(0, 2.1, 10.2);
    scene.add(northStand, southStand);
    disposables.push(standGeo, standMat);

    const sideGeo = new THREE.BoxGeometry(3.6, 4.2, 19);
    const westStand = new THREE.Mesh(sideGeo, standMat);
    westStand.position.set(-14.6, 2.1, 0);
    const eastStand = new THREE.Mesh(sideGeo, standMat);
    eastStand.position.set(14.6, 2.1, 0);
    scene.add(westStand, eastStand);
    disposables.push(sideGeo);

    // Crowd bokeh particle lights
    const crowdCount = isSoftwareGl ? 600 : 1800;
    const positions = new Float32Array(crowdCount * 3);
    const colors = new Float32Array(crowdCount * 3);
    const lime = new THREE.Color(0xdfff00);
    const cyan = new THREE.Color(0x52e0ff);
    const white = new THREE.Color(0xe6edf7);

    for (let i = 0; i < crowdCount; i++) {
      const side = i % 4;
      let x = 0;
      let z = 0;
      const tier = Math.random();
      if (side === 0) {
        x = (Math.random() - 0.5) * 26;
        z = -8.6 - tier * 3.4;
      } else if (side === 1) {
        x = (Math.random() - 0.5) * 26;
        z = 8.6 + tier * 3.4;
      } else if (side === 2) {
        x = -12.8 - tier * 3.4;
        z = (Math.random() - 0.5) * 18;
      } else {
        x = 12.8 + tier * 3.4;
        z = (Math.random() - 0.5) * 18;
      }
      positions[i * 3] = x;
      positions[i * 3 + 1] = 1.2 + tier * 3.4;
      positions[i * 3 + 2] = z;

      const c = i % 9 === 0 ? lime : i % 5 === 0 ? cyan : white;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const crowdGeo = new THREE.BufferGeometry();
    crowdGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    crowdGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const crowdMat = new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, opacity: 0.78 });
    const crowdPoints = new THREE.Points(crowdGeo, crowdMat);
    scene.add(crowdPoints);
    disposables.push(crowdGeo, crowdMat);

    // 4 Corner Floodlight Towers
    const towerGeo = new THREE.CylinderGeometry(0.18, 0.26, 11, 8);
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    const headGeo = new THREE.BoxGeometry(1.8, 0.9, 0.4);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    disposables.push(towerGeo, towerMat, headGeo, headMat);

    const corners: [number, number][] = [
      [-13.5, -9.5],
      [13.5, -9.5],
      [-13.5, 9.5],
      [13.5, 9.5],
    ];
    for (const [cx, cz] of corners) {
      const tower = new THREE.Mesh(towerGeo, towerMat);
      tower.position.set(cx, 5.5, cz);
      scene.add(tower);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(cx, 11.2, cz);
      head.lookAt(0, 0, 0);
      scene.add(head);

      const spot = new THREE.SpotLight(0xeef6ff, 26, 48, Math.PI / 4, 0.6, 1.2);
      spot.position.set(cx, 11.2, cz);
      spot.target.position.set(0, 0, 0);
      scene.add(spot, spot.target);
    }

    scene.add(new THREE.AmbientLight(0x94a3b8, 0.8));

    let animId = 0;
    let visible = true;
    let angle = 0.25;
    let lastTime = performance.now();

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const ro = new ResizeObserver(() => {
      if (!renderer || !container) return;
      const w = container.clientWidth || 900;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const renderLoop = (now: number) => {
      animId = requestAnimationFrame(renderLoop);
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      if (!visible || !renderer) return;

      angle += dt * (isSoftwareGl ? 0.025 : 0.055);
      camera.position.x = Math.sin(angle) * 19;
      camera.position.z = Math.cos(angle) * 21;
      camera.position.y = 11.5 + Math.sin(angle * 0.7) * 1.4;
      camera.lookAt(0, 0.4, 0);
      renderer.render(scene, camera);
    };

    if (isSoftwareGl) {
      renderer.render(scene, camera);
    }
    animId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(animId);
      io.disconnect();
      ro.disconnect();
      for (const item of disposables) item.dispose();
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallbackImage) {
    return (
      <img
        src="/src/assets/images/stadium_hero_backdrop_1796680163233.jpg"
        alt="GoalLive stadium pitch at night"
        className="h-full w-full object-cover opacity-55"
      />
    );
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <img
        src="/src/assets/images/stadium_hero_backdrop_1796680163233.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-lighten"
      />
    </div>
  );
};
