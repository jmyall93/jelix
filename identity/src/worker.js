import {WorkerEntrypoint} from 'cloudflare:workers';
import {createBroker,redeemIdentity} from './broker.js';
import {createOIDCProvider} from './oidc.js';

export default createBroker(createOIDCProvider());
export class PulseIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'pulse');}}
export class TraceIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'trace');}}
export class JworksIdentity extends WorkerEntrypoint {fetch(req){return redeemIdentity(req,this.env,'jworks');}}
