import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter,once} from 'node:events'
import {Portal} from '../app/portal.cjs'

const auth=()=>Response.json({error:'NO_AUTH_FOUND'},{status:401})
const identity=(id=17)=>({user:{id},csrf:'new'})
const ok=result=>Response.json({result})
const original=()=>({user:{id:17},csrf:'initial'})
const wait=()=>new Promise(resolve=>setImmediate(resolve))
function fixture(t,overrides={}){
  const events=[],calls=[]
  let restores=0
  const p=new Portal({origin:'https://test.bitrix24.ru',identity:original(),send:e=>events.push(e),
    restore:signal=>{restores++;return overrides.restore?overrides.restore(signal):identity()},
    session:{fetch:async(url,init)=>{
      const u=new URL(url)
      const method=u.searchParams.get('action')||u.pathname.slice(6,-5)
      const token=new URLSearchParams(init.body).get('sessid')
      calls.push({method,token})
      const response=await overrides.request?.(method,token,init)
      return response||(token==='initial'?auth():ok(method==='user.current'?{ID:'17'}:method==='im.message.add'?111:true))
    }}})
  t.after(()=>p.close())
  return {p,calls,events,restores:()=>restores}
}

test('One hidden restore for simultaneous failures. New writes wait for identity validation',async t=>{
  const hold=Promise.withResolvers()
  const {p,restores,calls,events}=fixture(t,{restore:()=>hold.promise})
  const reactions=p.request('im.dialog.get')
  const history=p.request('im.recent.list')
  await wait()
  const send=p.run('send',{id:'3',text:'Hi'})
  await wait()
  assert.equal(calls.length,2)
  assert.equal(restores(),1)
  hold.resolve(identity())
  await Promise.all([reactions,history,send])
  assert.equal(calls[2].method,'user.current')
  assert.deepEqual(calls.filter(c=>c.method==='im.message.add'),[{method:'im.message.add',token:'new'}])
  assert(calls.slice(2).every(c=>c.token==='new'))
  assert.equal(restores(),1)
  assert.deepEqual(events,[])
})

test('Idle preflight refreshes before writing and does not poll after normal activity',async t=>{
  const {p,calls,restores}=fixture(t)
  p.lastAccess=Date.now()-20*60*1000
  await Promise.all([p.run('complete',{id:'1'}),p.run('start',{id:'2'})])
  await p.run('renew',{id:'3'})
  assert.equal(restores(),1)
  assert.deepEqual(calls.map(c=>c.method),['user.current','user.current','tasks.task.complete','tasks.task.start','tasks.task.renew'])
  assert(calls.slice(1).every(c=>c.token==='new'))
})

test('A batch needs recovery only when all commands failed authentication',async t=>{
  const {p,restores}=fixture(t,{request:(m,token)=>m==='batch'&&token==='initial'
    ?ok({result:{},result_error:{a:{error:'SESSION_EXPIRED'}}}):null})
  const cmd={a:'tasks.task.get?taskId=1'}
  assert.equal(await p.request('batch',{cmd}),true)
  assert.equal(restores(),1)
  const mixed=fixture(t,{request:()=>ok({result:{a:{}},result_error:{b:{error:'NO_AUTH_FOUND'}}})})
  await mixed.p.request('batch',{cmd:{...cmd,b:'im.dialog.get?DIALOG_ID=4'}})
  assert.equal(mixed.restores(),0)
})

test('Writes, reactions, read markers and mixed batches cannot be replayed after authorization fails',async t=>{
  for(const method of ['im.message.add','im.chat.add','im.v2.Chat.Message.Reaction.add','im.dialog.read','tasks.task.add','tasks.task.complete','batch']){
    const {p,calls,events}=fixture(t)
    await assert.rejects(p.request(method,{cmd:{read:'im.dialog.get',write:'tasks.task.complete?taskId=1'}}),{code:'NOT_REPLAYED'})
    assert.equal(calls.filter(c=>c.method===method).length,1)
    assert.deepEqual(events,[])
    assert.equal(await p.request('im.recent.list'),true)
  }
  const {p}=fixture(t)
  assert.equal(await p.request('batch',{cmd:{detail:'tasks.task.get?taskId=1',check:'task.checklistitem.getlist?TASKID=1'}}),true)
})

