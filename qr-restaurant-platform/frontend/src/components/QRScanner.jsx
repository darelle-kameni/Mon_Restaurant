import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Field, Input } from './ui';
import { extractTableToken } from '../lib/order';
import { NdopBackdrop } from './Ndop';

export default function QRScanner({ onTokenScanned }) {
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraAvailable, setCameraAvailable] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    setCameraAvailable(
      typeof window !== 'undefined' &&
        'BarcodeDetector' in window &&
        Boolean(navigator.mediaDevices?.getUserMedia)
    );
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }, []);

  const handleValue = useCallback(
    (raw) => {
      const token = extractTableToken(raw);
      if (!token) {
        setError('Ce QR code ne contient pas un lien de table valide.');
        return;
      }
      stopCamera();
      onTokenScanned?.(token);
    },
    [onTokenScanned, stopCamera]
  );

  const startCamera = async () => {
    setError('');
    if (!cameraAvailable) {
      setError(
        'Le scan caméra n’est pas disponible sur ce navigateur. Saisissez le code ou le lien figurant sous le QR code.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setScanning(true);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      timerRef.current = setInterval(async () => {
        try {
          if (!videoRef.current) return;
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0) handleValue(codes[0].rawValue);
        } catch {
          /* frame pas encore prête */
        }
      }, 450);
    } catch {
      setError('Accès à la caméra impossible ou refusé. Vous pouvez saisir le code manuellement.');
    }
  };

  const submitManual = (event) => {
    event.preventDefault();
    const token = extractTableToken(manual);
    if (!token) {
      setError('Code invalide. Collez le lien complet du QR code ou saisissez le jeton de la table.');
      return;
    }
    setError('');
    onTokenScanned?.(token);
  };

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-card bg-primary p-6 text-on-primary shadow-soft">
        <NdopBackdrop opacity={0.18} />
        <div className="relative flex flex-col items-center text-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border border-on-primary/30 bg-primary/60">
            <svg viewBox="0 0 48 48" className="h-12 w-12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M8 16V9a1 1 0 0 1 1-1h7" />
              <path d="M40 16V9a1 1 0 0 0-1-1h-7" />
              <path d="M8 32v7a1 1 0 0 0 1 1h7" />
              <path d="M40 32v7a1 1 0 0 1-1 1h-7" />
              <path d="M16 24h16" />
            </svg>
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold">Scannez le QR de votre table</h2>
          <p className="mt-2 max-w-sm text-sm opacity-80">
            Votre table et le menu du restaurant s’ouvriront automatiquement.
          </p>
          <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Button variant="inverse" onClick={scanning ? stopCamera : startCamera}>
              {scanning ? 'Arrêter la caméra' : 'Activer la caméra'}
            </Button>
          </div>
        </div>
        <video
          ref={videoRef}
          playsInline
          muted
          className={`relative mt-4 w-full rounded-btn bg-ink/30 ${scanning ? 'block aspect-square object-cover' : 'hidden'}`}
        />
      </section>

      <section className="card p-5">
        <form onSubmit={submitManual} className="space-y-3">
          <Field
            label="Code ou lien de la table"
            hint="Le jeton se trouve sous le QR code ou dans le lien après /menu/."
          >
            <Input
              value={manual}
              onChange={(event) => {
                setManual(event.target.value);
                if (error) setError('');
              }}
              placeholder="Collez le lien ou le code de la table"
              autoComplete="off"
              spellCheck="false"
            />
          </Field>
          {error && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={!manual.trim()}>
            Ouvrir le menu
          </Button>
        </form>
      </section>
    </div>
  );
}
