import {WorkerEntrypoint} from 'cloudflare:workers';
import hq from './worker.js';
import {lookupIdentityAccess} from './identity-access.js';
export default hq;
export class IdentityAccess extends WorkerEntrypoint{
 async fetch(request){
  const u=new URL(request.url),env=this.env;
  const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  if(u.origin!=='https://reylex.hq.internal'||u.pathname!=='/identity/lookup'||u.search||request.method!=='POST'||env.REYLEX_ID_HQ_PILOT!=='true')return response({error:'Unavailable'},404);
  try{
   const {issuer,subject,product}=await request.json();
   if(issuer!==env.REYLEX_OIDC_ISSUER||!issuer||typeof subject!=='string'||!subject||subject.length>255||!['pulse','jworks','trace'].includes(product))return response({grants:[]});
   return response({grants:await lookupIdentityAccess(env.DB,issuer,subject,product)});
  }catch{return response({error:'Unavailable'},503);}
 }
}
