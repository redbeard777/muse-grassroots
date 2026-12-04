export {Pilot} from './pilot.js';
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/health')return Response.json({status:'ok',service:'muse-grassroots'});
 if(url.pathname.startsWith('/api/pilot/')){
 if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return Response.json({error:'Same origin required'},{status:403});
 return env.PILOT.get(env.PILOT.idFromName('synthetic-v1')).fetch(request);
 }
 return env.ASSETS.fetch(request);
}};