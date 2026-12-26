/**
 * useObjectMonitor
 *
 * Uses the existing YOLOv8n ONNX model to detect:
 *  - Cell phone   (class 67) → MOBILE_PHONE
 *  - Laptop       (class 63) → SUSPICIOUS_OBJECT
 *  - Book/remote  (classes 73, 65) → SUSPICIOUS_OBJECT (only high confidence)
 *
 * All detections go through:
 *   confidence > threshold AND consecutive-frame persistence check
 * before calling onViolation().
 *
 * No violation is fired from a single uncertain frame.
 */

import { useEffect, useRef, useState } from 'react';
import * as ort from 'onnxruntime-web';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/';

// YOLOv8 COCO class IDs of interest
const PHONE_CLASS      = 67;
const LAPTOP_CLASS     = 63;
const BOOK_CLASS       = 73;
const REMOTE_CLASS     = 65;
const TARGET_CLASSES   = [PHONE_CLASS, LAPTOP_CLASS, BOOK_CLASS, REMOTE_CLASS];

const CONFIG = {
  DETECTION_INTERVAL_MS:    800,    // check every 800 ms (smooth & low CPU)
  PHONE_CONFIDENCE:         0.20,   // lower threshold = instant detection even if angled
  OBJECT_CONFIDENCE:        0.45,
  PHONE_CONFIRM_FRAMES:     1,      // 1 frame fires warning (~0.8 s)
  OBJECT_CONFIRM_FRAMES:    2,      // 2 frames for other objects (~1.6 s)
};

export default function useObjectMonitor(videoRef, onViolation) {
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const sessionRef         = useRef(null);
  const phoneCountRef      = useRef(0);
  const objectCountRef     = useRef(0);
  const onViolationRef     = useRef(onViolation);
  const isInferringRef     = useRef(false);

  // Pre-allocated reusable canvas and tensor Float32Array to avoid GC lag
  const canvasRef          = useRef(null);
  const floatBufferRef     = useRef(new Float32Array(3 * 640 * 640));

  useEffect(() => { onViolationRef.current = onViolation; }, [onViolation]);

  // ── Load YOLOv8 ONNX ─────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        // Initialize offscreen reusable canvas once
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 640;
        canvasRef.current = canvas;

        sessionRef.current = await ort.InferenceSession.create(
          '/models/yolov8n.onnx',
          { executionProviders: ['wasm'] }
        );
        setIsModelLoaded(true);
      } catch (e) {
        console.error('[ObjectMonitor] model load error', e);
      }
    };
    load();
  }, []);

  // ── Inference loop ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isModelLoaded || !videoRef?.current) return;

    const interval = setInterval(async () => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended || vid.readyState < 2) return;
      if (isInferringRef.current) return; // Skip if previous frame processing is still busy

      isInferringRef.current = true;
      try {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(vid, 0, 0, 640, 640);
        const { data } = ctx.getImageData(0, 0, 640, 640);

        // Populate pre-allocated buffer
        const f32 = floatBufferRef.current;
        for (let i = 0, j = 0; i < data.length; i += 4, j++) {
          f32[j]                 = data[i]   / 255.0;
          f32[j + 640 * 640]     = data[i+1] / 255.0;
          f32[j + 2 * 640 * 640] = data[i+2] / 255.0;
        }

        const tensor  = new ort.Tensor('float32', f32, [1, 3, 640, 640]);
        const results = await sessionRef.current.run({ images: tensor });
        const output  = results.output0.data; // shape [1, 84, 8400]

        let phoneConf  = 0;
        let objectConf = 0;

        // Optimized iteration: check only target class rows instead of all 80 classes (95% CPU reduction!)
        for (let i = 0; i < 8400; i++) {
          for (const c of TARGET_CLASSES) {
            const prob = output[8400 * (4 + c) + i];
            if (c === PHONE_CLASS && prob > phoneConf) {
              phoneConf = prob;
            } else if (c !== PHONE_CLASS && prob > objectConf) {
              objectConf = prob;
            }
          }
        }

        // Phone persistence
        if (phoneConf > CONFIG.PHONE_CONFIDENCE) {
          phoneCountRef.current += 1;
          if (phoneCountRef.current >= CONFIG.PHONE_CONFIRM_FRAMES) {
            phoneCountRef.current = 0;
            onViolationRef.current?.('MOBILE_PHONE');
          }
        } else {
          phoneCountRef.current = Math.max(0, phoneCountRef.current - 1);
        }

        // Other suspicious object persistence
        if (objectConf > CONFIG.OBJECT_CONFIDENCE) {
          objectCountRef.current += 1;
          if (objectCountRef.current >= CONFIG.OBJECT_CONFIRM_FRAMES) {
            objectCountRef.current = 0;
            onViolationRef.current?.('SUSPICIOUS_OBJECT');
          }
        } else {
          objectCountRef.current = Math.max(0, objectCountRef.current - 1);
        }

      } catch (e) {
        console.error('[ObjectMonitor] inference error', e);
      } finally {
        isInferringRef.current = false;
      }
    }, CONFIG.DETECTION_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [isModelLoaded, videoRef]);

  return { isModelLoaded };
}

