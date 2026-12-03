"use client";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import Files from "./files";
import Clients from "./clients";
import { uploadMedia } from "./upload-media";
type Album={id:string,title:string,dni:string,expires:number,total:number,purgeAt:number};
export default function Studio(){
 const [albums,A]=useState<Album[]>([]),[album,G]=useState(""),[status,S]=useState(""),[busy,B]=useState(false),[access,Q]=useState(false);
 const [client, setClient] = useState("");
 const [uploadStatus, setUploadStatus] = useState("");
 const [now, setNow] = useState(0);
 const galleries = albums.filter(item => item.dni === client && item.expires > now);
 const expired = albums.filter(item => item.dni === client && item.expires <= now);
 const dateFormat = new Intl.DateTimeFormat("es-AR", {dateStyle:"medium",timeStyle:"short",timeZone:"America/Argentina/Buenos_Aires"});
 const destination = galleries.some(item => item.id === album) ? album : galleries[0]?.id || "";
 function selectClient(dni:string){setClient(dni);G("");S("");setUploadStatus("");}
 async function refresh(){const r=await fetch("/api/estudio",{cache:"no-store"});const data=await r.json() as Album[]|{error?:string};if(!r.ok)throw Error((data as {error?:string}).error);A(data as Album[]);Q(true);setNow(Date.now())}
 useEffect(()=>{const timer=window.setTimeout(()=>{setNow(Date.now());refresh().catch(e=>S(e.message))},0);return()=>window.clearTimeout(timer)},[]);
 async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;B(true);try{const r=await fetch("/api/estudio/nueva",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(form)))});const d=await r.json() as {id:string,existing:boolean,error?:string};if(!r.ok)throw Error(d.error);form.reset();await refresh();G(d.id);S(d.existing?"Galería creada. El cliente conserva su contraseña anterior.":"Galería creada. Ya podés cargar los archivos y entregar la contraseña al cliente.")}catch(e){S((e as Error).message)}finally{B(false)}}
 async function updateRetention(event:FormEvent<HTMLFormElement>,item:Album){
  event.preventDefault();
  const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "hold";
  const months=new FormData(event.currentTarget).get("months");
  B(true);S("");
  try{
   const response=await fetch("/api/estudio/retencion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({album:item.id,dni:item.dni,action,months})});
    if(!response.ok)throw Error((await response.json() as {error?:string}).error);
   await refresh();
   if(action==="reactivate")G(item.id);
   S(action==="hold"?"Se agregaron 15 días de retención. La galería sigue inactiva.":"Galería reactivada con sus archivos.");
  }catch(error){S((error as Error).message)}finally{B(false)}
 }
 async function upload(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const input=event.currentTarget.elements.namedItem("files") as HTMLInputElement;
  const files=Array.from(input.files??[]);
  if(!destination||!files.length)return;
  B(true);
  let uploaded=0;
  try {
   for(const file of files){
    const label=`Archivo ${uploaded+1} de ${files.length} · ${file.name}`;
    setUploadStatus(label+" · iniciando…");
    await uploadMedia(file,destination,progress=>setUploadStatus(label+" · "+progress));
    uploaded++;
   }
   input.value="";
   setUploadStatus(uploaded===1?"Se cargó 1 archivo.":`Se cargaron ${uploaded} archivos.`);
  } catch(error) {
   const remaining=new DataTransfer();
   for(const file of files.slice(uploaded))remaining.items.add(file);
   input.files=remaining.files;
   setUploadStatus(`Archivos cargados: ${uploaded} de ${files.length}. ${files[uploaded].name} · ${(error as Error).message}`);
  } finally {
   await refresh().catch(()=>setUploadStatus(message=>message+" Actualizá el panel para ver la lista de archivos."));
   B(false);
  }
 }
  return <main className="inside"><Link href="/">Volver al portal</Link><div className="eyebrow">ÁURELA ESTUDIO</div><h1>Panel del estudio</h1><div role="status" className="status">{status}</div>{access&&<><Clients active={new Set(albums.filter(a=>a.expires>now).map(a=>a.dni))} onChange={refresh} selected={client} select={selectClient} locked={busy}/>{client && <section key={client}><h2>Galerías del DNI {client}</h2>
 {expired.length>0 && <section className="manage"><h2>Galerías vencidas</h2>{expired.map(item=>
  <form key={item.id} onSubmit={event=>updateRetention(event,item)}>
   <h3>{item.title}</h3>
    <p>{item.total} archivos · {item.purgeAt>now?"Se borrará a partir del "+dateFormat.format(item.purgeAt):"Pendiente de borrado"}</p>
    {item.purgeAt>now && <>
    <button type="submit" value="hold" disabled={busy}>Conservar inactiva 15 días más</button>
    <label>Plazo de reactivación<select name="months"><option value="1">1 mes</option><option value="3">3 meses</option></select></label>
    <button type="submit" value="reactivate" className="primary" disabled={busy}>Reactivar galería</button>
   </>}
  </form>)}</section>}
 <form className="manage" onSubmit={create}><h2>Nueva galería</h2><label>Nombre del evento<input defaultValue={galleries.length ? "" : "Galería del cliente"} name="title" required maxLength={120} placeholder="Por ejemplo, Casamiento de Ana y Leo"/></label><input type="hidden" name="dni" value={client}/><label>Acceso desde hoy<select name="months"><option value="1">1 mes</option><option value="3">3 meses</option></select></label><p>Al vencer, la galería queda inactiva durante 15 días antes del borrado.</p><button disabled={busy} className="primary">Crear galería</button></form><form className="manage" onSubmit={upload}><h2>Cargar fotos y videos</h2><label>Galería<select disabled={busy} value={destination} onChange={e=>{G(e.target.value);setUploadStatus("")}} required>{!destination && <option value="">Primero creá una galería</option>}{galleries.map(a=><option key={a.id} value={a.id}>{a.title} · DNI {a.dni} · {a.total} archivos</option>)}</select></label><label>Archivos<input disabled={busy || !destination} key={destination} name="files" type="file" multiple required accept=".jpg,.jpeg,.png,.webp,.mp4,.webm,image/jpeg,image/png,image/webp,video/mp4,video/webm"/></label><small>JPG, PNG, WebP, MP4 o WebM. Hasta 95 MB por archivo.</small><button className="primary" disabled={busy || !destination}>Subir archivos</button><p role="status">{uploadStatus}</p></form>{destination && <Files key={destination+":"+albums.find(a=>a.id===destination)?.total} album={destination}/>}</section>}</>}</main>
}
