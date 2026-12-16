export function taskReference(row={}){
  const c=row.chat||row
  const types=[c.entity_type,c.entityType,c.ENTITY_TYPE,c.type,c.typeName,c.type_name,c.entityLink?.type,row.entity_type,row.entityType,row.type]
  const linked=types.some(v=>/^(tasks?(_task)?|tasks?[_-]?chat)$/i.test(String(v)))
  const taskId=c.taskId||c.task_id||row.taskId||(linked&&(c.entity_id||c.entityId||c.ENTITY_ID||c.entityLink?.id||row.entity_id||row.entityId))
  if(!linked&&!taskId)return {}
  return {isTask:true,taskId:/^[1-9]\d*$/.test(taskId)?String(taskId):''}
}
export function patternSeed(name){
  let h=2166136261
  for(const c of String(name).normalize('NFC').trim().toLowerCase())h=Math.imul(h^c.codePointAt(0),16777619)
  return (h>>>0)||1
}
export function patternCells(seed){
  const cells=[]
  let n=seed
  for(let y=0;y<5;y++)for(let x=0;x<3;x++){
    n=(Math.imul(n,1664525)+1013904223)>>>0
    if(n>>>31||x===2&&y===2){
      cells.push([x,y])
      if(x<2)cells.push([4-x,y])
    }
  }
  return cells
}
