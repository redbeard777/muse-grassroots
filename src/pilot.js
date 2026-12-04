import { DurableObject } from 'cloudflare:workers';
const N=120, LEASE=90000;
export function design(id){return {id,model:id%5,mass:[.025,.05,.1][Math.floor(id/5)%3],frequency:[1,2,5,8][Math.floor(id/15)%4],damping:[.25,.75][Math.floor(id/60)],travel:.05};}
export function reference(d){
 let x=0,v=0,e=0,peak=0,t=0;
 const w=2*Math.PI*d.frequency,k=d.mass*w*w,c=2*d.damping*d.mass*w,h=.00125;
 for(let i=0;i<1200;i++){const a=Math.sin(2*Math.PI*2*i/200);
 for(let j=0;j<4;j++){const z=x/d.travel;
 const f=k*d.travel*[z,z+2*z**3,z-.8*z**3+.6*z**5,-z+4*z**3,-z+4*z**3+.3*z**2][d.model];
 v+=(-a-(f+c*v)/d.mass)*h;x+=v*h;
 peak=Math.max(peak,Math.abs(x));
 if(!Number.isFinite(x)||peak>d.travel)return {power:0,energy:0,peak:peak*1000,valid:0};
 e+=c*.5*v*v*h;t+=h;
 }}
 return {power:e/Math.max(t,.005)*1000,energy:e/3.6,peak:peak*1000,valid:1};
}
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
export class Pilot extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, token TEXT, until_ms INTEGER, result TEXT)");}
 async fetch(req){
 const path=new URL(req.url).pathname, now=Date.now();
 if(req.method==='GET'&&path==='/api/pilot/status'){
 const done=this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE result IS NOT NULL").one().n;
 const leased=this.sql.exec("SELECT COUNT(*) AS n FROM jobs WHERE result IS NULL AND until_ms>?",now).one().n;
 return json({version:'synthetic-v1',total:N,verified:done,leased});
 }
 if(req.method!=='POST'||!['/api/pilot/claim','/api/pilot/submit','/api/pilot/release'].includes(path))return json({error:'Unknown route'},404);
 if(path.endsWith('/claim')){
 const taken=new Set(this.sql.exec("SELECT id FROM jobs WHERE result IS NOT NULL OR until_ms>?",now).toArray().map(r=>r.id));
 let id=0;while(id<N&&taken.has(id))id++;
 if(id===N)return json({job:null});
 const token=crypto.randomUUID();
 this.sql.exec("INSERT INTO jobs(id,token,until_ms) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET token=excluded.token,until_ms=excluded.until_ms",id,token,now+LEASE);
 return json({job:design(id),token,leaseMs:LEASE});
 }
 let body;try{
 const reader=req.body?.getReader();if(!reader)return json({error:'Body required'},400);
 let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2048){await reader.cancel();return json({error:'Body too large'},413);}parts.push(value);}
 const buf=new Uint8Array(size);let offset=0;for(const p of parts){buf.set(p,offset);offset+=p.length;}body=JSON.parse(new TextDecoder().decode(buf));
 }catch{return json({error:'Invalid JSON'},400);}
 if(!body||!Number.isInteger(body.id)||body.id<0||body.id>=N||typeof body.token!=='string'||body.token.length!==36)return json({error:'Invalid lease'},400);
 const row=this.sql.exec("SELECT * FROM jobs WHERE id=?",body.id).toArray()[0];
 if(!row||row.result!==null||row.token!==body.token||row.until_ms<Date.now())return json({error:'Expired or invalid lease'},409);
 if(path.endsWith('/release')){this.sql.exec("DELETE FROM jobs WHERE id=?",body.id);return json({released:true});}
 const expected=reference(design(body.id)),r=body.result;
 if(!r||r.valid!==expected.valid||!['power','energy','peak'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&Math.abs(r[k]-expected[k])<=1e-7+1e-5*Math.abs(expected[k])))return json({error:'Verification mismatch'},422);
 this.sql.exec("UPDATE jobs SET result=?,token=NULL,until_ms=0 WHERE id=?",JSON.stringify(expected),body.id);
 return json({verified:true});
 }
}
