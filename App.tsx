import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { HandTrackingService } from './services/handTracking';
import FluidScene from './components/FluidScene';
import UIOverlay from './components/UIOverlay';
import { HandStats } from './types';
import { HandLandmarkerResult } from '@mediapipe/tasks-vision';

const INITIAL_STATS: HandStats = {
  x: 0.5,
  y: 0.5,
  pinchDistance: 0.0,
  isPinching: false,
  zoomLevel: 1.0,
  fingers: [],
  isFist: false,
  crackProgress: 0,
  isBroken: false,
  shatterTime: 0,
  level: 1,
  targetCrackTime: 3.0
};

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<HandStats>(INITIAL_STATS);
  const [videoReady, setVideoReady] = useState(false);
  const [level, setLevel] = useState(1);

  // Mutable ref for high-frequency tracking data
  const pointsRef = useRef<Float32Array>(new Float32Array(48).fill(-1)); 
  
  // Game Logic Refs
  const fistsHeldTimeRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const isBrokenRef = useRef(false);
  const breakStartTimeRef = useRef(0);

  // Difficulty scaling: Level 1 = 3s, Level 2 = 5s, Level 3 = 7s
  const getTargetTime = (lvl: number) => 3.0 + (lvl - 1) * 2.0;

  const resetGame = () => {
    isBrokenRef.current = false;
    fistsHeldTimeRef.current = 0;
    breakStartTimeRef.current = 0;
    setStats(prev => ({
        ...prev,
        isBroken: false,
        crackProgress: 0,
        shatterTime: 0,
        level: level,
        targetCrackTime: getTargetTime(level)
    }));
  };

  const nextLevel = () => {
    setLevel(prev => {
        const newLevel = prev + 1;
        // Reset game state but with new level
        isBrokenRef.current = false;
        fistsHeldTimeRef.current = 0;
        breakStartTimeRef.current = 0;
        return newLevel;
    });
  };

  // Sync level state changes to stats
  useEffect(() => {
     setStats(prev => ({
        ...prev,
        level: level,
        targetCrackTime: getTargetTime(level)
     }));
  }, [level]);

  // Hand Logic Processing
  const processResults = (results: HandLandmarkerResult) => {
    const now = performance.now();
    const dt = (now - lastTimeRef.current) / 1000;
    lastTimeRef.current = now;

    // 1. Clear previous points data (set all to -1)
    pointsRef.current.fill(-1);
    const allUiFingers: {x: number, y: number}[] = [];
    let maxZoom = 0;
    let handCount = 0;
    let fistCount = 0;
    
    if (results.landmarks && results.landmarks.length > 0) {
      
      // Iterate through all detected hands (up to 2)
      results.landmarks.forEach((landmarks, handIndex) => {
        if (handIndex >= 2) return;
        handCount++;

        // Key Points for Fluid Interaction
        const keyPointsIndices = [
            4, 8, 12, 16, 20,       // Tips
            2, 5, 9, 13, 17,        // Knuckles/Palm
            0                       // Wrist
        ];

        // Fill shared buffer
        const offset = handIndex * 24; 
        for (let i = 0; i < keyPointsIndices.length; i++) {
            const idx = keyPointsIndices[i];
            // Mirroring: x = 1.0 - x
            pointsRef.current[offset + i * 2] = 1.0 - landmarks[idx].x;
            pointsRef.current[offset + i * 2 + 1] = 1.0 - landmarks[idx].y;
        }

        // --- FIST DETECTION ---
        // Check if fingertips are below knuckles (relative to wrist orientation)
        const wrist = landmarks[0];
        let curledFingers = 0;
        
        // Check Index (8), Middle (12), Ring (16), Pinky (20)
        [8, 12, 16, 20].forEach(tipIdx => {
            const knuckleIdx = tipIdx - 3; // e.g., 5 for 8
            const dTip = Math.hypot(landmarks[tipIdx].x - wrist.x, landmarks[tipIdx].y - wrist.y);
            const dKnuckle = Math.hypot(landmarks[knuckleIdx].x - wrist.x, landmarks[knuckleIdx].y - wrist.y);
            if (dTip < dKnuckle * 1.1) { // 1.1 tolerance
                curledFingers++;
            }
        });

        // Consider it a fist if 3+ fingers are curled
        if (curledFingers >= 3) {
            fistCount++;
        }

        // --- Stats Calculation ---
        const handFingers = [4, 8, 12, 16, 20].map(idx => ({
            x: 1.0 - landmarks[idx].x,
            y: 1.0 - landmarks[idx].y
        }));
        allUiFingers.push(...handFingers);

        // Zoom calc
        const middleMcp = landmarks[9];
        const handSize = Math.sqrt(
            Math.pow(wrist.x - middleMcp.x, 2) + 
            Math.pow(wrist.y - middleMcp.y, 2)
        );
        const handZoom = Math.min(Math.max(handSize * 6.0, 0.5), 3.0);
        if (handZoom > maxZoom) maxZoom = handZoom;
      });
    }

    // --- GAME LOOP LOGIC ---
    let crackProgress = 0;
    const targetTime = getTargetTime(level);
    
    // Only charge if NOT broken yet
    if (!isBrokenRef.current) {
        // Require 2 fists
        const areBothFists = handCount === 2 && fistCount === 2;

        if (areBothFists) {
            fistsHeldTimeRef.current += dt;
        } else {
            // Decay progress if released
            fistsHeldTimeRef.current = Math.max(0, fistsHeldTimeRef.current - dt * 2);
        }

        // Cap at Target Time
        crackProgress = Math.min(fistsHeldTimeRef.current / targetTime, 1.0);

        // Trigger Break
        if (crackProgress >= 1.0) {
            isBrokenRef.current = true;
            breakStartTimeRef.current = performance.now();
        }
    } else {
        // If broken, stay broken until user resets
        crackProgress = 1.0;
    }

    const shatterTime = isBrokenRef.current ? (performance.now() - breakStartTimeRef.current) / 1000 : 0;

    // Update React State
    setStats(prev => ({
      ...prev,
      zoomLevel: maxZoom > 0 ? maxZoom : 1.0,
      fingers: allUiFingers,
      pointsData: pointsRef.current,
      isFist: fistCount > 0,
      crackProgress: crackProgress,
      isBroken: isBrokenRef.current,
      shatterTime: shatterTime
    }));
  };

  useEffect(() => {
    const tracker = new HandTrackingService(processResults);
    
    const init = async () => {
      try {
        await tracker.initialize();
        if (videoRef.current) {
          // Attempt to get camera
          let stream;
          try {
            stream = await navigator.mediaDevices.getUserMedia({ 
              video: { 
                width: { ideal: 1280 }, 
                height: { ideal: 720 },
                facingMode: "user"
              } 
            });
          } catch (e) {
            console.warn("Ideal camera constraints failed, trying fallback...", e);
            stream = await navigator.mediaDevices.getUserMedia({ video: true });
          }

          videoRef.current.srcObject = stream;
          videoRef.current.oncanplay = () => {
             videoRef.current?.play().then(() => {
                tracker.start(videoRef.current!);
                setLoading(false);
                setVideoReady(true);
             }).catch(e => {
                console.error("Play failed", e);
                setLoading(false); 
                setVideoReady(true);
             });
          };
        }
      } catch (err: any) {
        console.error("Failed to init hand tracking", err);
        setError("Camera permission denied. Please allow camera access.");
        setLoading(false);
      }
    };

    init();
    return () => {
      tracker.stop();
    };
  }, []);

  return (
    <div className="relative w-screen h-screen bg-black overflow-hidden select-none">
      <video
        ref={videoRef}
        muted
        playsInline
        className="absolute top-0 left-0 opacity-0 pointer-events-none w-px h-px" 
      />

      {error && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/90 p-8 text-center">
            <h2 className="text-red-500 text-xl font-bold">{error}</h2>
        </div>
      )}

      <div className="absolute inset-0 z-0">
        <Canvas 
          camera={{ position: [0, 0, 1], fov: 60 }} 
          gl={{ antialias: false, preserveDrawingBuffer: true, alpha: false }}
          dpr={[1, 1.5]}
        >
          {videoReady && videoRef.current && (
            <FluidScene 
                handStats={stats} 
                videoElement={videoRef.current}
                pointsRef={pointsRef} 
            />
          )}
        </Canvas>
      </div>

      <UIOverlay 
        stats={stats} 
        loading={loading} 
        onReset={resetGame} 
        onNextLevel={nextLevel}
      />
    </div>
  );
}

export default App;