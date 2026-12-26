import { Canvas, useFrame } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import { useRef } from 'react';

function RotatingStars() {
  const ref = useRef();
  
  useFrame(() => {
    if (ref.current) {
      ref.current.rotation.x -= 0.0002;
      ref.current.rotation.y -= 0.0002;
    }
  });

  return (
    <group ref={ref}>
      <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />
    </group>
  );
}

export default function Background3D() {
  return (
    <div className="fixed inset-0 z-[-1] bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 pointer-events-none">
      <Canvas camera={{ position: [0, 0, 1] }}>
        <RotatingStars />
        <ambientLight intensity={0.5} />
      </Canvas>
    </div>
  );
}
