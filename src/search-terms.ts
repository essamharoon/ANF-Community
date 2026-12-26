// Keep combining marks in words. ICU supplies boundaries for scripts without spaces.
const segmenter=new Intl.Segmenter('und',{granularity:'word'})
export function searchTerms(text:string){
  const normalized=text.normalize('NFKC').toLowerCase().replace(/[ً-ْـ]/g,'').replace(/[إأآ]/g,'ا')
  const words:string[]=[]
  for(const run of normalized.match(/[\p{L}\p{M}\p{N}]+/gu)??[]){
    const word=run.replace(/^ال/,'')
    if(!word)continue
    words.push(word)
    if(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(word)){
      for(const part of segmenter.segment(word))if(part.isWordLike&&part.segment!==word)words.push(part.segment)
    }
  }
  return words
}
