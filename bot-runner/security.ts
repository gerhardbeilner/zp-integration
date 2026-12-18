import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { assertTarget, normalizeOrigin } from '../src/lib/automation.ts';
export { redact } from '../src/lib/automation.ts';
export function isPublicIp(raw:string):boolean {
 const ip=raw.toLowerCase();
 if(isIP(ip)===4){const p=ip.split('.').map(Number);const [a=0,b=0,c=0]=p;return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);}
 // Only global-unicast IPv6. Reject mapped IPv4, documentation, NAT64, transition/tunnel ranges.
 if(isIP(ip)===6)return /^[23]/.test(ip)&&!ip.startsWith('2001:')&&!ip.startsWith('2002:')&&!ip.includes('.');
 return false;
}
export function allowedOrigins(job:string[], global:string[],local=false){
 const g=new Set(global.map(v=>normalizeOrigin(v,local)));const result=job.map(v=>normalizeOrigin(v,local));
 if(!result.length||result.some(v=>!g.has(v)))throw new Error('Testziel fehlt in der unabhängigen Worker-Freigabe.');return result;
}
export async function resolvePinned(url:string,origins:string[],local=false, resolver=lookup){
 const u=assertTarget(url,origins,local);const addresses=await resolver(u.hostname,{all:true,verbatim:true});
 if(!addresses.length||addresses.some(a=>!isPublicIp(a.address)&&!(local&&['127.0.0.1','::1'].includes(a.address))))throw new Error('Interne oder nicht öffentliche Netzwerkadresse blockiert.');
 return {url:u,address:addresses[0]!.address,family:addresses[0]!.family};
}
