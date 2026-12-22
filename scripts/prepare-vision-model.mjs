// 로컬 개발용: 검증된 YOLOX-Nano FP32 모델을 public/vision/models/에 복사한다 (해시 확인).
// 모델 파일은 Git에 올리지 않는다(.gitignore의 *.onnx). 운영 배포 위치는 인프라 담당과 협의해 VITE_VISION_MODEL_URL로 지정한다.
//   pnpm vision:model [모델 경로]   (기본: ../lms_backend/edge/yolo/models/yolox_nano_fp32.onnx)
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SHA256 = '24870a955c3b245df22197af2efd95abbbd319aa0cf402f199bcfbd7f2792891'
const src = resolve(process.argv[2] ?? process.env.YOLO_MODEL_PATH ?? resolve(root, '../lms_backend/edge/yolo/models/yolox_nano_fp32.onnx'))
const dst = resolve(root, 'public/vision/models/yolox_nano_fp32.onnx')

if (!existsSync(src)) {
  console.error(`모델 파일이 없습니다: ${src}\nYOLO 저장소에서 export_fp32.py로 만든 파일 경로를 인자로 주세요.`)
  process.exit(1)
}
const buf = readFileSync(src)
const sha = createHash('sha256').update(buf).digest('hex')
if (sha !== SHA256) {
  console.error(`해시가 운영 모델과 다릅니다: ${sha}\n기대값: ${SHA256}`)
  process.exit(1)
}
mkdirSync(dirname(dst), { recursive: true })
copyFileSync(src, dst)
console.log(`복사 완료: ${dst} (${buf.length} bytes, sha256 ${sha.slice(0, 8)}…)`)
