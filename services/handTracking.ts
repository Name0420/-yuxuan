import { FilesetResolver, HandLandmarker, HandLandmarkerResult } from "@mediapipe/tasks-vision";

export class HandTrackingService {
  private handLandmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private lastVideoTime = -1;
  private requestRef: number | null = null;
  private onResults: (results: HandLandmarkerResult) => void;

  constructor(onResults: (results: HandLandmarkerResult) => void) {
    this.onResults = onResults;
  }

  async initialize() {
    try {
      // Use version 0.10.14 to match the package import in index.html
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numHands: 2, // Enable 2 hands
      });
      console.log("HandTracking initialized successfully");
    } catch (error) {
      console.error("Error initializing HandTracking:", error);
      throw error;
    }
  }

  start(videoElement: HTMLVideoElement) {
    this.video = videoElement;
    this.loop();
  }

  stop() {
    if (this.requestRef) {
      cancelAnimationFrame(this.requestRef);
    }
  }

  private loop = () => {
    if (this.video && this.handLandmarker) {
      if (this.video.currentTime !== this.lastVideoTime) {
        // Only detect if video has enough data and is playing
        if (this.video.videoWidth > 0 && this.video.videoHeight > 0 && !this.video.paused) {
            try {
                const results = this.handLandmarker.detectForVideo(this.video, performance.now());
                this.onResults(results);
                this.lastVideoTime = this.video.currentTime;
            } catch (e) {
                console.warn("Detection error (usually temporary):", e);
            }
        }
      }
    }
    this.requestRef = requestAnimationFrame(this.loop);
  };
}