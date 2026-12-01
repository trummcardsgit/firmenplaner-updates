// Build a separate staging ZIP directory. Never modify the production checkout.
import {cpSync,writeFileSync,mkdirSync,readFileSync,readdirSync} from "node:fs";
import {resolve} from "node:path";
import {prepareVendor} from "./prepare-vendor.mjs";
const out=resolve("cloud/staging-preview");
const url=process.env.TP_STAGING_URL||"https://cpycfxolqpidfjbhhsmr.supabase.co";
const key=process.env.TP_STAGING_PUBLISHABLE_KEY||"sb_publishable_oS2Ri8VlhEqv1XDBwkUahQ_zVEEtyHG";
const blocked=["ilmwoapvcluoravpsrjv","hgdexyvtgfffcasfpjyu"];
if(url&&(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||blocked.some(id=>url.includes(id))||url!=="https://cpycfxolqpidfjbhhsmr.supabase.co"))throw Error("Staging URL must be separate from production");
if(key&&!key.startsWith("sb_publishable_"))throw Error("Only a publishable key may be supplied");
if(Boolean(url)!==Boolean(key))throw Error("Supply both staging URL and publishable key");
mkdirSync(out,{recursive:true});
cpSync("cloud/public",out,{recursive:true});
writeFileSync(out+"/config.js","window.TRUMMPLANER_CONFIG = "+JSON.stringify({supabaseUrl:url,supabasePublishableKey:key,staging:true})+";\n");
let html=readFileSync(out+"/index.html","utf8").replace("<title>RHTFLOW</title>","<title>RHTFLOW 2.0 – TEST</title>");
html=html.replace('<div id="setup-warning" class="warning hidden">Die Supabase-Verbindung wurde noch nicht eingerichtet. Siehe README.md.</div>','<div class="warning">TESTVERSION – keine produktiven Daten verwenden.</div><div id="setup-warning" class="warning hidden">Die Test-Datenbank wurde noch nicht eingerichtet.</div>');
html=html.replaceAll("ilmwoapvcluoravpsrjv.supabase.co","cpycfxolqpidfjbhhsmr.supabase.co");
writeFileSync(out+"/index.html",html);
await prepareVendor(out);
const manifest=JSON.parse(readFileSync(out+"/manifest.webmanifest","utf8"));manifest.name="RHTFLOW TEST";manifest.short_name="RHTFLOW TEST";manifest.id="/rhtflow-test/";manifest.start_url="/rhtflow-test/";manifest.scope="/rhtflow-test/";writeFileSync(out+"/manifest.webmanifest",JSON.stringify(manifest,null,2));
let worker=readFileSync(out+"/sw.js","utf8").replace('trummplaner-pwa-v2.0.0-dev.7','rhtflow-staging-v2.0.0-dev.7').replace('k.startsWith("trummplaner-pwa-v")||k.startsWith("rhtflow-pwa-v")','k.startsWith("trummplaner-staging-v")||k.startsWith("rhtflow-staging-v")');// Isolated TEST release files get unique URLs to prevent mixed cached UI builds.
// Keep stable URLs for old open tabs and the service worker itself.
const version=worker.match(/const CACHE=CACHE_PREFIX\+"v(\d+\.\d+\.\d+)/)?.[1];
if(!version)throw Error("Missing release version");
const prefix="rht-v"+version.replaceAll(".","")+"-";
const versioned=new Set(readdirSync(out).filter(f=>/\.(?:js|css)$/.test(f)&&f!=="sw.js"&&!f.startsWith("rht-v")));
const rewrite=text=>text.replace(/(["'])\.\/([a-z0-9][a-z0-9.-]*\.(?:js|css))\1/gi,(all,q,file)=>versioned.has(file)?q+"./"+prefix+file+q:all);
for(const file of versioned){const original=readFileSync(out+"/"+file,"utf8");writeFileSync(out+"/"+prefix+file,file.endsWith(".js")?rewrite(original):original);}
html=rewrite(html).replace(/(<meta name="rhtflow-version" content=")[^"]+(")/,(_,a,b)=>a+version+b).replace("<title>RHTFLOW 2.0 – TEST</title>","<title>RHTFLOW TEST "+version+"</title>").replace('<div class="eyebrow">RHTFLOW 2.1</div>','<div class="eyebrow">RHTFLOW TEST '+version+'</div>').replace("TESTVERSION – keine produktiven Daten verwenden.","TESTVERSION "+version+" – keine produktiven Daten verwenden.");
writeFileSync(out+"/index.html",html);
worker=worker.replace("const ASSETS=[","const ASSETS=["+[...versioned].map(f=>JSON.stringify("./"+prefix+f)).join(",")+",");
writeFileSync(out+"/release.json",JSON.stringify({version,entry:prefix+"app.js",frameCss:prefix+"avatar-frames.css"}));
writeFileSync(out+"/sw.js",worker);
console.log(url?"Staging build configured":"Staging build with login disabled until configured");
