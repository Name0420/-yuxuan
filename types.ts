export interface HandStats {
  x: number;
  y: number;
  pinchDistance: number;
  isPinching: boolean;
  zoomLevel: number; // 0 to 1 based on pinch or z-depth
  fingers: { x: number; y: number }[]; // Visual/UI coordinates
  pointsData?: Float32Array; // Raw flat array for shader [x1, y1, x2, y2...]
  
  // Game State for Breaking Screen
  isFist?: boolean; // Are hands currently fists?
  crackProgress?: number; // 0 to 1 (based on target time)
  isBroken?: boolean; // Has the screen shattered?
  shatterTime?: number; // Time since break (for animation)
  
  // Progression
  level?: number;
  targetCrackTime?: number;
}

export interface SimulationConfig {
  viscosity: number; // 0.9 to 0.999
  radius: number;
  intensity: number;
}