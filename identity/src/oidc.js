import * as oidc from 'openid-client';

export function createOIDCProvider(fetchOverride){
 async function config(env){
  const issuer=new URL(env.OIDC_ISSUER);
  if(issuer.protocol!=='https:'||issuer.username||issuer.password||issuer.search||issuer.hash)throw Error('Bad issuer');
  const options={execute:[oidc.enableNonRepudiationChecks]};
  if(fetchOverride)options[oidc.customFetch]=fetchOverride;
  return oidc.discovery(issuer,env.OIDC_CLIENT_ID,env.OIDC_CLIENT_SECRET,undefined,options);
 }
 return {
  async start(env,flow){
   const c=await config(env);
   return oidc.buildAuthorizationUrl(c,{scope:'openid',response_type:'code',redirect_uri:flow.callback,
    state:flow.state,nonce:flow.nonce,code_challenge:flow.challenge,code_challenge_method:'S256'}).href;
  },
  async verify(env,url,flow){
   const c=await config(env);
   const tokens=await oidc.authorizationCodeGrant(c,url,{pkceCodeVerifier:flow.verifier,expectedState:flow.state,expectedNonce:flow.nonce,idTokenExpected:true});
   return tokens.claims()||{};
  }
 };
}
