import { useEffect, useRef, useState } from 'react';
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

export default function useFaceDetection(onFaceIssue) {
  const videoRef = useRef(null);
  const [isModelsLoaded, setIsModelsLoaded] = useState(false);
  const [faceStatus, setFaceStatus] = useState('initializing');
  const onFaceIssueRef = useRef(onFaceIssue);
  const faceDetectorRef = useRef(null);

  useEffect(() => {
    onFaceIssueRef.current = onFaceIssue;
  }, [onFaceIssue]);

  useEffect(() => {
    const loadModels = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        faceDetectorRef.current = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate: "GPU"
          },
          runningMode: "VIDEO"
        });
        setIsModelsLoaded(true);
      } catch (e) {
        console.error('Error loading MediaPipe models', e);
        setFaceStatus('error');
      }
    };
    loadModels();
  }, []);

  useEffect(() => {
    if (isModelsLoaded && videoRef.current) {
      const startVideo = async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          videoRef.current.srcObject = stream;
        } catch (err) {
          console.error("error accessing camera", err);
          setFaceStatus('no_camera');
        }
      };
      startVideo();
    }
  }, [isModelsLoaded]);

  useEffect(() => {
    let interval;
    if (isModelsLoaded && videoRef.current) {
      interval = setInterval(async () => {
        if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) return;
        
        try {
          const startTimeMs = performance.now();
          const detections = faceDetectorRef.current.detectForVideo(videoRef.current, startTimeMs).detections;
          
          if (detections.length === 0) {
            setFaceStatus('no_face');
            if (onFaceIssueRef.current) onFaceIssueRef.current('NO_FACE_DETECTED');
          } else if (detections.length > 1) {
            setFaceStatus('multiple_faces');
            if (onFaceIssueRef.current) onFaceIssueRef.current('MULTIPLE_FACES_DETECTED');
          } else {
            setFaceStatus('ok');
          }
        } catch (e) {
          console.error(e);
        }
      }, 5000);
    }
    return () => clearInterval(interval);
  }, [isModelsLoaded]);

  return { videoRef, faceStatus, isModelsLoaded };
}
