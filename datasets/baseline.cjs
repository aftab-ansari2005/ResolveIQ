// Dependency-free lexical comparator, independent of the Python stack.
const {history:docs,evaluation:all}=require('./generate.cjs')
const cases=all.filter(c=>!c.expect) // safety cases are not retrieval questions
const words=s=>s.toLowerCase().match(/[a-z0-9]+/g)||[]
const fields=d=>words(d.title+' '+d.description+' '+(d.service||''))
const counts={},index=docs.map(d=>{
 const row={}
 for(const w of fields(d))row[w]=(row[w]||0)+1
 for(const w in row)counts[w]=(counts[w]||0)+1
 return {row,d,len:fields(d).length}
})
const mean=a=>a.reduce((a,b)=>a+b,0)/a.length
const avg=mean(index.map(x=>x.len))
const rows=cases.map(c=>{
 const start=Date.now(),q=fields(c)
 const ranked=index.map(({row,d,len})=>{
  let score=0
  for(const w of q){
   if(!Object.hasOwn(row,w))continue
   score+=Math.log(1+(docs.length-counts[w]+.5)/(counts[w]+.5))*row[w]*2.5/(row[w]+1.5*(.25+.75*len/avg))
  }
  return {score,d}
 }).sort((a,b)=>b.score-a.score).slice(0,5)
 const best=ranked[0].d,hits=ranked.filter(x=>x.d.subcategory===c.subcategory)
 const answer=ranked[0].score>=5&&best.service!=='Unknown'?{ref:best.ticket_id,action:best.resolution}:null
 const source=answer&&docs.find(d=>d.ticket_id===answer.ref)
 return {title:c.title,expected:c.category,predicted:best.category,priority:c.priority,prediction:best.priority,precision:hits.length/5,recall:hits.length/docs.filter(x=>x.subcategory===c.subcategory).length,rr:hits.length?1/(1+ranked.indexOf(hits[0])):0,answer,correct:!!source&&source.subcategory===c.subcategory,supported:!!source&&answer.action===source.resolution,ms:Date.now()-start}
})
function f1(a,b){
 return mean([...new Set(rows.flatMap(r=>[r[a],r[b]]))].map(label=>{
  const tp=rows.filter(r=>r[a]===label&&r[b]===label).length
  return 2*tp/(rows.filter(r=>r[a]===label).length+rows.filter(r=>r[b]===label).length)
 }))
}
const answered=rows.filter(r=>r.answer)
const metrics={model:'BM25 nearest incident only, synthetic',n:rows.length,macro_f1:f1('expected','predicted'),priority_macro_f1:f1('priority','prediction'),precision5:mean(rows.map(r=>r.precision)),recall5:mean(rows.map(r=>r.recall)),MRR5:mean(rows.map(r=>r.rr)),answered:answered.length,citation_accuracy:mean(answered.map(r=>+r.correct)),groundedness:mean(answered.map(r=>+r.supported)),mean_ms:mean(rows.map(r=>r.ms))}
console.log(JSON.stringify({metrics,rows},null,2))
