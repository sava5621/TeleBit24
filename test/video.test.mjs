import test from 'node:test'
import assert from 'node:assert/strict'
import {videoStreams} from '../app/video.cjs'

test('Video URLs are opaque and carry only media and byte ranges through the portal session',async()=>{
  const upstream='https://demo.bitrix24.ru/mock.mp4?file=sample'
  let active
  const videos=videoStreams(async(url,options)=>{
    assert.equal(url,upstream)
    assert.equal(options.credentials,'include')
    assert.deepEqual(options.headers,{Range:'bytes=100-102'})
    active=options.signal
    return new Response(new Uint8Array([5,6,7]),{status:206,headers:{
      'content-disposition':'attachment','content-type':'application/octet-stream',
      'content-range':'bytes 100-102/999','content-length':'3','accept-ranges':'bytes','x-private':'test'
    }})
  })
  const src=videos.open(upstream,'Видео.MP4')
  assert.match(src,/^telebit-video:\/\/media\/[\da-f-]+$/)
  const res=await videos.handle(new Request(src,{headers:{Range:'bytes=100-102'}}))
  assert.equal(res.status,206)
  assert.equal(res.headers.get('content-type'),'video/mp4')
  assert.equal(res.headers.get('content-range'),'bytes 100-102/999')
  assert.equal(res.headers.get('content-disposition'),null)
  assert.equal(res.headers.get('x-private'),null)
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],[5,6,7])
  videos.close(src)
  assert(active.aborted)
  assert.equal((await videos.handle(new Request(src))).status,404)
})

test('Unregistered, malformed and expired requests never reach the portal',async()=>{
  let count=0
  const videos=videoStreams(()=>{count++;return new Response('login',{headers:{'Content-Type':'text/html'}})})
  const src=videos.open('https://demo.bitrix24.ru/file','demo.webm')
  assert.equal((await videos.handle(new Request(src+'x'))).status,404)
  assert.equal((await videos.handle(new Request(src,{method:'POST'}))).status,404)
  assert.equal((await videos.handle(new Request(src,{headers:{Range:'bytes=1-2,3-4'}}))).status,416)
  assert.equal(count,0)
  assert.equal((await videos.handle(new Request(src))).status,502)
  videos.clear()
  assert.equal((await videos.handle(new Request(src))).status,404)
  assert.equal(count,1)
})
