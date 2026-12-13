// Fight IQ: webcam + MediaPipe Pose Landmarker. Runs on every camera frame and stamps each result
// with the time the frame was captured (performance.now clock), so reaction times are measured
// from what the camera saw, not from when the model finished.
export const MP_VERSION = '1.4.0';
export const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
export const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
};

export class PoseTracker {
  constructor({ mpBase = MP_BASE, model = 'full', modelUrl, cameraLatency = 45, onFrame = () => {}, onStatus = () => {} } = {}) {
    Object.assign(this, { mpBase, modelUrl: modelUrl || MODELS[model] || MODELS.full, cameraLatency, onFrame, onStatus });
    this.video = null; this.stream = null; this.landmarker = null; this.running = false;
    this.fps = 0; this.inferMs = 0; this.lastTs = 0; this.captureClock = 'estimated';
  }

  async start(video, deviceId) {
    this.video = video;
    this.onStatus('Starting camera…');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 24 } },
    });
    video.srcObject = this.stream;
    video.muted = true; video.playsInline = true;
    await video.play();
    this.onStatus('Loading pose model…');
    const vision = await import(/* @vite-ignore */ `${this.mpBase}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${this.mpBase}/wasm`);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: this.modelUrl, delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('GPU')); this.delegate = 'GPU'; }
    catch (e) { this.landmarker = await vision.PoseLandmarker.createFromOptions(files, opts('CPU')); this.delegate = 'CPU'; }
    this.running = true;
    this.onStatus('');
    this.loop();
  }

  loop() {
    const v = this.video;
    const step = (now, meta) => {
      if (!this.running) return;
      let t;
      if (meta && meta.captureTime) { t = meta.captureTime; this.captureClock = 'camera'; }
      else t = (meta ? meta.expectedDisplayTime || now : now) - this.cameraLatency;
      const ts = Math.max(this.lastTs + 1, performance.now());
      this.lastTs = ts;
      const a = performance.now();
      let res = null;
      try { res = this.landmarker.detectForVideo(v, ts); } catch (e) { console.warn(e); }
      this.inferMs = this.inferMs * 0.9 + (performance.now() - a) * 0.1;
      if (this.prevT) this.fps = this.fps * 0.9 + (1000 / Math.max(1, t - this.prevT)) * 0.1;
      this.prevT = t;
      const lm = res && res.landmarks && res.landmarks[0];
      this.onFrame(lm ? { t, lm, wl: res.worldLandmarks && res.worldLandmarks[0], aspect: v.videoWidth / v.videoHeight } : { t, lm: null });
      this.next();
    };
    this.next = () => {
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step);
      else requestAnimationFrame((n) => step(n, null));
    };
    this.next();
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.landmarker) this.landmarker.close();
    this.stream = null; this.landmarker = null;
  }
}

export async function listCameras() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { return []; }
}
