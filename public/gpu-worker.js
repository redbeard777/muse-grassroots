// Explicitly invoked local benchmark; no network upload.
let device, buffers=[];
const shader = `
struct Design { model:f32, mass:f32, freq:f32, damping:f32, travel:f32, }
struct Result { power:f32, energy:f32, peak:f32, valid:f32, }
@group(0) @binding(0) var<storage,read> designs:array<Design>;
@group(0) @binding(1) var<storage,read> accel:array<f32>;
@group(0) @binding(2) var<storage,read_write> results:array<Result>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>) {
 let id=gid.x;
 if(id>=arrayLength(&designs)){return;}
 let d=designs[id];
 let w=6.283185307179586*d.freq;
 let k=d.mass*w*w;
 let c=2.0*d.damping*d.mass*w;
 let h=0.00125;
 var x=0.0; var v=0.0; var e=0.0; var peak=0.0;
 for(var i=0u;i<arrayLength(&accel);i=i+1u){
  for(var j=0u;j<4u;j=j+1u){
   let z=x/d.travel; let z2=z*z; let z3=z2*z;
   var force=z;
   switch u32(d.model){
    case 1u:{force=z+2.0*z3;}
    case 2u:{force=z-0.8*z3+0.6*z3*z2;}
    case 3u:{force=-z+4.0*z3;}
    case 4u:{force=-z+4.0*z3+0.3*z2;}
    default:{}
   }
   v=v+(-accel[i]-(k*d.travel*force+c*v)/d.mass)*h;
   x=x+v*h; peak=max(peak,abs(x));
   if(peak>d.travel){results[id]=Result(0.0,0.0,peak*1000.0,0.0);return;}
   e=e+c*0.5*v*v*h;
  }
 }
 results[id]=Result(e/(f32(arrayLength(&accel))*0.005)*1000.0,e/3.6,peak*1000.0,1.0);
}`;
async function gpu(a,ds){
 if(!navigator.gpu)throw Error('WebGPU unavailable in this browser');
 const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('No WebGPU adapter');
 device=await adapter.requestDevice();
 const module=device.createShaderModule({code:shader});
 const info=await module.getCompilationInfo();
 const errors=info.messages.filter(m=>m.type==='error');
 if(errors.length)throw Error(errors.map(m=>m.message).join('; '));
 const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}});
 const flat=Float32Array.from(ds.flatMap(d=>[d.model,d.mass,d.frequency,d.damping,d.travel]));
 const input=Float32Array.from(a);
 function buf(size,usage,arr){const b=device.createBuffer({size,usage});buffers.push(b);if(arr)device.queue.writeBuffer(b,0,arr);return b;}
 const start=performance.now();
 const db=buf(flat.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST,flat);
 const ab=buf(input.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST,input);
 const bytes=ds.length*16;
 const out=buf(bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
 const read=buf(bytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
 const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:db}},{binding:1,resource:{buffer:ab}},{binding:2,resource:{buffer:out}}]});
 const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
 pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(Math.ceil(ds.length/64));pass.end();
 encoder.copyBufferToBuffer(out,0,read,0,bytes);device.queue.submit([encoder.finish()]);
 await read.mapAsync(GPUMapMode.READ);
 const values=new Float32Array(read.getMappedRange()).slice();read.unmap();
 return {ms:performance.now()-start,values};
}
self.onmessage=async e=>{
 try{
 const n=e.data.n;
 if(![120,480,1800].includes(n))throw Error('Invalid benchmark size');
 const a=Float64Array.from({length:1200},(_,i)=>Math.sin(2*Math.PI*2*i/200));
 const ds=Array.from({length:n},(_,i)=>({model:i%5,mass:[.025,.05,.1][Math.floor(i/5)%3],frequency:1+11*Math.floor(i/15)/(Math.ceil(n/15)-1),damping:[.25,.75][Math.floor(i/3)%2],travel:.05}));
 const m=await import('./wasm/muse_v6_wasm.js');await m.default();
 let cpu=[],start=performance.now();
 for(const d of ds){const r=m.run_design(a,d.model,d.mass,d.frequency,d.damping,d.travel);cpu.push([r[0],r[1],r[3]===1?r[2]:r[2]*1000,r[3]]);}
 const cpuMs=performance.now()-start;
 self.postMessage({type:'cpu',n,cpuMs});
 try{
 const g=await gpu(a,ds);
 let failed=0,maxPowerDiff=0;
 for(let i=0;i<n;i++){const r=cpu[i],q=g.values.subarray(i*4,i*4+4);
 if(!Array.from(q).every(Number.isFinite)||r[3]!==q[3]||[0,1,2].some(k=>Math.abs(r[k]-q[k])>1e-5+0.005*Math.abs(r[k])))failed++;
 if(Number.isFinite(q[0]))maxPowerDiff=Math.max(maxPowerDiff,Math.abs(q[0]-r[0]));}
 self.postMessage({type:'done',n,cpuMs,gpuMs:g.ms,failed,maxPowerDiff});
 }catch(err){self.postMessage({type:'fallback',n,cpuMs,error:String(err)});}
 }catch(err){self.postMessage({type:'error',error:String(err)});}
 finally{for(const b of buffers)b.destroy();buffers=[];device?.destroy();}
};