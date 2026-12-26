import { useEffect, useRef, useState } from 'react';
import * as ort from 'onnxruntime-web';

// Ensure the ONNX WebAssembly backend is used
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/';

export default function useObjectDetection(videoRef, onObjectIssue) {
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const sessionRef = useRef(null);
  const onObjectIssueRef = useRef(onObjectIssue);

  useEffect(() => {
    onObjectIssueRef.current = onObjectIssue;
  }, [onObjectIssue]);

  useEffect(() => {
    const loadModel = async () => {
      try {
        sessionRef.current = await ort.InferenceSession.create('/models/yolov8n.onnx', { executionProviders: ['wasm'] });
        setIsModelLoaded(true);
      } catch (e) {
        console.error('Error loading YOLOv8 model', e);
      }
    };
    loadModel();
  }, []);

  useEffect(() => {
    let interval;
    if (isModelLoaded && videoRef.current) {
      interval = setInterval(async () => {
        if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) return;

        try {
          // Preprocess image
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 640;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(videoRef.current, 0, 0, 640, 640);
          const imageData = ctx.getImageData(0, 0, 640, 640);
          
          // Convert to float32 [1, 3, 640, 640]
          const { data } = imageData;
          const float32Data = new Float32Array(3 * 640 * 640);
          for (let i = 0, j = 0; i < data.length; i += 4, j++) {
            float32Data[j] = data[i] / 255.0; // R
            float32Data[j + 640 * 640] = data[i + 1] / 255.0; // G
            float32Data[j + 2 * 640 * 640] = data[i + 2] / 255.0; // B
          }
          
          const tensor = new ort.Tensor('float32', float32Data, [1, 3, 640, 640]);
          const results = await sessionRef.current.run({ images: tensor });
          const output = results.output0.data; // YOLOv8 output tensor

          // Parse output (1, 84, 8400) -> 84 = cx, cy, w, h, cls_0..79
          let phoneDetected = false;
          const detectedClasses = new Set();
          
          for (let i = 0; i < 8400; i++) {
            let maxClass = -1;
            let maxProb = 0;
            for (let c = 0; c < 80; c++) {
              const prob = output[8400 * (4 + c) + i];
              if (prob > maxProb) {
                maxProb = prob;
                maxClass = c;
              }
            }
            if (maxProb > 0.25) {
              detectedClasses.add(maxClass);
              // cell phone is class 67
              if (maxClass === 67) {
                phoneDetected = true;
              }
            }
          }

          console.log('YOLOv8 detected classes:', Array.from(detectedClasses));

          if (phoneDetected) {
            if (onObjectIssueRef.current) onObjectIssueRef.current('CELL_PHONE_DETECTED');
          }

        } catch (e) {
          console.error('YOLO inference error:', e);
        }
      }, 3000); // Check every 3 seconds
    }
    return () => clearInterval(interval);
  }, [isModelLoaded, videoRef]);

  return { isModelLoaded };
}
