import test from 'node:test'
import assert from 'node:assert/strict'
import {bounded,magnify} from '../ui/photo.mjs'
import {taskReference,patternSeed,patternCells} from '../ui/discussions.mjs'
import {lane,transitions} from '../ui/board.mjs'
import {inFolder} from '../ui/preferences.mjs'
import {Workspace} from '../ui/store.mjs'
import {task,message,mergeMessages,pushMessage} from '../ui/model.mjs'
import {firstLink,portalLink} from '../ui/links.mjs'
import {Portal} from '../app/portal.cjs'
import {address,metadata,publicIP,resolveTarget} from '../app/links.cjs'
import {emojis} from '../scripts/emojis.mjs'

test('Wheel zoom anchors the pointer and panning stops at the image edges',()=>{
  const box={w:800,h:600,iw:800,ih:600}
  const fit={x:0,y:0,scale:1}
  const zoom=magnify(fit,box,2,100,-120)
  assert.deepEqual(zoom,{scale:2,x:-100,y:120})
  assert.deepEqual(magnify(zoom,box,1,100,-120),fit)
  assert.deepEqual(bounded({...zoom,x:900,y:-1200},box),{scale:2,x:400,y:-300})
  assert.equal(bounded({...zoom,x:85},{...box,iw:200}).x,0)
  assert.equal(magnify(fit,box,99).scale,12)
})

test('A chat linked to a task is not a group, even after upgrading old preferences',()=>{
  for(const row of [{chat:{entity_type:'TASKS_TASK',entity_id:31}},{entityType:'TASK',entityId:'31'},{type:'task_chat',taskId:31}]){
    const c={...taskReference(row),group:true,id:'chat70'}
    assert.equal(c.taskId,'31')
    assert(inFolder({id:'task-chats'},c))
    assert(!inFolder({id:'groups',ids:['chat70'],groups:true},c))
    assert(!inFolder({id:'custom',ids:[],groups:true},c))
    assert(inFolder({id:'custom',ids:[],tasks:true},c))
  }
  assert.deepEqual(taskReference({chat:{entityType:'SONET_GROUP',entityId:31}}),{})
})

test('Identicons are symmetric and retain the same seed across task renames',()=>{
  const s=new Workspace({}, {id:1},'demo',()=>{})
  const t={id:'21',title:'Презентация',chatId:71}
  s.linkDiscussion(t)
  const seed=patternSeed('  презентация ')
  assert.equal(s.chats.chat71.pattern,seed)
  const changed={...t,title:'Новая презентация'}
  s.linkDiscussion(changed)
  assert.equal(changed.pattern,seed)
  assert.notEqual(seed,patternSeed(changed.title))
  const cells=patternCells(seed)
  assert(cells.length>0)
  for(const [x,y] of cells)assert(cells.some(([a,b])=>a===4-x&&b===y))
})

test('Board uses actual task status, deadline, review, and portal permissions',()=>{
  assert.equal(lane({status:2}),'active')
  assert.equal(lane({status:3}),'doing')
  assert.equal(lane({status:3,deadline:30},31),'late')
  assert.equal(lane({status:4}),'review')
  assert.equal(lane({status:5,deadline:30},31),'done')
  assert.equal(lane({status:6}),'later')
  const t=task({id:9,status:3,taskControl:'Y',createdBy:7,responsibleId:9,action:{defer:false}})
  assert.deepEqual(transitions(t,'9'),{active:'pause',review:'complete'})
  assert.deepEqual(transitions(t,'7'),{active:'pause',done:'complete'})
  assert.deepEqual(transitions({status:4,action:{disapprove:false}}),{done:'approve'})
  assert.deepEqual(transitions({status:5}),{active:'renew'})
})

