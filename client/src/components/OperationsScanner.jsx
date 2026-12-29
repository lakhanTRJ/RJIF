import { useEffect, useRef, useState } from 'react';
export default function OperationsScanner({ onScan, disabled = false }) {
  const [running, setRunning] = useState(false),
    [error, setError] = useState('');
  const video = useRef(null),
    stream = useRef(null),
    frame = useRef(null),
    mounted = useRef(true),
    callback = useRef(onScan),
    opening = useRef(false);
  useEffect(() => {
    callback.current = onScan;
  }, [onScan]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(frame.current);
    };
  }, []);
  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    cancelAnimationFrame(frame.current);
    setRunning(false);
  }
  async function start() {
    if (opening.current || disabled) return;
    opening.current = true;
    setError('');
    try {
      const { default: jsQR } = await import('jsqr');
      if (!mounted.current) return;
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!mounted.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play();
      setRunning(true);
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      let last = 0;
      const tick = (now) => {
        if (!stream.current) return;
        if (now - last > 250 && video.current?.readyState >= 2) {
          last = now;
          canvas.width = Math.min(800, video.current.videoWidth);
          canvas.height = Math.round((video.current.videoHeight * canvas.width) / video.current.videoWidth);
          ctx.drawImage(video.current, 0, 0, canvas.width, canvas.height);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height),
            qr = jsQR(data.data, data.width, data.height);
          if (qr) {
            stop();
            callback.current(qr.data);
            return;
          }
        }
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch {
      stop();
      if (mounted.current) setError('Camera could not be opened. Allow camera access or enter the pass ID.');
    } finally {
      opening.current = false;
    }
  }
  return (
    <div className="ops-scanner">
      <video
        ref={video}
        playsInline
        muted
        aria-label="QR camera"
        className={running ? 'scanner-video' : 'hidden'}
      />
      {running ? (
        <button type="button" className="button small secondary" onClick={stop}>
          Stop camera
        </button>
      ) : (
        <button type="button" className="button small" disabled={disabled} onClick={start}>
          Scan QR with camera
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
