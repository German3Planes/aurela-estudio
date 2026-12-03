import { greetings, type ClientProfile, type Greeting } from "../lib/client-profile";
import { galleryMediaType, GALLERY_FORMAT_ERROR, MAX_GALLERY_FILE_SIZE } from "../lib/gallery-media";
import { handleClientEventRequest, handleGuestRequest } from "./guest-portal";

type Bindings={DB:D1Database, BUCKET:R2Bucket, STUDIO_EMAIL?:string, CLEANUP_SERVICE_TOKEN?:string};
const now=()=>Date.now();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
const json=(data:unknown,status=200,headers:Record<string,string>={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store",...headers}});
const profileColumns="p.display_name AS displayName,p.greeting,p.event";

function parseProfile(body:Record<string,unknown>,previous?:ClientProfile|null):ClientProfile|null{
 const displayName=body.displayName??previous?.displayName??"";
 const greeting=body.greeting??previous?.greeting??"neutral";
 const event=body.event??previous?.event??"";
 if(typeof displayName!=="string"||displayName.trim().length>100||
    typeof event!=="string"||event.trim().length>150||
    typeof greeting!=="string"||!Object.hasOwn(greetings,greeting))return null;
 return {displayName:displayName.trim(),event:event.trim(),greeting:greeting as Greeting};
}

function saveProfile(db:D1Database,dni:string,profile:ClientProfile){
 return db.prepare(`INSERT INTO client_profiles (dni,display_name,greeting,event) VALUES (?,?,?,?)
  ON CONFLICT(dni) DO UPDATE SET display_name=excluded.display_name,greeting=excluded.greeting,event=excluded.event`)
  .bind(dni,profile.displayName,profile.greeting,profile.event);
}

async function hash(password:string,salt:string){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:new TextEncoder().encode(salt),iterations:100000},key,256));
}
function canRunCleanup(req: Request, expected?: string) {
 const supplied = req.headers.get("X-Aurela-Cleanup-Token");
 if (!expected || !supplied || supplied.length !== expected.length) return false;
 let difference = 0;
 for (let index = 0; index < expected.length; index++) {
  difference |= supplied.charCodeAt(index) ^ expected.charCodeAt(index);
 }
 return difference === 0;
}
const dayMs = 86400000;
const graceMs = 15 * dayMs;

async function ensureRetention(db:D1Database){
 await db.prepare("CREATE TABLE IF NOT EXISTS album_retention (album TEXT PRIMARY KEY, purge_at INTEGER NOT NULL)").run();
}

function addMonths(start:number,months:number){
 const date=new Date(start),day=date.getUTCDate();
 date.setUTCDate(1);
 date.setUTCMonth(date.getUTCMonth()+months);
 const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
 date.setUTCDate(Math.min(day,last));
 return date.getTime();
}

