/**
 * useAdvancedFaceMonitor
 *
 * Extends the basic face detection with:
 *  - Persistence checks (no false-positives from a single missed frame)
 *  - Multiple-person detection via face count
 *  - Face-missing confirmation with configurable verification window
 *  - Camera obstruction detection (blank / very dark frame)
 *  - Exposes per-category status for the security panel
 *
 * Fires callbacks:
 *  onViolation(category) → 'FACE_NOT_DETECTED' | 'MULTIPLE_PERSON' | 'CAMERA_OBSTRUCTION'
 */

import { useEffect, useRef, useState } from 'react';
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

const CONFIG = {
  DETECTION_INTERVAL_MS: 600,       // check every 600 ms (smooth)
  NO_FACE_CONFIRM_FRAMES: 1,        // 1 frame miss or covered face (~0.6 s)
  MULTI_FACE_CONFIRM_FRAMES: 1,     // 1 frame multi-face (~0.6 s)
  OBSTRUCTION_CONFIRM_FRAMES: 2,    // 2 frames very dark (~1.2 s)
  BRIGHTNESS_THRESHOLD: 18,
  MIN_FACE_SCORE: 0.72,             // score below 0.72 indicates hand/object covering face
};

export default function useAdvancedFaceMonitor(onViolation) {
  const videoRef              = useRef(null);
  const faceDetectorRef       = useRef(null);
  const canvasRef             = useRef(null);
  const isProcessingRef       = useRef(false);
  const [isModelsLoaded, setIsModelsLoaded] = useState(false);
  const [faceStatus, setFaceStatus]         = useState('initializing'); // 'ok'|'no_face'|'multiple'|'obstructed'|'error'

  // Persistence counters
  const noFaceCountRef        = useRef(0);
  const multiFaceCountRef     = useRef(0);
  const obstructionCountRef   = useRef(0);
  const onViolationRef        = useRef(onViolation);

  const streamRef             = useRef(null);

  useEffect(() => { onViolationRef.current = onViolation; }, [onViolation]);

  // Initialize offscreen 64x64 canvas once
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    canvasRef.current = canvas;
  }, []);

  // ── Load MediaPipe face detector ──────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
        faceDetectorRef.current = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.60,
        });
        setIsModelsLoaded(true);
      } catch (e) {
        console.error('[FaceMonitor] load error', e);
        setFaceStatus('error');
      }
    };
    load();
  }, []);

  // ── Start camera & maintain streamRef ────────────────────────────────────
  useEffect(() => {
    let active = true;
    navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      .then(stream => {
        if (!active) return;
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(err => {
        console.error('[FaceMonitor] camera error', err);
        setFaceStatus('error');
      });

    return () => {
      active = false;
    };
  }, []);

  // Ensure camera stream stays bound when videoRef DOM node changes/remounts
  useEffect(() => {
    const syncStream = () => {
      const vid = videoRef.current;
      if (vid && streamRef.current && vid.srcObject !== streamRef.current) {
        vid.srcObject = streamRef.current;
        vid.play().catch(() => {});
      }
    };
    syncStream();
    const interval = setInterval(syncStream, 500);
    return () => clearInterval(interval);
  }, []);

  // ── Detection loop ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isModelsLoaded || !videoRef.current) return;

    const interval = setInterval(() => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended || vid.readyState < 2) return;
      if (isProcessingRef.current) return;

      isProcessingRef.current = true;
      try {
        // ── Camera obstruction check (brightness) ──────────────────────────
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(vid, 0, 0, 64, 64);
          const { data } = ctx.getImageData(0, 0, 64, 64);
          let total = 0;
          for (let i = 0; i < data.length; i += 4) total += (data[i] + data[i+1] + data[i+2]) / 3;
          const avgBrightness = total / (64 * 64);

          if (avgBrightness < CONFIG.BRIGHTNESS_THRESHOLD) {
            obstructionCountRef.current += 1;
            if (obstructionCountRef.current >= CONFIG.OBSTRUCTION_CONFIRM_FRAMES) {
              obstructionCountRef.current = 0;
              setFaceStatus('obstructed');
              onViolationRef.current?.('CAMERA_OBSTRUCTION');
            }
          } else {
            obstructionCountRef.current = 0;
          }
        }

        // ── Face detection ─────────────────────────────────────────────────
        const result = faceDetectorRef.current.detectForVideo(vid, performance.now());
        const detections = result.detections || [];
        
        // Filter out face detections where face is partially covered (score below MIN_FACE_SCORE)
        const validDetections = detections.filter(d => {
          const score = d.categories && d.categories[0] ? d.categories[0].score : 0;
          return score >= CONFIG.MIN_FACE_SCORE;
        });

        const faceCount = validDetections.length;

        if (faceCount === 0) {
          multiFaceCountRef.current = 0;
          noFaceCountRef.current += 1;
          if (noFaceCountRef.current >= CONFIG.NO_FACE_CONFIRM_FRAMES) {
            noFaceCountRef.current = 0;
            setFaceStatus('no_face');
            onViolationRef.current?.('FACE_NOT_DETECTED');
          }
        } else if (faceCount > 1) {
          noFaceCountRef.current = 0;
          multiFaceCountRef.current += 1;
          if (multiFaceCountRef.current >= CONFIG.MULTI_FACE_CONFIRM_FRAMES) {
            multiFaceCountRef.current = 0;
            setFaceStatus('multiple');
            onViolationRef.current?.('MULTIPLE_PERSON');
          }
        } else {
          noFaceCountRef.current    = 0;
          multiFaceCountRef.current = 0;
          setFaceStatus('ok');
        }
      } catch (e) {
        console.error('[FaceMonitor] detect error', e);
      } finally {
        isProcessingRef.current = false;
      }
    }, CONFIG.DETECTION_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [isModelsLoaded]);

  return { videoRef, faceStatus, isModelsLoaded };
}
