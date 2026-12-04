import {WorkerEntrypoint} from 'cloudflare:workers';
import * as oidc from 'openid-client';
import {createBroker,redeemIdentity} from './broker.js';

async function oidcConfig(env){
 // The issuer is a trusted deployment setting, never chosen by the browser.
 const issuer = new URL(env.OIDC_ISSUER);
 if(issuer.protocol!=='https:'||issuer.username||issuer.password||issuer.search||issuer.hash)throw Error('Bad issuer');
 return oidc.discovery(issuer,env.OIDC_CLIENT_ID,env.OIDC_CLIENT_SECRET,undefined,{execute:[oidc.enableNonRepudiationChecks]});
}
export default createBroker({
 async start(env,flow){
  const config=await oidcConfig(env);
  return oidc.buildAuthorizationUrl(config,{scope:'openid',response_type:'code',redirect_uri:flow.callback,
   state:flow.state,nonce:flow.nonce,code_challenge:flow.challenge,code_challenge_method:'S256'}).href;
 },
 async verify(env,url,flow){
  const config=await oidcConfig(env);
  const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:flow.verifier,expectedState:flow.state,expectedNonce:flow.nonce,idTokenExpected:true});
  return tokens.claims()||{};
 }
});
export class PulseIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'pulse');}}
export class TraceIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'trace');}}
export class JworksIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'jworks');}}
