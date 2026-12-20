// Only transient load measurements live here. Business state stays in PostgreSQL.
export function supervise(cluster,cfg){
  const workers=new Map()
  let stopping=false,quietSince=Date.now(),lastStart=0
  function add(){
    const worker=cluster.fork()
    const state={active:0,ready:false,draining:false}
    workers.set(worker,state)
    lastStart=quietSince=Date.now()
    worker.on('listening',()=>{state.ready=true})
    worker.on('message',m=>{
      if(m?.type==='load' && Number.isSafeInteger(m.active))state.active=m.active
    })
    worker.on('exit',()=>{
      workers.delete(worker)
      if(!stopping)console.log('Gateway workers remaining',workers.size)
      if(!stopping && !state.draining && !state.ready)stop(1)
    })
  }
  for(let i=0;i<cfg.min;i++)add()
  const timer=setInterval(()=>{
    if(stopping)return
    const count=workers.size
    if(count<cfg.min){add();return}
    const states=[...workers.values()]
    if(states.some(s=>!s.ready||s.draining))return
    const load=states.reduce((n,s)=>n+s.active,0)
    if(load>=count*cfg.concurrency*0.7){
      quietSince=Date.now()
      if(count<cfg.max && Date.now()-lastStart>=1000)add()
    }else if(load>0)quietSince=Date.now()
    else if(count>cfg.min && Date.now()-quietSince>=cfg.idleSeconds*1000){
      const [worker,state]=[...workers].at(-1)
      state.draining=true
      quietSince=Date.now()
      worker.process.kill('SIGTERM')
    }
  },250)
  function stop(code){
    if(stopping)return
    stopping=true
    clearInterval(timer)
    process.exitCode=code
    for(const worker of workers.keys())worker.process.kill('SIGTERM')
  }
  process.once('SIGTERM',()=>stop(0))
  process.once('SIGINT',()=>stop(0))
}
