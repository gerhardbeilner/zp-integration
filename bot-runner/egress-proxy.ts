import http from 'node:http';
import net from 'node:net';
import { resolvePinned } from './security.ts';
/** The browser talks only to this loopback proxy. DNS is checked AND the connection is pinned to the checked IP. */
export async function createEgressProxy(origins:string[],local=false){
 const sockets=new Set<net.Socket>();
 const server=http.createServer(async(req,res)=>{
  // Production allows HTTPS CONNECT only. HTTP exists solely in the local fixture harness.
  if(!local){res.writeHead(403).end();return;}
  try{const p=await resolvePinned(req.url??'',origins,true);const upstream=http.request({hostname:p.address,port:p.url.port||80,path:p.url.pathname+p.url.search,method:req.method,headers:{...req.headers,host:p.url.host},timeout:10000},r=>{res.writeHead(r.statusCode??502,r.headers);r.pipe(res);});upstream.on('error',()=>res.writeHead(502).end());req.pipe(upstream);}catch{res.writeHead(403).end();}
 });
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
 server.on('connect',async(req,client,head)=>{
  try{
   const p=await resolvePinned(`https://${req.url??''}`,origins,local);
   const upstream=net.connect({host:p.address,port:Number(p.url.port)||443,family:p.family});
   sockets.add(upstream);upstream.on('close',()=>sockets.delete(upstream));
   upstream.setTimeout(30000,()=>upstream.destroy());
   upstream.once('connect',()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);client.pipe(upstream);upstream.pipe(client);});
   upstream.on('error',()=>client.destroy());client.on('error',()=>upstream.destroy());client.on('close',()=>upstream.destroy());
  }catch{client.end('HTTP/1.1 403 Forbidden\r\n\r\n');}
 });
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
 const address=server.address();if(!address||typeof address==='string')throw new Error('Proxy-Start fehlgeschlagen.');
 return {server:`http://127.0.0.1:${address.port}`,close:async()=>{for(const socket of sockets)socket.destroy();await new Promise<void>(r=>server.close(()=>r()));}};
}