test('Web actions, HTML login responses and expired_token recover. Unrelated errors do not sign out',async t=>{
  const cases=[
    [true,()=>Response.json({status:'error',errors:[{code:'invalid_csrf'}]})],
    [false,()=>new Response('<form/>',{headers:{'content-type':'text/html'}})],
    [false,()=>Response.json({error:'expired_token'})],
    [false,()=>new Response(null,{status:302,headers:{location:'/auth/'}})]
  ]
  for(const [web,old] of cases){
    const {p,events}=fixture(t,{request:(method,token,init)=>{
      if(method==='user.current')return
      if(web)assert.equal(init.headers['X-Bitrix-Csrf-Token'],token)
      if(token==='initial')return old()
      return web?Response.json({status:'success',data:42}):ok(42)
    }})
    assert.equal(await p.request('im.v2.Chat.Message.list',{},web),42)
    assert.deepEqual(events,[])
  }
  for(const status of [403,429,502,503]){
    const {p,restores,events}=fixture(t,{request:()=>new Response('error',{status,headers:{'content-type':'text/html'}})})
    await assert.rejects(p.request('im.dialog.get'),{code:status===403?'ACCESS_DENIED':'NETWORK'})
    assert.equal(restores(),0)
    assert.deepEqual(events,[])
  }
})

test('Expired and switched accounts stay signed out, including after machine resume',async t=>{
  for(const overrides of [{restore:()=>null},{restore:()=>identity(99)},{request:m=>m==='user.current'?ok({ID:99}):null},{request:auth}]){
    const {p,events,calls}=fixture(t,overrides)
    await assert.rejects(p.request('im.recent.list'),{code:'AUTH'})
    await assert.rejects(p.run('send',{id:'5',text:'Hi'}),{code:'AUTH'})
    p.reconnect()
    assert(!calls.some(c=>c.method==='im.message.add'))
    assert.deepEqual(events,[{type:'expired'}])
  }
})

test('Transient failure during recovery keeps the workspace available for the next attempt',async t=>{
  let down=true
  const {p,events}=fixture(t,{restore:()=>{if(down)throw Error('offline');return identity()}})
  await assert.rejects(p.request('im.dialog.get'),{code:'NETWORK'})
  down=false
  assert(await p.request('im.dialog.get'))
  assert.deepEqual(events,[])
})

test('Old responses cannot roll back a refreshed session or start a second restore',async t=>{
  const delayed=Promise.withResolvers(),rejection=Promise.withResolvers()
  const {p,restores}=fixture(t,{request:(m,token)=>{
    if(token==='initial'&&m==='im.recent.list')return delayed.promise
    if(token==='initial'&&m==='im.dialog.get')return rejection.promise
    if(token==='new'&&m==='user.current')return Response.json({result:{ID:17},sessid:'rotated'})
  }})
  const late=p.request('im.recent.list'),other=p.request('im.dialog.get')
  await p.request('pull.config.get')
  delayed.resolve(Response.json({result:true,sessid:'obsolete'}))
  rejection.resolve(auth())
  await Promise.all([other,late])
  assert.equal(restores(),1)
  assert.equal(p.csrf,'rotated')
})

test('Logout cancels pending recovery and never revives a closed account',async t=>{
  const hold=Promise.withResolvers()
  let signal
  const {p,events,calls}=fixture(t,{restore:s=>{signal=s;return hold.promise}})
  const read=p.request('im.recent.list')
  await wait()
  p.close()
  assert.equal(signal.aborted,true)
  hold.resolve(identity())
  await assert.rejects(read,/Сеанс завершён/)
  assert.equal(calls.length,1)
  assert.equal(p.csrf,null)
  assert.deepEqual(events,[])
})

test('WebSocket channel renewal resumes at the last cursor without resetting the dialog', {timeout:5000}, async t=>{
  const config={server:{websocket_secure:'wss://rtc.bitrix24.tech/subws/',version:4},channels:{private:{id:'demo'}}}
  const {p,events,restores}=fixture(t,{request:(m,token)=>m==='pull.config.get'&&token==='new'?ok(config):null})
  const opened=new EventEmitter()
  const urls=[]
  p.pull.open=url=>{
    const ws=new EventEmitter()
    ws.terminate=()=>{}
    urls.push(new URL(url))
    setImmediate(()=>{ws.emit('open');opened.emit('ready',ws)})
    return ws
  }
  p.pull.config=config
  const first=once(opened,'ready')
  await p.pull.start()
  const [ws]=await first
  const next=once(opened,'ready')
  ws.emit('message',JSON.stringify({mid:'51',text:{module_id:'pull',command:'config_expire'}}))
  await next
  assert.equal(urls[1].searchParams.get('mid'),'51')
  assert.equal(restores(),1)
  assert.equal(events.at(-1).state,'online')
  assert(!events.some(e=>e.type==='expired'))
})
