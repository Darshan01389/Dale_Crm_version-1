import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * NeuralBrainBackground
 * Premium, futuristic 3D animated AI Neural Brain with:
 * - Dual-hemisphere parametric brain point cloud with cortical gyri folds
 * - Synaptic neural network connection lines
 * - Firing neural impulses (action potentials)
 * - Rotating gyroscopic holographic rings with telemetry markers
 * - Ambient floating particles
 * - Interactive mouse parallax movement
 * - High-performance WebGL renderer with graceful 2D canvas fallback
 */
const NeuralBrainBackground = () => {
  const mountRef = useRef(null);
  const [hasWebGL, setHasWebGL] = useState(true);

  useEffect(() => {
    // 1. Detect WebGL capability
    const checkWebGL = () => {
      try {
        const canvas = document.createElement('canvas');
        return !!(
          window.WebGLRenderingContext &&
          (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
        );
      } catch (e) {
        return false;
      }
    };

    if (!checkWebGL()) {
      setHasWebGL(false);
      return;
    }

    const container = mountRef.current;
    if (!container) return;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    // 2. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030712, 0.08);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 6.2);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);
      container.appendChild(renderer.domElement);
    } catch (err) {
      console.warn('WebGL init failed, using fallback:', err);
      setHasWebGL(false);
      return;
    }

    // 3. Generate Glowing Dot Texture
    const createGlowTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
      gradient.addColorStop(0.2, 'rgba(56, 189, 248, 0.9)');
      gradient.addColorStop(0.5, 'rgba(129, 140, 248, 0.4)');
      gradient.addColorStop(0.8, 'rgba(99, 102, 241, 0.1)');
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      const texture = new THREE.CanvasTexture(canvas);
      return texture;
    };
    const glowTexture = createGlowTexture();

    // 4. Brain Group
    const brainGroup = new THREE.Group();
    scene.add(brainGroup);

    // 5. Generate Procedural Neural Brain Coordinates
    const nodeCount = 1350;
    const positions = new Float32Array(nodeCount * 3);
    const colors = new Float32Array(nodeCount * 3);
    const nodeVectors = [];

    // Colors: Electric Cyan, Neon Purple, Bright Indigo, Highlight White
    const colorCyan = new THREE.Color(0x00f0ff);
    const colorIndigo = new THREE.Color(0x6366f1);
    const colorPurple = new THREE.Color(0xa855f7);
    const colorWhite = new THREE.Color(0xffffff);

    let idx = 0;
    for (let i = 0; i < nodeCount; i++) {
      // Hemisphere selection: left (-1) or right (+1)
      const hemisphere = i % 2 === 0 ? 1 : -1;

      // Spherical parameter space
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);

      // Anatomical brain shape deformation
      // Hemispheres are slightly flattened laterally, elongated anterior-posterior
      let x = Math.sin(phi) * Math.cos(theta);
      let y = Math.sin(phi) * Math.sin(theta);
      let z = Math.cos(phi);

      // Cortical fold wrinkles (gyri and sulci)
      const wrinkle =
        0.12 * Math.sin(5.5 * y) * Math.cos(6.0 * z) +
        0.08 * Math.cos(7.0 * x) * Math.sin(4.0 * y);

      // Anatomical lobe scaling
      const radius = 1.35 + wrinkle;

      // Hemisphere gap & positioning
      let px = hemisphere * (Math.abs(x) * 1.05 + 0.16) * radius * 0.95;
      let py = (y * 0.92 + 0.1) * radius;
      let pz = (z * 1.25 - 0.05) * radius;

      // Taper bottom towards brainstem & cerebellum
      if (py < -0.3) {
        px *= 0.85;
        pz *= 0.88;
      }

      positions[idx] = px;
      positions[idx + 1] = py;
      positions[idx + 2] = pz;

      nodeVectors.push(new THREE.Vector3(px, py, pz));

      // Color distribution based on height & hemisphere
      const mixRatio = (py + 1.2) / 2.4;
      const nodeColor = new THREE.Color();
      if (Math.random() > 0.93) {
        nodeColor.copy(colorWhite);
      } else if (mixRatio > 0.6) {
        nodeColor.lerpColors(colorCyan, colorIndigo, Math.random());
      } else {
        nodeColor.lerpColors(colorIndigo, colorPurple, mixRatio);
      }

      colors[idx] = nodeColor.r;
      colors[idx + 1] = nodeColor.g;
      colors[idx + 2] = nodeColor.b;

      idx += 3;
    }

    const brainGeometry = new THREE.BufferGeometry();
    brainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    brainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const brainMaterial = new THREE.PointsMaterial({
      size: 0.1,
      vertexColors: true,
      map: glowTexture,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const brainPoints = new THREE.Points(brainGeometry, brainMaterial);
    brainGroup.add(brainPoints);

    // 6. Neural Network Connection Lines
    const connectionPositions = [];
    const connectionColors = [];
    const maxDistance = 0.38;
    const maxConnectionsPerNode = 4;

    for (let i = 0; i < nodeVectors.length; i++) {
      let connections = 0;
      const vA = nodeVectors[i];

      for (let j = i + 1; j < nodeVectors.length; j++) {
        const vB = nodeVectors[j];
        const dist = vA.distanceTo(vB);

        if (dist < maxDistance && connections < maxConnectionsPerNode) {
          connectionPositions.push(vA.x, vA.y, vA.z);
          connectionPositions.push(vB.x, vB.y, vB.z);

          // Alpha fade by distance
          const lineAlpha = 1.0 - dist / maxDistance;
          const lineColor = new THREE.Color().lerpColors(colorCyan, colorPurple, (vA.y + 1) / 2);

          connectionColors.push(lineColor.r * lineAlpha, lineColor.g * lineAlpha, lineColor.b * lineAlpha);
          connectionColors.push(lineColor.r * lineAlpha, lineColor.g * lineAlpha, lineColor.b * lineAlpha);

          connections++;
        }
      }
    }

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(connectionPositions, 3)
    );
    lineGeometry.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(connectionColors, 3)
    );

    const lineMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const brainLines = new THREE.LineSegments(lineGeometry, lineMaterial);
    brainGroup.add(brainLines);

    // 7. Dynamic Firing Synaptic Impulses (Action Potentials)
    const impulseCount = 45;
    const impulsePositions = new Float32Array(impulseCount * 3);
    const impulseIndices = [];

    for (let i = 0; i < impulseCount; i++) {
      const rndIdx = Math.floor(Math.random() * (connectionPositions.length / 6)) * 6;
      impulseIndices.push({
        startIndex: rndIdx,
        progress: Math.random(),
        speed: 0.008 + Math.random() * 0.015,
      });
      impulsePositions[i * 3] = connectionPositions[rndIdx] || 0;
      impulsePositions[i * 3 + 1] = connectionPositions[rndIdx + 1] || 0;
      impulsePositions[i * 3 + 2] = connectionPositions[rndIdx + 2] || 0;
    }

    const impulseGeometry = new THREE.BufferGeometry();
    impulseGeometry.setAttribute('position', new THREE.BufferAttribute(impulsePositions, 3));

    const impulseMaterial = new THREE.PointsMaterial({
      size: 0.16,
      color: 0x38bdf8,
      map: glowTexture,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const impulsePoints = new THREE.Points(impulseGeometry, impulseMaterial);
    brainGroup.add(impulsePoints);

    // 8. Rotating Holographic Gyroscopic Circles / Radar Rings
    const ringsGroup = new THREE.Group();
    scene.add(ringsGroup);

    const createHoloRing = (radius, tiltX, tiltZ, colorHex, dashed = false) => {
      const curve = new THREE.EllipseCurve(0, 0, radius, radius, 0, 2 * Math.PI, false, 0);
      const points = curve.getPoints(dashed ? 80 : 120);
      const ringGeom = new THREE.BufferGeometry().setFromPoints(points);

      const ringMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: dashed ? 0.35 : 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const line = new THREE.LineLoop(ringGeom, ringMat);
      line.rotation.x = tiltX;
      line.rotation.z = tiltZ;
      return line;
    };

    const ring1 = createHoloRing(2.4, Math.PI / 3, 0.2, 0x00f0ff);
    const ring2 = createHoloRing(2.8, -Math.PI / 4, -0.3, 0x818cf8, true);
    const ring3 = createHoloRing(3.2, Math.PI / 2.2, 0.5, 0xa855f7);

    ringsGroup.add(ring1);
    ringsGroup.add(ring2);
    ringsGroup.add(ring3);

    // Add satellite telemetry markers around ring 1
    const markerCount = 12;
    const markerPositions = new Float32Array(markerCount * 3);
    for (let i = 0; i < markerCount; i++) {
      const angle = (i / markerCount) * Math.PI * 2;
      markerPositions[i * 3] = Math.cos(angle) * 2.4;
      markerPositions[i * 3 + 1] = Math.sin(angle) * 2.4;
      markerPositions[i * 3 + 2] = 0;
    }
    const markerGeom = new THREE.BufferGeometry();
    markerGeom.setAttribute('position', new THREE.BufferAttribute(markerPositions, 3));
    const markerMat = new THREE.PointsMaterial({
      size: 0.12,
      color: 0x00f0ff,
      map: glowTexture,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
    });
    const ringMarkers = new THREE.Points(markerGeom, markerMat);
    ring1.add(ringMarkers);

    // 9. Floating Ambient Space Particles
    const starCount = 220;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount * 3; i += 3) {
      starPositions[i] = (Math.random() - 0.5) * 16;
      starPositions[i + 1] = (Math.random() - 0.5) * 12;
      starPositions[i + 2] = (Math.random() - 0.5) * 10 - 2;

      const starCol = Math.random() > 0.5 ? colorCyan : colorPurple;
      starColors[i] = starCol.r;
      starColors[i + 1] = starCol.g;
      starColors[i + 2] = starCol.b;
    }

    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeom.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

    const starMat = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      map: glowTexture,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const starPoints = new THREE.Points(starGeom, starMat);
    scene.add(starPoints);

    // 10. Mouse Interaction & Responsive Parallax
    let mouseX = 0;
    let mouseY = 0;
    let targetX = 0;
    let targetY = 0;

    const handleMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;

      // Adjust camera distance on small screens to keep brain centered
      if (width < 768) {
        camera.position.z = 7.5;
        brainGroup.position.set(0, 0.4, 0);
        ringsGroup.position.set(0, 0.4, 0);
      } else {
        // Desktop: shift slightly to the left so it anchors the hero text gracefully
        camera.position.z = 6.0;
        brainGroup.position.set(-0.85, 0.1, 0);
        ringsGroup.position.set(-0.85, 0.1, 0);
      }

      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    // 11. Main Animation Loop
    let animationFrameId;
    let clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      const elapsedTime = clock.getElapsedTime();

      // Smooth mouse lerp
      targetX += (mouseX - targetX) * 0.04;
      targetY += (mouseY - targetY) * 0.04;

      // Rotate brain smoothly with subtle breathing & mouse parallax
      brainGroup.rotation.y = elapsedTime * 0.15 + targetX * 0.45;
      brainGroup.rotation.x = Math.sin(elapsedTime * 0.35) * 0.08 + targetY * 0.35;
      brainGroup.position.y = (width < 768 ? 0.4 : 0.1) + Math.sin(elapsedTime * 0.8) * 0.08;

      // Counter-rotate holographic rings
      ring1.rotation.z = elapsedTime * 0.22;
      ring2.rotation.z = -elapsedTime * 0.16;
      ring3.rotation.z = elapsedTime * 0.11;

      ringsGroup.rotation.y = elapsedTime * 0.08 + targetX * 0.3;
      ringsGroup.rotation.x = targetY * 0.2;
      ringsGroup.position.y = brainGroup.position.y;

      // Animate firing synaptic impulses along neural pathways
      const impulsePosAttr = impulseGeometry.attributes.position;
      for (let i = 0; i < impulseCount; i++) {
        const item = impulseIndices[i];
        item.progress += item.speed;

        if (item.progress >= 1.0) {
          item.progress = 0;
          item.startIndex = Math.floor(Math.random() * (connectionPositions.length / 6)) * 6;
        }

        const idxA = item.startIndex;
        const idxB = item.startIndex + 3;

        if (connectionPositions[idxB] !== undefined) {
          const xA = connectionPositions[idxA];
          const yA = connectionPositions[idxA + 1];
          const zA = connectionPositions[idxA + 2];

          const xB = connectionPositions[idxB];
          const yB = connectionPositions[idxB + 1];
          const zB = connectionPositions[idxB + 2];

          impulsePosAttr.setXYZ(
            i,
            xA + (xB - xA) * item.progress,
            yA + (yB - yA) * item.progress,
            zA + (zB - zA) * item.progress
          );
        }
      }
      impulsePosAttr.needsUpdate = true;

      // Slow drift for background star particles
      starPoints.rotation.y = elapsedTime * 0.02;
      starPoints.rotation.x = -elapsedTime * 0.01;

      renderer.render(scene, camera);
    };

    animate();

    // 12. Cleanup
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);

      if (renderer) {
        renderer.dispose();
        if (renderer.domElement && renderer.domElement.parentNode) {
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        }
      }

      brainGeometry.dispose();
      brainMaterial.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      impulseGeometry.dispose();
      impulseMaterial.dispose();
      starGeom.dispose();
      starMat.dispose();
      glowTexture.dispose();
    };
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0">
      {/* 3D WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* 2D Graceful Fallback if WebGL is disabled or unsupported */}
      {!hasWebGL && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950 via-indigo-950/40 to-black">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_35%,rgba(56,189,248,0.15),transparent_60%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_65%,rgba(168,85,247,0.12),transparent_60%)]" />
          {/* Subtle animated grid */}
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage: `linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
                                linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px)`,
              backgroundSize: '40px 40px',
            }}
          />
        </div>
      )}

      {/* Ambient Lighting Gradients & Cyber Glows */}
      <div
        className="absolute -top-24 -left-24 w-[550px] h-[550px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.16) 0%, rgba(99, 102, 241, 0.08) 45%, transparent 70%)',
          filter: 'blur(80px)',
        }}
      />
      <div
        className="absolute -bottom-32 right-[-10%] w-[650px] h-[650px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(168, 85, 247, 0.18) 0%, rgba(59, 130, 246, 0.08) 50%, transparent 75%)',
          filter: 'blur(100px)',
        }}
      />
      <div
        className="absolute top-1/2 left-1/3 -translate-y-1/2 w-[400px] h-[400px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(0, 240, 255, 0.08) 0%, transparent 70%)',
          filter: 'blur(90px)',
        }}
      />

      {/* Futuristic Scanline / Noise Vignette Layer */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40 mix-blend-overlay"
        style={{
          backgroundImage: `radial-gradient(ellipse at center, transparent 0%, rgba(3, 7, 18, 0.7) 100%)`,
        }}
      />
    </div>
  );
};

export default NeuralBrainBackground;
