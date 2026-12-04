import {WorkerEntrypoint} from 'cloudflare:workers';
import {createBroker,redeemIdentity} from './broker.js';
import {createOIDCProvider} from './oidc.js';

export default createBroker(createOIDCProvider());
export class PulseIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'pulse');}}
export class TraceIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'trace');}}
export class JworksIdentity extends WorkerEntrypoint {
 fetch(req){return redeemIdentity(req,this.env,'jworks');}
 // Keep Python-to-JavaScript RPC to primitive types: no request/response proxies.
 async redeem(code,verifier){
  if(typeof code!=='string'||code.length!==43||typeof verifier!=='string'||verifier.length!==43)return 'null';
  const request=new Request('https://identity.jworks.internal/redeem',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,verifier})
  });
  const response=await redeemIdentity(request,this.env,'jworks');
  return response.ok ? response.text() : 'null';
 }
}