export async function purge(env:Bindings){
 const db=env.DB;
 await ensureRetention(db);
 const cutoff=now();
 // Claim overdue galleries before deleting objects so reactivation cannot race cleanup.
 await db.prepare(`INSERT INTO album_retention (album,purge_at)
  SELECT a.id,0 FROM albums a LEFT JOIN album_retention r ON r.album=a.id
  WHERE a.expires<=? AND COALESCE(r.purge_at,a.expires+?)<=?
  ON CONFLICT(album) DO UPDATE SET purge_at=0`).bind(cutoff,graceMs,cutoff).run();
 const expired=await db.prepare("SELECT m.id FROM media m JOIN album_retention r ON r.album=m.album WHERE r.purge_at=0 LIMIT 100").all<{id:string}>();
 if(expired.results.length){
  const ids=expired.results.map(x=>x.id); await env.BUCKET.delete(ids);
  await db.batch(ids.map(id=>db.prepare("DELETE FROM media WHERE id=?").bind(id)));
 }
 await db.batch([db.prepare("DELETE FROM albums WHERE id IN (SELECT album FROM album_retention WHERE purge_at=0) AND NOT EXISTS(SELECT 1 FROM media WHERE media.album=albums.id)"),db.prepare("DELETE FROM album_retention WHERE purge_at=0 AND NOT EXISTS(SELECT 1 FROM albums WHERE id=album_retention.album)"),db.prepare("DELETE FROM sessions WHERE expires<=?").bind(now()),db.prepare("DELETE FROM guest_sessions WHERE expires<=?").bind(now()),db.prepare("DELETE FROM attempts WHERE until<=?").bind(now())]);
 return expired.results.length;
}
export async function portal(req:Request,env:Bindings){
 const url=new URL(req.url),path=url.pathname.slice(5),db=env.DB,post=req.method==="POST";
 if(post && req.headers.get("origin") && req.headers.get("origin")!==url.origin)return json({},403);
 const guestResponse=await handleGuestRequest(req,db,path,url);
 if(guestResponse)return guestResponse;
 const fail=(s:string,n=400)=>json({error:s},n);
 const token=(req.headers.get("cookie")||"").match(/(?:^|; *)aurela_session=([a-f0-9-]+)/)?.[1]||"";
 const cookie=(v:string,age:number)=>({ "Set-Cookie":"aurela_session="+v+"; Path=/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Strict"});
 if(path==="limpieza" && post){
  if(!canRunCleanup(req,env.CLEANUP_SERVICE_TOKEN))return fail("Acceso de servicio requerido.",403);
  return json({eliminados:await purge(env)});
 }
 if(path==="login" && post){
  const b=await req.json() as Record<string,string>,dni=String(b.dni||"").replace(/\./g,"");
  if(!/^\d{7,8}$/.test(dni)||typeof b.password!=="string"||b.password.length>160)return fail("Revisá tu DNI y contraseña.");
  const limitKey=req.headers.get("cf-connecting-ip")||"local";
  const hits=await db.prepare("INSERT INTO attempts(id,count,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count").bind(limitKey,now()+600000,now(),now()).first<{count:number}>();
  if((hits?.count||0)>25)return fail("Hubo varios intentos. Volvé a probar en diez minutos.",429);
  const c=await db.prepare("SELECT * FROM clients WHERE dni=?").bind(dni).first<{salt:string,hash:string}>();
  const check=await hash(b.password,c?.salt||"aurela-inactive-account");
  if(!c||c.hash!==check)return fail("El DNI o la contraseña son incorrectos.",401);
  const id=crypto.randomUUID()+crypto.randomUUID();await db.prepare("INSERT INTO sessions VALUES (?,?,?)").bind(id,dni,now()+86400000).run();
  return json({ok:true},200,cookie(id,86400));
 }
 if(path==="logout" && post){await db.prepare("DELETE FROM sessions WHERE token=?").bind(token).run();return json({},200,cookie("",0))}
 if(path.startsWith("estudio")){
  await db.prepare("CREATE TABLE IF NOT EXISTS studio_auth(id INTEGER PRIMARY KEY, salt TEXT, hash TEXT, session TEXT, expires INTEGER)").run();
  const auth=await db.prepare("SELECT * FROM studio_auth WHERE id=1").first<{salt:string,hash:string,session:string,expires:number}>();
  const session=req.headers.get("cookie")?.match(/(?:^|; *)__Host-aurela_admin=([a-f0-9-]+)/)?.[1];
  const authorized=!!auth && !!session && auth.session===session && auth.expires>now();
  if(path==="estudio/status")return json({setup:!auth,authorized});
  if(path==="estudio/logout" && post){
   if(authorized)await db.prepare("UPDATE studio_auth SET session=NULL WHERE session=?").bind(session).run();
   return json({ok:true},200,{"Set-Cookie":"__Host-aurela_admin=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0"});
  }
  if(path==="estudio/access" && post){
   const {password,next,code}=await req.json() as Record<string,string>;
   const ip="admin:"+ (req.headers.get("cf-connecting-ip")||"local");
   const hits=await db.prepare("INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count").bind(ip,now()+600000,now(),now()).first<{count:number}>();
   if(!hits || hits.count>15)return fail("Esperá diez minutos para volver a intentar.",429);
   if(typeof password!=="string" || password.length>160)return fail("Contraseña inválida.",401);
   if(!auth){
    if(password!=="admin" || typeof code!=="string" || hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code)))!=="b25cc43453c5a4151231f55a3fa2b40308ff56eb19299cc3313519c4c3b65450")return fail("Revisá la contraseña inicial y el código.",401);
   }else if(await hash(password,auth.salt)!==auth.hash || (next && !authorized))return fail("Acceso denegado.",401);
   if((!auth || next!==undefined) && (typeof next!=="string" || next.length<12 || next.length>160))return fail("Elegí una contraseña de 12 a 160 caracteres.");
   const salt=next?crypto.randomUUID():auth!.salt;
   const digest=next?await hash(next,salt):auth!.hash;
   const sid=crypto.randomUUID()+crypto.randomUUID(),expires=now()+8*3600000;
   const result=auth
    ? await db.prepare("UPDATE studio_auth SET salt=?,hash=?,session=?,expires=? WHERE id=1 AND hash=?").bind(salt,digest,sid,expires,auth.hash).run()
    : await db.prepare("INSERT OR IGNORE INTO studio_auth VALUES(1,?,?,?,?)").bind(salt,digest,sid,expires).run();
   if(!result.meta.changes)return fail("Actualizá la página e intentá de nuevo.",409);
   return json({ok:true},200,{"Set-Cookie":"__Host-aurela_admin="+sid+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800"});
  }
  if(!authorized)return fail("Ingresá con la contraseña del estudio.",403);
  await ensureRetention(db);
  if(path==="estudio" && req.method==="GET"){
   return json((await db.prepare(`SELECT a.*, COUNT(m.id) AS total, COALESCE(r.purge_at,a.expires+?) AS purgeAt
    FROM albums a LEFT JOIN album_retention r ON r.album=a.id LEFT JOIN media m ON m.album=a.id
    WHERE r.purge_at IS NULL OR r.purge_at>0 GROUP BY a.id ORDER BY a.expires DESC`).bind(graceMs).all()).results);
  }
  if(path==="estudio/retencion" && post){
   const {album,dni,action,months}=await req.json() as Record<string,string>;
   if(!album || !dni || !["hold","reactivate"].includes(action))return fail("Revisá los datos de la galería.");
   const timestamp=now();
   const eligible=`a.id=? AND a.dni=? AND a.expires<=? AND COALESCE(r.purge_at,a.expires+?)>?
    AND EXISTS(SELECT 1 FROM clients WHERE clients.dni=a.dni)`;
   if(action==="hold"){
    const result=await db.prepare(`INSERT INTO album_retention (album,purge_at)
     SELECT a.id,COALESCE(r.purge_at,a.expires+?)+? FROM albums a
     LEFT JOIN album_retention r ON r.album=a.id WHERE ${eligible}
     ON CONFLICT(album) DO UPDATE SET purge_at=excluded.purge_at`)
     .bind(graceMs,graceMs,album,dni,timestamp,graceMs,timestamp).run();
    if(!result.meta.changes)return fail("Ya terminó el plazo para conservar esta galería.",409);
   }else{
    if(![1,3].includes(Number(months)))return fail("Elegí 1 o 3 meses.");
    const expires=addMonths(timestamp,Number(months));
    const [result]=await db.batch([
     db.prepare(`UPDATE albums SET expires=? WHERE id IN (SELECT a.id FROM albums a
      LEFT JOIN album_retention r ON r.album=a.id WHERE ${eligible})`)
      .bind(expires,album,dni,timestamp,graceMs,timestamp),
     db.prepare("DELETE FROM album_retention WHERE album=? AND purge_at>0 AND EXISTS(SELECT 1 FROM albums WHERE id=? AND dni=? AND expires=?)").bind(album,album,dni,expires),
    ]);
    if(!result.meta.changes)return fail("Ya terminó el plazo para reactivar esta galería.",409);
   }
   return json({ok:true});
  }
  if(path==="estudio/archivos"){
   const album=url.searchParams.get("album");
   if(!album || !await db.prepare("SELECT id FROM albums WHERE id=? AND expires>?").bind(album,now()).first())return fail("Galería vencida o no disponible.",410);
   if(req.method==="GET")return json((await db.prepare(`SELECT m.id,m.name,m.type,(h.media_id IS NOT NULL) AS featured FROM media m
    LEFT JOIN media_highlights h ON h.media_id=m.id WHERE m.album=? ORDER BY m.rowid`).bind(album).all()).results);
   if(post){
    const {id,action,name,featured}=await req.json() as {id:string,action:string,name?:string,featured?:boolean};
    if(!await db.prepare("SELECT id FROM media WHERE album=? AND id=?").bind(album,id).first())return fail("Archivo no disponible.",404);
    if(action==="delete"){await env.BUCKET.delete(id); await db.prepare("DELETE FROM media WHERE id=? AND album=?").bind(id,album).run();}
    else if(action==="rename" && name?.trim())await db.prepare("UPDATE media SET name=? WHERE id=? AND album=?").bind(name.trim().slice(0,180),id,album).run();
    else if(action==="feature" && typeof featured==="boolean"){
     if(featured)await db.prepare(`INSERT INTO media_highlights (media_id)
      SELECT m.id FROM media m JOIN albums a ON a.id=m.album WHERE m.id=? AND m.album=? AND a.expires>?
      ON CONFLICT(media_id) DO NOTHING`).bind(id,album,now()).run();
     else await db.prepare("DELETE FROM media_highlights WHERE media_id=?").bind(id).run();
    }
    else return fail("Revisá la operación.");
    return json({ok:true});
   }
  }
  if(path==="estudio/clientes" && req.method==="GET"){
   const clients=await db.prepare(`SELECT c.dni, ${profileColumns} FROM clients c LEFT JOIN client_profiles p ON p.dni=c.dni ORDER BY c.dni`).all();
   return json(clients.results);
  }
  if(path==="estudio/clientes" && post){
   const body=await req.json() as Record<string,unknown>;
   const dni=String(body.dni??"").replace(/\./g,"");
   const previous=String(body.previous??"").replace(/\./g,"");
   const password=body.password??"";
   if(!/^\d{7,8}$/.test(dni) || (previous && !/^\d{7,8}$/.test(previous)))
    return fail("Ingresá un DNI válido.");
   if(body.action==="delete"){
    await db.batch([
     db.prepare("INSERT OR REPLACE INTO album_retention (album,purge_at) SELECT id,0 FROM albums WHERE dni=?").bind(dni),
     db.prepare("UPDATE albums SET expires=? WHERE dni=? AND expires>?").bind(now(),dni,now()),
     db.prepare("DELETE FROM sessions WHERE dni=?").bind(dni),
     db.prepare("DELETE FROM clients WHERE dni=?").bind(dni),
    ]);
    return json({ok:true});
   }
   if(body.action!=="save")return fail("Operación inválida.");
   if(typeof password!=="string" || ((!previous || password) && (password.length<10 || password.length>160)))
    return fail("La contraseña debe tener entre 10 y 160 caracteres.");
   const existing=previous ? await db.prepare(`SELECT c.dni, ${profileColumns} FROM clients c
    LEFT JOIN client_profiles p ON p.dni=c.dni WHERE c.dni=?`).bind(previous).first<ClientProfile&{dni:string}>() : null;
   if(previous && !existing)return fail("El cliente no existe.",404);
   if(dni!==previous && await db.prepare("SELECT dni FROM clients WHERE dni=?").bind(dni).first())
    return fail("Ya existe un cliente con ese DNI.",409);
   const profile=parseProfile(body,existing);
   if(!profile)return fail("Revisá el nombre, el saludo y el motivo de contratación.");
   if(!previous&&(!profile.displayName||!profile.event))return fail("Completá el nombre del cliente y el motivo de contratación.");
   if(existing?.displayName&&!profile.displayName)return fail("Ingresá el nombre del cliente.");
   const salt=crypto.randomUUID();
   if(!previous){
    await db.batch([
     db.prepare("INSERT INTO clients VALUES (?,?,?)").bind(dni,salt,await hash(password,salt)),
     saveProfile(db,dni,profile),
    ]);
   }else{
    const change=password
     ? db.prepare("UPDATE clients SET dni=?,salt=?,hash=? WHERE dni=?").bind(dni,salt,await hash(password,salt),previous)
     : db.prepare("UPDATE clients SET dni=? WHERE dni=?").bind(dni,previous);
    await db.batch([
     change,
     saveProfile(db,dni,profile),
     db.prepare("UPDATE albums SET dni=? WHERE dni=? AND NOT EXISTS(SELECT 1 FROM album_retention WHERE album=albums.id AND purge_at=0) AND EXISTS(SELECT 1 FROM clients WHERE dni=?)").bind(dni,previous,dni),
     ...(dni!==previous||password ? [db.prepare("DELETE FROM sessions WHERE dni=?").bind(previous)] : []),
    ]);
   }
   return json({ok:true});
  }
  if(path==="estudio/nueva"&&post){
   const b=await req.json() as Record<string,string>,dni=String(b.dni||"").replace(/\./g,""), title=String(b.title||"").trim().slice(0,120),months=Number(b.months);
   if(!/^\d{7,8}$/.test(dni)||!title||![1,3].includes(months))return fail("Revisá los datos de la galería.");
   const existing=await db.prepare("SELECT dni FROM clients WHERE dni=?").bind(dni).first();
   if(!existing&&(!b.password||b.password.length<10||b.password.length>160))return fail("Para un cliente nuevo, asigná una contraseña de al menos 10 caracteres.");
   const id=crypto.randomUUID(), queries=[];
   if(!existing){
    const profile=parseProfile(b);
    if(!profile?.displayName||!profile.event)return fail("Completá el nombre del cliente y el motivo de contratación.");
    const salt=crypto.randomUUID();
    queries.push(db.prepare("INSERT INTO clients VALUES(?,?,?)").bind(dni,salt,await hash(b.password,salt)),saveProfile(db,dni,profile));
   }
   queries.push(db.prepare("INSERT INTO albums VALUES(?,?,?,?)").bind(id,dni,title,addMonths(now(),months)));await db.batch(queries);return json({id,existing:!!existing});
  }
  if(path==="estudio/subir"&&post){
   const album=url.searchParams.get("album");
   const originalName=url.searchParams.get("name")||"";
   const name=originalName.trim().slice(0,180);
   const type=galleryMediaType(originalName,req.headers.get("content-type")||"");
   if(!album||!name||!type||!req.body)return fail(GALLERY_FORMAT_ERROR);

   const contentLength=req.headers.get("content-length");
   const declaredSize=req.headers.get("x-upload-size")??contentLength;
   const size=Number(declaredSize);
   if(!declaredSize||!/^\d+$/.test(declaredSize)||!Number.isSafeInteger(size)||size<=0)
    return fail("No se pudo determinar el tamaño del archivo. Volvé a seleccionarlo.");
   if(size>MAX_GALLERY_FILE_SIZE)return fail("El límite por archivo es de 95 MB.",413);
   if(contentLength!==null&&Number(contentLength)!==size)
    return fail("El tamaño recibido no coincide con el archivo.");

   if(!await db.prepare("SELECT id FROM albums WHERE id=? AND expires>?").bind(album,now()).first())
    return fail("La galería ya venció.",410);
   const replace=url.searchParams.get("replace");
   if(replace && !await db.prepare("SELECT id FROM media WHERE id=? AND album=?").bind(replace,album).first())
    return fail("Archivo no encontrado.",404);

   const id=crypto.randomUUID();
   const stream=new FixedLengthStream(size);
   const transfer=new AbortController();
   try {
    await Promise.all([
     req.body.pipeTo(stream.writable,{signal:transfer.signal}),
     env.BUCKET.put(id,stream.readable,{httpMetadata:{contentType:type}}),
    ]);
   } catch {
    transfer.abort();
    console.error("No se pudo transferir el archivo a R2.");
    return fail("No se pudo guardar el archivo. Volvé a seleccionarlo e intentá de nuevo.",502);
   }

   let changes:number;
   try {
    const result=replace
     ? await db.prepare("UPDATE media SET id=?,name=?,type=? WHERE id=? AND album=? AND EXISTS(SELECT 1 FROM albums WHERE id=? AND expires>?)").bind(id,name,type,replace,album,album,now()).run()
     : await db.prepare("INSERT INTO media SELECT ?,id,?,? FROM albums WHERE id=? AND expires>?").bind(id,name,type,album,now()).run();
    changes=result.meta.changes;
   } catch(error) {
    await env.BUCKET.delete(id);
    throw error;
   }
   if(!changes){
    await env.BUCKET.delete(id);
    return fail("La galería o el archivo cambió durante la carga. Actualizá el panel.",409);
   }
   if(replace)await env.BUCKET.delete(replace).catch(()=>console.error("No se pudo borrar el archivo reemplazado de R2."));
   return json({ok:true,id});
  }
 }
 const session=await db.prepare("SELECT dni FROM sessions WHERE token=? AND expires>?").bind(token,now()).first<{dni:string}>();
 if(!session)return fail("Ingresá para abrir tu biblioteca.",401);
 const eventResponse=await handleClientEventRequest(req,db,path,session.dni);
 if(eventResponse)return eventResponse;
 if(path==="biblioteca"&&!post){
 const albums=(await db.prepare("SELECT id,title,expires FROM albums WHERE dni=? AND expires>? ORDER BY expires DESC").bind(session.dni,now()).all()).results;
 const files=(await db.prepare(`SELECT m.*,(h.media_id IS NOT NULL) AS featured FROM media m
  JOIN albums a ON a.id=m.album LEFT JOIN media_highlights h ON h.media_id=m.id
  WHERE a.dni=? AND a.expires>? ORDER BY m.rowid`).bind(session.dni,now()).all()).results;
 const profile=await db.prepare(`SELECT ${profileColumns},p.partner_one AS partnerOne,p.partner_two AS partnerTwo,
  p.event_date AS eventDate,p.maps_url AS mapsUrl,p.drive_url AS driveUrl,p.contacts_json AS contactsJson,
  p.guest_slug AS guestSlug,p.invite_hash AS inviteHash FROM client_profiles p WHERE p.dni=?`).bind(session.dni).first<ClientProfile&{contactsJson?:string|null;inviteHash?:string|null}>();
 if(profile){
  try{profile.contacts=JSON.parse(profile.contactsJson||"[]")}catch{profile.contacts=[]}
  profile.hasGuestCode=Boolean(profile.inviteHash);
  delete profile.contactsJson;
  delete profile.inviteHash;
 }
 return json({albums,files,profile});
 }
 if(path.startsWith("archivo/")&&!post){
 const id=path.slice(8),file=await db.prepare("SELECT m.* FROM media m JOIN albums a ON a.id=m.album WHERE m.id=? AND a.dni=? AND a.expires>?").bind(id,session.dni,now()).first<{type:string,name:string}>();
 if(!file)return fail("Archivo no disponible.",404);
 const range=req.headers.has("Range");const obj=await env.BUCKET.get(id,range?{range:req.headers}:{});if(!obj)return fail("Archivo no disponible.",404);
 const headers=new Headers({"Content-Type":file.type,"Cache-Control":"private, no-store","Accept-Ranges":"bytes","X-Content-Type-Options":"nosniff","Content-Disposition":(url.searchParams.has("descargar")?"attachment":"inline")+"; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/'/g,"%27")});
 const part=obj.range;
 if(range&&part&&"offset" in part&&"length" in part&&typeof part.offset==="number"&&typeof part.length==="number"){
  headers.set("Content-Range",`bytes ${part.offset}-${part.offset+part.length-1}/${obj.size}`);
  headers.set("Content-Length",String(part.length));
  return new Response(obj.body,{status:206,headers});
 }
 headers.set("Content-Length",String(obj.size));
 return new Response(obj.body,{headers});
 }
 return fail("Página no disponible.",404);
}
