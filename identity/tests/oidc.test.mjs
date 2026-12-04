import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {createOIDCProvider} from '../src/oidc.js';

const issuer='https://provider.fixture.invalid', callback='https://reylex-id.jeffmyall6.workers.dev/identity/callback';
const env={OIDC_ISSUER:issuer,OIDC_CLIENT_ID:'fixture-client',OIDC_CLIENT_SECRET:'fixture-not-live'};
const flow={state:'fixture-state',nonce:'fixture-nonce',verifier:'QOOpR3PnSqbYAYJ3AE4tZ8csZ4Z69Tw2low7iMTO-JU',callback};
flow.challenge=createHash('sha256').update(flow.verifier).digest('base64url');
const landing=new URL(callback+'?code=fixture-code&state='+flow.state);
const validKey=await generateKeyPair('RS256',{extractable:true});
const wrongKey=await generateKeyPair('RS256');
const jwk=await exportJWK(validKey.publicKey);Object.assign(jwk,{kid:'fixture-key',alg:'RS256',use:'sig'});

function adapter(mode){
 const provider={
  issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',
  response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],
  code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['client_secret_post','client_secret_basic']
 };
 return createOIDCProvider(async (raw,init)=>{
  const u=new URL(raw.url||raw);
  if(u.href===issuer+'/.well-known/openid-configuration')return Response.json(provider);
  if(u.href===issuer+'/jwks')return Response.json({keys:[jwk]});
  if(u.href===issuer+'/token'){
   const params=new URLSearchParams(init.body);
   assert.equal(params.get('code_verifier'),flow.verifier);
   assert.equal(params.get('redirect_uri'),callback);
   const jwt=await new SignJWT({nonce:mode==='nonce'?'wrong-nonce':flow.nonce})
    .setProtectedHeader({alg:'RS256',kid:'fixture-key'})
    .setIssuer(issuer).setSubject('local-fixture-sub').setAudience(mode==='aud'?'wrong-client':env.OIDC_CLIENT_ID)
    .setIssuedAt().setExpirationTime('5m')
    .sign(mode==='signature'?wrongKey.privateKey:validKey.privateKey);
   return Response.json({access_token:'discarded-fixture-token',token_type:'Bearer',id_token:jwt});
  }
  throw Error('Unexpected fixture URL '+u.href);
 });
}

test('real OIDC library validates PKCE, state, nonce, audience, and signature',async()=>{
 const client=adapter();
 const begin=new URL(await client.start(env,flow));
 assert.equal(begin.searchParams.get('code_challenge_method'),'S256');
 assert.equal(begin.searchParams.get('code_challenge'),flow.challenge);
 const claims=await client.verify(env,landing,flow);
 assert.equal(claims.sub,'local-fixture-sub');
 await assert.rejects(client.verify(env,new URL(callback+'?state=wrong-state&code=fixture-code'),flow));
 for(const mode of ['nonce','aud','signature'])await assert.rejects(adapter(mode).verify(env,landing,flow));
});
