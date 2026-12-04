let engine;
self.onmessage=async ({data})=>{
 try {
  engine ||= import('./wasm/muse_v6_wasm.js').then(async m=>{await m.default();return m;});
  const m=await engine;
  const {id,frequency,damping}=data;
  const model=id%5, mass=0.05, travel=0.05;
  const a=data.samples ? new Float64Array(data.samples) : Float64Array.from({length:6000},(_,i)=>Math.sin(2*Math.PI*2*i/200));
  const [power,energy,peak,valid]=m.run_design(a,model,mass,frequency,damping,travel);
  self.postMessage({id,frequency,damping,model,mass,travel,power,energy,peak,valid});
 } catch(e){self.postMessage({error:String(e)});}
};