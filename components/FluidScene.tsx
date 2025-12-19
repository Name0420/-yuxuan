import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HandStats } from '../types';

// Physics Pass: Simulates the fluid flow
const simulationVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const simulationFragmentShader = `
  uniform sampler2D uCurrentState;
  uniform vec2 uPoints[24]; 
  uniform float uAspect;
  uniform float uViscosity;
  uniform float uForce;
  uniform float uRadius;
  uniform float uIsBroken; // 0.0 or 1.0

  varying vec2 vUv;

  void main() {
    // If broken, stop fluid simulation
    if (uIsBroken > 0.5) {
        gl_FragColor = vec4(0.0);
        return;
    }

    vec2 uv = vUv;
    vec4 state = texture2D(uCurrentState, uv);
    state *= uViscosity; 

    float totalForce = 0.0;
    
    for (int i = 0; i < 24; i++) {
        vec2 p = uPoints[i];
        if (p.x < 0.0 || p.x > 1.0) continue;
        vec2 diff = uv - p;
        diff.x *= uAspect;
        float dist = length(diff);
        float brush = smoothstep(uRadius, 0.0, dist);
        brush = pow(brush, 2.0);
        totalForce += brush;
    }
      
    state.r += totalForce * uForce;
    state.r = clamp(state.r, 0.0, 5.0);
    gl_FragColor = state;
  }
`;

