// Detección de cara con MediaPipe Face Landmarker y clasificación de la forma.
// Todo corre dentro del navegador con archivos incluidos en el proyecto.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL + 'mediapipe';

let landmarkerPromise = null;

export function loadFaceModel() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(BASE);
      return FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 2, // basta con 2 para saber si hay más de una
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
      });
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; });
  }
  return landmarkerPromise;
}

// Puntos de la malla facial de MediaPipe (478 puntos)
const P = {
  forehead: 10,      // parte alta de la frente (centro)
  chin: 152,         // punta del mentón
  foreheadL: 54,     // frente, lado izquierdo
  foreheadR: 284,    // frente, lado derecho
  cheekL: 234,       // pómulo, borde izquierdo de la cara
  cheekR: 454,       // pómulo, borde derecho de la cara
  jawL: 172,         // ángulo de la mandíbula izquierdo
  jawR: 397,         // ángulo de la mandíbula derecho
  nose: 1,           // punta de la nariz
};

export class FaceError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function dist(a, b, w, h) {
  return Math.hypot((a.x - b.x) * w, (a.y - b.y) * h, (a.z - b.z) * w);
}

// Ángulo (en grados, en el plano de la foto) en el punto p entre a y b.
function angle(p, a, b, w, h) {
  const v1x = (a.x - p.x) * w, v1y = (a.y - p.y) * h;
  const v2x = (b.x - p.x) * w, v2y = (b.y - p.y) * h;
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Medidas de la cara (en píxeles) y proporciones respecto al ancho de pómulos. */
export function measure(lm, w, h) {
  const length = dist(lm[P.forehead], lm[P.chin], w, h);
  const forehead = dist(lm[P.foreheadL], lm[P.foreheadR], w, h);
  const cheeks = dist(lm[P.cheekL], lm[P.cheekR], w, h);
  const jaw = dist(lm[P.jawL], lm[P.jawR], w, h);
  // Ángulo de la mandíbula: más cerrado = mandíbula más marcada (cuadrada)
  const jawAngle = (angle(lm[P.jawL], lm[P.cheekL], lm[P.chin], w, h) +
                    angle(lm[P.jawR], lm[P.cheekR], lm[P.chin], w, h)) / 2;
  return {
    length, forehead, cheeks, jaw, jawAngle,
    lengthRatio: length / cheeks,
    foreheadRatio: forehead / cheeks,
    jawRatio: jaw / cheeks,
  };
}

// Umbrales calibrados con fotos reales de frente. Ajusta estos números si
// quieres que la app clasifique distinto.
// Nota: el punto alto que usa MediaPipe está debajo del nacimiento del pelo,
// por eso los valores de "largo" son menores que los de una regla de barbero.
export const UMBRALES = {
  alargada: 1.29,        // largo/pómulos ≥ esto → alargada
  anguloCuadrada: 129.5, // ángulo de mandíbula ≤ esto → cuadrada
  mandibulaAncha: 0.845, // mandíbula/pómulos ≥ esto → cuadrada
  redonda: 1.15,         // largo/pómulos ≤ esto (sin mandíbula marcada) → redonda
};

/** ovalada | redonda | cuadrada | alargada */
export function classify(m, u = UMBRALES) {
  if (m.lengthRatio >= u.alargada) return 'alargada';
  if (m.jawAngle <= u.anguloCuadrada || m.jawRatio >= u.mandibulaAncha) return 'cuadrada';
  if (m.lengthRatio <= u.redonda) return 'redonda';
  return 'ovalada';
}

/**
 * Analiza una foto (canvas). Devuelve { forma, medidas } o lanza FaceError:
 *  'no-face' | 'many-faces' | 'not-frontal' | 'too-small'
 */
export async function analyzeFace(canvas) {
  const landmarker = await loadFaceModel();
  const result = landmarker.detect(canvas);
  const faces = result.faceLandmarks || [];
  if (faces.length === 0) throw new FaceError('no-face');
  if (faces.length > 1) throw new FaceError('many-faces');

  const lm = faces[0];
  const w = canvas.width;
  const h = canvas.height;
  const m = measure(lm, w, h);

  if (m.cheeks < Math.max(60, 0.08 * Math.min(w, h))) throw new FaceError('too-small');

  // ¿Mira de frente? La nariz debe estar cerca del centro entre los pómulos.
  const midX = (lm[P.cheekL].x + lm[P.cheekR].x) / 2;
  const halfW = Math.abs(lm[P.cheekR].x - lm[P.cheekL].x) / 2;
  const yaw = halfW > 0 ? Math.abs(lm[P.nose].x - midX) / halfW : 1;
  if (yaw > 0.3) throw new FaceError('not-frontal');

  const out = { forma: classify(m), medidas: { ...m, yaw } };
  if (import.meta.env.DEV) out.landmarks = lm.map((p) => [p.x * w, p.y * h, p.z * w]);
  return out;
}
