// seat.js(검증 페이지 원본 복사본)의 타입 선언. 운영 경로에서 쓰는 함수만 선언한다.
export interface Letterbox { ratio: number; imageH: number; imageW: number; inputH: number; inputW: number }
export interface Detection { x1: number; y1: number; x2: number; y2: number; score: number }
export function preprocess(rgba: Uint8ClampedArray, imageW: number, imageH: number, inputH: number, inputW: number): { tensor: Float32Array; letterbox: Letterbox }
export function personDetections(raw: Float32Array, letterbox: Letterbox, scoreThreshold: number, nmsThreshold: number): Detection[]
