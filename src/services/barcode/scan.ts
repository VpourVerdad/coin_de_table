/**
 * Lecture de code-barres par la caméra (SPEC.md) : getUserMedia en HTTPS, BarcodeDetector si le
 * navigateur le propose, sinon ZXing (chargé à la demande). La caméra n'est ouverte que sur action
 * de l'utilisateur et toujours arrêtée à la sortie.
 */
export type CameraProblem = 'denied' | 'no-camera' | 'insecure' | 'unsupported' | 'busy' | 'unknown';

export class CameraError extends Error {
  constructor(
    public readonly problem: CameraProblem,
    message: string,
  ) {
    super(message);
  }
}

export const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  denied: 'L’accès à la caméra est refusé. Autorise-la dans les réglages du navigateur, ou saisis le code à la main.',
  'no-camera': 'Aucune caméra utilisable n’a été trouvée. Saisis le code à la main.',
  insecure: 'La caméra exige une connexion sécurisée (HTTPS). Saisis le code à la main.',
  unsupported: 'Ce navigateur ne permet pas d’utiliser la caméra. Saisis le code à la main.',
  busy: 'La caméra est utilisée par une autre application. Ferme-la puis réessaie.',
  unknown: 'La caméra n’a pas pu démarrer. Saisis le code à la main.',
};

/** Traduit une erreur du navigateur en problème compréhensible. */
export function classifyCameraError(e: unknown): CameraError {
  if (e instanceof CameraError) return e;
  const name = (e as { name?: string } | null)?.name ?? '';
  const problem: CameraProblem =
    name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError'
      ? 'denied'
      : name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError'
        ? 'no-camera'
        : name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError'
          ? 'busy'
          : 'unknown';
  return new CameraError(problem, CAMERA_MESSAGES[problem]);
}

export function cameraSupport(): CameraProblem | null {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return window?.isSecureContext === false ? 'insecure' : 'unsupported';
  }
  if (!window.isSecureContext) return 'insecure';
  return null;
}

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => DetectorLike;

export interface ScanSession {
  stop(): void;
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
};

/** Démarre la lecture ; rejette avec une `CameraError`. `stop()` libère toujours la caméra. */
export async function startScan(video: HTMLVideoElement, onCode: (raw: string) => void): Promise<ScanSession> {
  const problem = cameraSupport();
  if (problem) throw new CameraError(problem, CAMERA_MESSAGES[problem]);

  const Detector = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Detector) {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
    } catch (e) {
      throw classifyCameraError(e);
    }
    const detector = new Detector({ formats: FORMATS });
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    await video.play().catch(() => undefined);
    let stopped = false;
    let busy = false;
    const timer = window.setInterval(() => {
      if (stopped || busy || video.readyState < 2) return;
      busy = true;
      detector
        .detect(video)
        .then((codes) => {
          const first = codes[0];
          if (first && !stopped) onCode(first.rawValue);
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    }, 250);
    return {
      stop() {
        stopped = true;
        window.clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        video.srcObject = null;
      },
    };
  }

  // Repli : ZXing, chargé seulement quand il sert.
  try {
    const { BrowserMultiFormatReader } = await import('@zxing/browser');
    const reader = new BrowserMultiFormatReader();
    const controls = await reader.decodeFromConstraints(CONSTRAINTS, video, (result) => {
      if (result) onCode(result.getText());
    });
    return {
      stop() {
        controls.stop();
        const s = video.srcObject;
        if (s instanceof MediaStream) s.getTracks().forEach((t) => t.stop());
        video.srcObject = null;
      },
    };
  } catch (e) {
    throw classifyCameraError(e);
  }
}
