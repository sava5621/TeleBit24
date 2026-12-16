import fs from 'node:fs/promises'
import path from 'node:path'
export const model='sherpa-onnx-zipformer-ru-int8-2025-04-20'
export async function speechFiles(destination){
  await fs.mkdir(destination,{recursive:true})
  const from=path.join('.tools',model)
  for(const name of ['tokens.txt','encoder.int8.onnx','decoder.onnx','joiner.int8.onnx','README.md']){
    await fs.copyFile(path.join(from,name),path.join(destination,name))
  }
  for(const name of ['sherpa-license.txt','ort-license.txt','ort-notices.txt']){
    await fs.copyFile(path.join('.tools',name),path.join(destination,name))
  }
  for (const dep of ['sherpa-onnx-node','sherpa-onnx-win-x64']){
    await fs.cp('node_modules/'+dep,path.join(destination,'node_modules',dep),{recursive:true})
  }
  await fs.copyFile('app/recognize.cjs',path.join(destination,'recognize.cjs'))
  await fs.writeFile(path.join(destination,'SOURCES.txt'),[
    'Russian speech model: Alpha Cephei Vosk, Apache 2.0. https://huggingface.co/alphacep/vosk-model-ru',
    'ONNX conversion: https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/'+model+'.tar.bz2',
    'sherpa-onnx-node / sherpa-onnx-win-x64 2.0.4: https://github.com/k2-fsa/sherpa-onnx (Apache 2.0, see sherpa-license.txt)',
    'ONNX Runtime: https://github.com/microsoft/onnxruntime (see ort-license.txt and ort-notices.txt)'
  ].join('\n'))
}
