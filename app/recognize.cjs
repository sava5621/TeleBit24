// Isolated speech worker. No network, temporary recordings or user profile.
const {OfflineRecognizer}=require('sherpa-onnx-node')

function decode(samples) {
  const recognizer=new OfflineRecognizer({
    featConfig:{sampleRate:16000,featureDim:80},
    modelConfig:{transducer:{encoder:'encoder.int8.onnx',decoder:'decoder.onnx',joiner:'joiner.int8.onnx'},
      tokens:'tokens.txt',numThreads:2,provider:'cpu',debug:false},
    decodingMethod:'greedy_search'
  })
  const sr=16000
  let start=0
  const lines=[]
  while(start<samples.length){
    // Split long voice notes at low energy between phrases.
    let end=samples.length
    if(end-start>28*sr){
      let min=Infinity
      for(let i=start+19*sr;i<start+26*sr;i+=800) {
        let power=0
        for(let j=i;j<i+2400;j+=4)power+=samples[j]**2
        if(power<min){end=i+1200;min=power}
      }
    }
    const stream=recognizer.createStream()
    stream.acceptWaveform({samples:samples.slice(start,end),sampleRate:sr})
    recognizer.decode(stream)
    const result=recognizer.getResult(stream).text?.trim()
    if(result)lines.push(result)
    start=end
  }
  return lines.join(' ').replace(/\s+/g,' ').trim()
}
process.parentPort.once('message',({data})=>{
  try{process.parentPort.postMessage({text:decode(data)})}
  catch{process.parentPort.postMessage({error:true})}
})
