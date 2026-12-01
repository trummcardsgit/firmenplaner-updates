// Version the final production artifacts only AFTER original branding and
// vendor integrity have been prepared. Preserve existing PWA identity and DB.
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {resolve} from "node:path";
const out=resolve("cloud/public");
const read=file=>readFileSync(out+"/"+file,"utf8");
const write=(file,value)=>writeFileSync(out+"/"+file,value);
const cfg=read("config.js");
const manifest=JSON.parse(read("manifest.webmanifest"));
if(!cfg.includes("ilmwoapvcluoravpsrjv")||cfg.includes("cpycfxolqpidfjbhhsmr")||cfg.includes("hgdexyvtgfffcasfpjyu"))throw Error("Refusing non-production database");
if(manifest.id!=="./"||manifest.scope!=="./"||manifest.start_url!=="./"||manifest.name!=="RHTFLOW"||manifest.short_name!=="RHTFLOW")throw Error("Production install identity must stay unchanged");
let worker=read("sw.js"),html=read("index.html");
const version=worker.match(/const CACHE=CACHE_PREFIX\+"v(\d+\.\d+\.\d+)/)?.[1];
if(!version)throw Error("Missing production release version");
const prefix="rht-v"+version.replaceAll(".","")+"-";
const versioned=new Set(readdirSync(out).filter(f=>/\.(?:js|css)$/.test(f)&&f!=="sw.js"&&!f.startsWith("rht-v")));
const rewrite=value=>value.replace(/(["'])\.\/([a-z0-9][a-z0-9.-]*\.(?:js|css))\1/gi,(all,q,file)=>versioned.has(file)?q+"./"+prefix+file+q:all);
for(const file of versioned){const original=read(file);write(prefix+file,file.endsWith(".js")?rewrite(original):original);}
if(!html.includes('<div class="eyebrow">RHTFLOW 2.1</div>'))throw Error("Missing production version label");
html=rewrite(html).replace(/(<meta name="rhtflow-version" content=")[^"]+(")/,(_,a,b)=>a+version+b)
 .replace("<title>RHTFLOW</title>","<title>RHTFLOW "+version+"</title>")
 .replace('<div class="eyebrow">RHTFLOW 2.1</div>','<div class="eyebrow">RHTFLOW '+version+'</div>');
write("index.html",html);
worker=worker.replace("const ASSETS=[","const ASSETS=["+[...versioned].map(f=>JSON.stringify("./"+prefix+f)).join(",")+",");
write("sw.js",worker);
write("release.json",JSON.stringify({version,entry:prefix+"app.js",frameCss:prefix+"avatar-frames.css"}));
console.log("Production release "+version+": versioned module graph, original production config and install identity retained");
