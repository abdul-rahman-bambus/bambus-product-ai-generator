import mjs from './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url'
import * as ort from 'onnxruntime-web/wasm'
import wasm from './node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import model from '@rmbg/model-u2netp/u2netp.onnx?url'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = {
  mjs: new URL(mjs, self.location.href).href,
  wasm: new URL(wasm, self.location.href).href,
}
self.onmessage = async ({ data }) => {
  try {
    const session = await ort.InferenceSession.create(
      new URL(model, self.location.href).href,
    )
    const n = 320 * 320
    const pixels = new Float32Array(n * 3)
    let max = 1
    for (let i = 0; i < n; i++)
      max = Math.max(max, data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < n; i++) {
        pixels[c * n + i] =
          (data[i * 4 + c] / max - [0.485, 0.456, 0.406][c]) /
          [0.229, 0.224, 0.225][c]
      }
    }
    const input = new ort.Tensor('float32', pixels, [1, 3, 320, 320])
    const output = await session.run({ [session.inputNames[0]]: input })
    const mask = output[session.outputNames[0]].data
    self.postMessage(mask)
  } catch (error) {
    console.error(error)
    self.postMessage(null)
  }
}