// Visual Pass: Includes Liquid, Glass, Realistic Cracks, and Tumbling Shards
const displayVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const displayFragmentShader = `
  uniform sampler2D uSimulation;
  uniform sampler2D uCamera;
  uniform float uDistortionStrength;
  uniform float uTime;
  uniform vec2 uResolution;
  
  // Game State Uniforms
  uniform float uCrackProgress; // 0 to 1
  uniform float uIsBroken;      // 0 or 1
  uniform float uShatterTime;   // Seconds since break
  uniform float uLevel;         // 1, 2, 3...

  varying vec2 vUv;

  // --- UTILS ---
  vec2 hash2( vec2 p ) {
      return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);
  }
  
  vec3 voronoi( in vec2 x ) {
      vec2 n = floor(x);
      vec2 f = fract(x);
      vec2 mg, mr;
      float md = 8.0;
      vec2 cellId = vec2(0.0);
      vec2 cellCenter = vec2(0.0);
      
      for( int j=-1; j<=1; j++ )
      for( int i=-1; i<=1; i++ ) {
          vec2 g = vec2(float(i),float(j));
          vec2 o = hash2( n + g );
          vec2 r = g + o - f;
          float d = dot(r,r);
          if( d<md ) {
              md = d;
              mr = r;
              mg = g;
              cellId = n + g;
              cellCenter = o; 
          }
      }
      
      md = 8.0;
      for( int j=-2; j<=2; j++ )
      for( int i=-2; i<=2; i++ ) {
          vec2 g = vec2(float(i),float(j));
          vec2 o = hash2( n + g );
          vec2 r = g + o - f;
          if( dot(mr-r,mr-r)>0.00001 )
          md = min( md, dot( 0.5*(mr+r), normalize(r-mr) ) );
      }
      return vec3( md, cellId.x + cellId.y * 10.0, cellCenter.x );
  }

  void main() {
    vec2 uv = vUv;
    vec2 camUv = uv;
    camUv.x = 1.0 - camUv.x; // Mirror camera

    // --- THEME COLORS ---
    vec3 themeTint = vec3(0.9, 0.95, 1.0); // Level 1: Glass
    vec3 themeHighlight = vec3(1.0, 1.0, 1.0);
    
    if (uLevel > 1.5) {
       themeTint = vec3(1.0, 0.6, 0.3); // Level 2: Magma/Gold
       themeHighlight = vec3(1.0, 0.8, 0.4);
    }
    if (uLevel > 2.5) {
       themeTint = vec3(0.4, 1.0, 0.6); // Level 3: Toxic/Cyber
       themeHighlight = vec3(0.6, 1.0, 0.8);
    }

    // --- 1. SHATTER LOGIC (Falling Shards) ---
    if (uIsBroken > 0.5) {
        vec2 grid = uv * 6.0; 
        vec3 v = voronoi(grid);
        float id = v.y; 
        vec2 rand = hash2(vec2(id, id * 5.2));
        
        float gravity = 9.8;
        float fallSpeed = 0.5 + rand.y * 1.5;
        
        float t = uShatterTime * 1.5; 
        float dropY = 0.5 * gravity * t * t * fallSpeed * 0.1;
        
        vec2 glassUV = uv;
        float noise = hash2(vec2(uv.x * 2.0, 0.0)).x;
        float localDrop = dropY * (0.8 + 0.4 * noise);
        
        glassUV.y += localDrop;
        
        if (glassUV.y > 1.0) {
            gl_FragColor = vec4(texture2D(uCamera, camUv).rgb, 1.0);
            return;
        }
        
        vec2 fallingCamUv = vec2(1.0 - glassUV.x, glassUV.y);
        vec3 bg = texture2D(uCamera, camUv).rgb; 
        vec3 glassContent = texture2D(uCamera, fallingCamUv).rgb; 
        
        vec3 vBroken = voronoi(glassUV * 6.0);
        float border = smoothstep(0.05, 0.0, vBroken.x);
        
        vec3 glassColor = mix(glassContent, themeTint, 0.3); 
        glassColor += vec3(border) * themeHighlight;
        
        gl_FragColor = vec4(glassColor, 1.0);
        return;
    }

    // --- 2. LIQUID & GROWING CRACKS ---
    float height = texture2D(uSimulation, uv).r;

    vec2 size = vec2(1.0/uResolution.x, 0.0);
    float hRight = texture2D(uSimulation, uv + size.xy).r;
    float hUp = texture2D(uSimulation, uv + size.yx).r;
    vec2 normal = vec2(hRight - height, hUp - height) * 15.0; 
    
    // Crack Growth
    float crackAlpha = 0.0;
    if (uCrackProgress > 0.0) {
        vec3 v1 = voronoi(uv * 4.0);
        vec3 v2 = voronoi(uv * 8.0 + 10.0);
        float edge = min(v1.x, v2.x);
        float noiseVal = hash2(uv * 2.0).x;
        
        float crackThickness = 0.015 * uCrackProgress;
        float crackVisibility = smoothstep(crackThickness, 0.0, edge);
        
        // Spread logic
        float mask = smoothstep(1.0 - uCrackProgress * 1.2, 1.0 - uCrackProgress * 1.2 + 0.2, noiseVal);
        crackAlpha = crackVisibility * mask;
        
        if (crackAlpha > 0.1) {
            normal += (hash2(uv * 50.0) - 0.5) * 5.0 * crackAlpha;
        }
    }

    vec2 distortedUv = camUv - normal * uDistortionStrength;
    vec3 col = texture2D(uCamera, distortedUv).rgb;

    vec3 lightDir = normalize(vec3(-0.5, 0.8, 1.0));
    vec3 surfaceNormal = normalize(vec3(normal * 3.0, 1.0));
    float specular = pow(max(dot(reflect(-lightDir, surfaceNormal), vec3(0,0,1)), 0.0), 20.0);
    
    // Apply theme tint to specular/liquid areas
    col += themeTint * specular * 0.6; 
    
    if (crackAlpha > 0.0) {
        col = mix(col, themeHighlight, crackAlpha * 0.8);
        col += themeHighlight * crackAlpha * uCrackProgress * 0.5;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

interface FluidSceneProps {
  handStats: HandStats;
  videoElement: HTMLVideoElement;
  pointsRef?: React.MutableRefObject<Float32Array>;
}

const FluidScene: React.FC<FluidSceneProps> = ({ handStats, videoElement, pointsRef }) => {
  const { size, gl } = useThree();
  
  const videoTexture = useMemo(() => {
    const tex = new THREE.VideoTexture(videoElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }, [videoElement]);

  const displayMaterialRef = useRef<THREE.ShaderMaterial>(null);
  const smoothedPoints = useRef<THREE.Vector2[]>(
    Array(24).fill(null).map(() => new THREE.Vector2(-1, -1))
  );

  const [targetA, targetB] = useMemo(() => {
    const options = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    const tA = new THREE.WebGLRenderTarget(size.width, size.height, options);
    const tB = new THREE.WebGLRenderTarget(size.width, size.height, options);
    return [tA, tB];
  }, [size]);

  const simScene = useMemo(() => new THREE.Scene(), []);
  const simCamera = useMemo(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), []);
  const simMesh = useMemo(() => {
    const geom = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: simulationVertexShader,
      fragmentShader: simulationFragmentShader,
      uniforms: {
        uCurrentState: { value: null },
        uPoints: { value: new Array(24).fill(new THREE.Vector2(0,0)) },
        uAspect: { value: size.width / size.height },
        uViscosity: { value: 0.96 }, 
        uForce: { value: 0.5 },
        uRadius: { value: 0.045 },
        uIsBroken: { value: 0.0 },
      },
    });
    return new THREE.Mesh(geom, mat);
  }, [size.width, size.height]);

  useEffect(() => {
    simScene.add(simMesh);
    return () => { simScene.remove(simMesh); };
  }, [simScene, simMesh]);

  const targets = useRef({ read: targetB, write: targetA });

  useFrame(({ gl, clock }) => {
    const simMat = simMesh.material as THREE.ShaderMaterial;
    
    // --- LERP SMOOTHING ---
    if (pointsRef && pointsRef.current) {
        const raw = pointsRef.current;
        const lerpFactor = 0.25;
        for (let i = 0; i < 24; i++) {
            const targetX = raw[i * 2];
            const targetY = raw[i * 2 + 1];
            if (targetX < 0) {
                smoothedPoints.current[i].set(-1, -1);
                continue;
            }
            if (smoothedPoints.current[i].x < 0) {
                smoothedPoints.current[i].set(targetX, targetY);
            } else {
                smoothedPoints.current[i].lerp(new THREE.Vector2(targetX, targetY), lerpFactor);
            }
        }
    }

    simMat.uniforms.uPoints.value = smoothedPoints.current;
    simMat.uniforms.uAspect.value = size.width / size.height;
    simMat.uniforms.uRadius.value = 0.04 + (handStats.zoomLevel * 0.01);
    simMat.uniforms.uIsBroken.value = handStats.isBroken ? 1.0 : 0.0;

    // 1. Render Simulation
    simMat.uniforms.uCurrentState.value = targets.current.read.texture;
    gl.setRenderTarget(targets.current.write);
    gl.render(simScene, simCamera);
    
    // 2. Render Visuals
    gl.setRenderTarget(null);
    if (displayMaterialRef.current && displayMaterialRef.current.uniforms) {
      displayMaterialRef.current.uniforms.uSimulation.value = targets.current.write.texture;
      displayMaterialRef.current.uniforms.uTime.value = clock.getElapsedTime();
      displayMaterialRef.current.uniforms.uCrackProgress.value = handStats.crackProgress || 0;
      displayMaterialRef.current.uniforms.uIsBroken.value = handStats.isBroken ? 1.0 : 0.0;
      displayMaterialRef.current.uniforms.uShatterTime.value = handStats.shatterTime || 0;
      displayMaterialRef.current.uniforms.uLevel.value = handStats.level || 1;
      
      if (videoTexture) videoTexture.needsUpdate = true;
    }

    // 3. Swap
    const temp = targets.current.read;
    targets.current.read = targets.current.write;
    targets.current.write = temp;
  });

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={displayMaterialRef}
        vertexShader={displayVertexShader}
        fragmentShader={displayFragmentShader}
        uniforms={{
          uSimulation: { value: null },
          uCamera: { value: videoTexture },
          uDistortionStrength: { value: 0.9 },
          uTime: { value: 0 },
          uResolution: { value: new THREE.Vector2(size.width, size.height) },
          uCrackProgress: { value: 0 },
          uIsBroken: { value: 0 },
          uShatterTime: { value: 0 },
          uLevel: { value: 1 },
        }}
      />
    </mesh>
  );
};

export default FluidScene;