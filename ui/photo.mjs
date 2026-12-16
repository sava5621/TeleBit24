export function bounded(view,box){
  const scale=Math.min(12,Math.max(1,view.scale))
  const clamp=(n,max)=>Math.sign(n)*Math.min(Math.abs(n),Math.max(0,max))
  return {scale,x:clamp(view.x,(box.iw*scale-box.w)/2),y:clamp(view.y,(box.ih*scale-box.h)/2)}
}
export function magnify(view,box,value,x=0,y=0){
  const scale=Math.max(1,Math.min(12,value))
  const ratio=scale/view.scale
  return bounded({scale,x:x-(x-view.x)*ratio,y:y-(y-view.y)*ratio},box)
}
