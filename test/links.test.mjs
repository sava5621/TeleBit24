import test from 'node:test'
import assert from 'node:assert/strict'
import {preview} from '../app/links.cjs'

function fixture(reply){
  const api=[],local=[]
  const lookup=async host=>[{family:4,address:host==='private.example.org'?'10.0.0.5':'8.8.8.8'}]
  const get=async (url,options)=>{
    api.push({url,options})
    return reply()
  }
  const read=async({u},image,signal)=>{
    local.push({url:u.href,image,signal})
    return {url:u.href,type:image?'image/png':'text/html',body:Buffer.from(image?'img':
      '<title>Direct</title><meta name="description" content="From page"><meta property="og:image" content="/cover.png">')}
  }
  return {api,local,run:(url='https://example.org/')=>preview(url,{lookup,get,read,portalHost:'company.example.org'})}
}

test('OpenUnfurl gets just the encoded URL without a fragment and the page is not fetched again',async()=>{
  const f=fixture(()=>Response.json({title:'  Test\n page  ',description:'a'.repeat(500),image:'https://cdn.example.org/test.png'}))
  const card=await f.run('https://example.org/guide?lang=ru&part=a%20b#private')
  assert.deepEqual(card,{source:'openunfurl',title:'Test page',description:'a'.repeat(340),image:'data:image/png;base64,aW1n'})
  assert.equal(f.api.length,1)
  const {url,options}=f.api[0]
  assert.equal(url.origin+url.pathname,'https://openunfurl.vercel.app/api/unfurl')
  assert.deepEqual([...url.searchParams],[['url','https://example.org/guide?lang=ru&part=a%20b']])
  assert.equal(options.credentials,'omit')
  assert.equal(options.redirect,'error')
  assert.deepEqual(Object.keys(options.headers),['Accept','User-Agent'])
  assert.deepEqual(f.local.map(r=>[r.url,r.image]),[['https://cdn.example.org/test.png',true]])
})

for(const [reason,reply] of Object.entries({
  'rate limit':()=>new Response(null,{status:429}),
  'server error':()=>new Response(null,{status:503}),
  'network failure':()=>{throw new TypeError('network')},
  'timeout':()=>{throw new DOMException('timeout','TimeoutError')},
  'non-JSON content':()=>new Response('<html>'),
  'malformed JSON':()=>new Response('{',{headers:{'content-type':'application/json'}}),
  'oversize body':()=>Response.json({title:'x'.repeat(65536)}),
  'API error':()=>Response.json({error:'failed',title:'Error'}),
  'unsuccessful result':()=>Response.json({success:false,description:'Error'}),
  'empty metadata':()=>Response.json({title:'   ',description:{},image:'https://example.org/discard.png'})
})){
  test('Direct preview takes over on '+reason,async()=>{
    const f=fixture(reply)
    const result=await f.run()
    assert.deepEqual(result,{title:'Direct',description:'From page',source:'direct',image:'data:image/png;base64,aW1n'})
    assert.equal(f.api.length,1)
    assert.deepEqual(f.local.map(r=>[r.url,r.image]),[['https://example.org/',false],['https://example.org/cover.png',true]])
    assert.notEqual(f.api[0].options.signal,f.local[0].signal)
  })
}

test('The portal and recognizable private links never go to the preview provider',async()=>{
  const f=fixture(()=>Response.json({title:'unexpected'}))
  for(const url of [
    'https://company.example.org/doc','https://docs.company.example.org/doc','https://company.bitrix24.ru/',
    'https://example.org/invite/abc','https://example.org/%61uth/link','https://example.org/?access_token=demo',
    'https://example.org/?X-Amz-Signature=demo','https://example.org/?api_key=demo','https://t.me/+example',
    'https://example.org/?next=https%3A%2F%2Fexample.org','https://example.org/'+'a'.repeat(40)
  ])assert.equal((await f.run(url)).source,'direct')
  assert.equal(f.api.length,0)
})

test('Validate DNS before calling the service and before loading its thumbnail',async()=>{
  const f=fixture(()=>Response.json({title:'Public',image:'https://private.example.org/cover.png'}))
  await assert.rejects(f.run('https://private.example.org/'))
  assert.equal(f.api.length,0)
  assert.deepEqual(await f.run(),{title:'Public',description:'',source:'openunfurl'})
  assert.equal(f.local.length,0)
})

test('Both failures leave a retryable error without the address or provider details',async()=>{
  await assert.rejects(preview('https://example.org/',{
    lookup:async()=>[{address:'8.8.8.8',family:4}],
    get:async()=>new Response(null,{status:503}),
    read:async()=>{throw Error('private data')}
  }),{message:'Сайт не предоставил предпросмотр'})
})
