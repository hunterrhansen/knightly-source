// Only public build artifacts enter the cache. Never cache API or auth traffic.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
// Expo Hosting answers /games only from a file of that name, not games/index.html.
copyFileSync(join(dir, 'games/index.html'), join(dir, 'games.html'));
// Pages that open from data on the device, by the address they answer.
const pages = {
  '^/$': 'index.html',
  '^/practice/?$': 'practice.html',
  '^/games/?$': 'games/index.html',
  '^/openings/?$': 'openings.html',
  '^/progress/?$': 'progress/index.html',
  '^/lesson-intro/?$': 'lesson-intro.html',
  '^/watch/?$': 'watch.html',
  '^/account/?$': 'account.html',
  '^/account-settings/?$': 'account-settings.html',
  '^/connect-games/?$': 'connect-games.html',
  '^/games/[0-9]+/?$': 'games/[gameId].html',
  '^/review/[0-9]+/?$': 'review/[gameId].html',
};
const files = readdirSync(dir, { recursive: true }).filter(
  (name) =>
    name === 'offline-study.html' ||
    Object.values(pages).includes(name) ||
    name === 'canvaskit.wasm' ||
    (/^(assets|_expo\/static)\//.test(name) &&
      /\.(js|css|png|webp|svg|jpg|ttf|otf|woff2?|wasm)$/.test(name)),
);
if (
  !files.includes('offline-study.html') ||
  !Object.values(pages).every((name) => files.includes(name)) ||
  !files.some((n) => n.endsWith('.js'))
)
  throw Error('Missing static offline pages');
const hash = createHash('sha256');
for (const file of files.sort())
  hash.update(file).update(readFileSync(join(dir, file)));
const cache = `knightly-study-${hash.digest('hex').slice(0, 16)}`;
writeFileSync(
  join(dir, 'study-sw.js'),
  `
const cache=${JSON.stringify(cache)}
const files=${JSON.stringify(files.map((f) => `/${f}`))}
const pages=${JSON.stringify(Object.entries(pages).map(([path, name]) => [path, `/${name}`]))}
self.addEventListener('install',event=>event.waitUntil(caches.open(cache).then(c=>c.addAll(files))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('knightly-study-')&&name!==cache)await caches.delete(name)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const r=event.request
 const u=new URL(r.url)
 if(r.method!=='GET'||u.origin!==self.location.origin)return
 const page=['/offline-study','/sign-in'].includes(u.pathname)?'/offline-study.html':pages.find(([path])=>new RegExp(path).test(u.pathname))?.[1]
 if(r.mode==='navigate'&&page){
   event.respondWith((async()=>{
     // Static hosts answer 404 for a game's own address; the saved page is the right one.
     let response
     try{response=await fetch(r);if(response.ok||response.type==='opaqueredirect')return response}catch{}
     return (await (await caches.open(cache)).match(page))||response||Response.error()
   })())
 }else if(files.includes(decodeURI(u.pathname))){
   event.respondWith(caches.open(cache).then(async c=>(await c.match(r,{ignoreSearch:true}))||fetch(r)))
 }
})
`,
);
