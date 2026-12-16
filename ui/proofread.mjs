export function wordAt(text,offset,word){
  if(!word||offset<0||offset>text.length)return null
  const start=text.lastIndexOf(word,offset)
  if(start<0||offset>start+word.length)return null
  const end=start+word.length
  if(/[\p{L}\p{M}\d_]/u.test((text[start-1]||'')+(text[end]||'')))return null
  return {start,end,word}
}