test('Group and task creation only send the selected roles and allowed fields',async()=>{
  const p=new Portal({origin:'https://test.bitrix24.ru',session:{},identity:{user:{id:1}},send(){}})
  const calls=[]
  p.request=async(method,params)=>{calls.push([method,params]);return method==='im.chat.add'?75:{task:{id:55}}}
  await assert.rejects(p.run('createGroup',{title:'Test',users:[1]}))
  assert.equal(await p.run('createGroup',{title:' Test ',users:[1,3,'3',7]}),75)
  assert.deepEqual(calls.shift(),['im.chat.add',{TYPE:'CHAT',TITLE:'Test',USERS:[3,7]}])
  const base={title:'Draft',responsible:'3',important:true}
  await assert.rejects(p.run('saveTask',{...base,startPlan:'2030-01-02',endPlan:'2030-01-01'}))
  await assert.rejects(p.run('saveTask',{...base,id:'23',parentId:23}))
  await p.run('saveTask',{...base,helpers:['5'],watchers:['6'],projectId:'44',parentId:'40',tags:[' x ','x','y'],
    control:true,flexible:false,workTime:true,minutes:120,startPlan:'2030-01-01',endPlan:'2030-01-02',extra:'unused'})
  const [method,{fields}]=calls.shift()
  assert.equal(method,'tasks.task.add')
  assert.deepEqual(fields,{TITLE:'Draft',DESCRIPTION:'',RESPONSIBLE_ID:3,PRIORITY:2,DEADLINE:'',ACCOMPLICES:[5],AUDITORS:[6],
    GROUP_ID:44,PARENT_ID:40,TAGS:['x','y'],TASK_CONTROL:'Y',ALLOW_CHANGE_DEADLINE:'N',MATCH_WORK_TIME:'Y',TIME_ESTIMATE:7200,
    ALLOW_TIME_TRACKING:'Y',START_DATE_PLAN:'2030-01-01T00:00:00.000Z',END_DATE_PLAN:'2030-01-02T00:00:00.000Z'})
  await p.run('saveTask',{...base,id:55})
  assert(!('TAGS' in calls.shift()[1].fields))
  await p.run('pause',{id:55})
  assert.deepEqual(calls.shift(),['tasks.task.pause',{taskId:55}])
  p.close()
})

test('Link previews use portal URL entries, attachments and push data without fetching',()=>{
  const url='https://example.com/doc'
  const raw={id:5,text:url,params:{URL_ID:[3]}}
  const card={url,title:'Guide',description:'Read this'}
  const msg=message(raw,{}, {3:card})
  assert.deepEqual(msg.link,card)
  assert.deepEqual(portalLink({params:{ATTACH:[{BLOCKS:[{LINK:{LINK:url,NAME:'Guide',DESC:'Read this'}}]}]}}),card)
  assert.deepEqual(pushMessage({message:{...raw,chatId:30},urls:[{...card,id:3}]},'1',{},'messageChat').msg.link,card)
  assert.deepEqual(mergeMessages([msg],[message(raw)])[0].link,card)
  assert.equal(mergeMessages([msg],[message({...raw,text:'changed'})])[0].link,undefined)
  assert.equal(firstLink('`https://example.org/` [Docs]('+url+')'),url)
  assert.equal(firstLink('```\n'+url+'\n```'),'')
})

test('HTTPS link cards exclude private addresses and resolve relative preview images',()=>{
  for(const url of ['http://example.org','https://localhost','https://127.0.0.1','https://[::1]','https://example.org:8080','file:///test'])assert.throws(()=>address(url))
  for(const ip of ['127.0.0.1','0.0.0.0','192.168.1.1','169.254.169.254','10.0.0.1','::1','fc00::1','::ffff:127.0.0.1','2001:db8::1'])assert.equal(publicIP(ip),false)
  assert.throws(()=>resolveTarget([{family:4,address:'8.8.8.8'},{family:4,address:'10.0.0.1'}]))
  assert.throws(()=>resolveTarget([{family:4,address:'198.18.0.1'}]))
  assert.deepEqual(metadata('<head><title>Old</title><meta property="og:title" content="A &amp; B"><meta name="description" content="Test"><meta property="og:image" content="/image.png"></head><body><title>Ignore</title>','https://example.org/doc'),
    {title:'A & B',description:'Test',image:'https://example.org/image.png'})
})

test('All emoji tiles including flags and skin tone pairs are in the packaged sheet',()=>{
  const tiles=emojis.flatMap(e=>[e,...e[6]])
  assert.equal(tiles.length,new Set(tiles.map(e=>e[0])).size)
  assert(tiles.length>=3786)
  assert(tiles.every(([,x,y])=>x>=0&&x<62&&y>=0&&y<62))
  assert(tiles.some(e=>e[0]==='🇷🇺'))
  assert(emojis.some(e=>e[4].includes('лошадь')))
})
