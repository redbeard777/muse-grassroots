let engine, samples;
self.onmessage=async ({data})=>{
 try {
  if(data.type==='init'){
   samples=new Float64Array(data.samples);
   engine ||= import('./wasm/muse_v6_wasm.js').then(async m=>{await m.default();return m;});
   await engine; self.postMessage({type:'ready'});return;
  }
  engine ||= import('./wasm/muse_v6_wasm.js').then(async m=>{await m.default();return m;});
  const m=await engine;
  const {id,frequency,damping,model=id%5,mass=0.05,travel=0.05}=data;
  const a=samples || (data.samples ? new Float64Array(data.samples) : Float64Array.from({length:6000},(_,i)=>Math.sin(2*Math.PI*2*i/200)));
  const [power,energy,peak,valid]=m.run_design(a,model,mass,frequency,damping,travel);
  if (![power,energy,peak,valid].every(Number.isFinite)) throw Error('Nonfinite simulation result');
  self.postMessage({id,frequency,damping,model,mass,travel,power,energy,peak:valid===1?peak:peak*1000,valid});
 } catch(e){self.postMessage({error:String(e)});}
};