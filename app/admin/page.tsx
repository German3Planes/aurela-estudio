"use client";
import {useEffect,useState,type FormEvent} from "react";
import Studio from "./studio";

export default function Admin(){
 const [state,setState]=useState<{setup:boolean,authorized:boolean}|null>(null);
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 async function refresh(){
  const response=await fetch("/api/estudio/status",{cache:"no-store"});
  if(!response.ok)throw Error("Actualizá la página para volver a intentar.");
   setState(await response.json() as {setup:boolean,authorized:boolean});
 }
  useEffect(()=>{const timer=window.setTimeout(()=>{refresh().catch(e=>setMessage(e.message))},0);return()=>window.clearTimeout(timer)},[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget;
  setBusy(true);setMessage("");
  try{
   const response=await fetch("/api/estudio/access",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    const data=await response.json() as {error?:string};
   if(!response.ok)throw Error(data.error);
   form.reset();await refresh();setMessage("Acceso actualizado.");
  }catch(e){setMessage(e instanceof Error?e.message:"Volvé a intentar.");}finally{setBusy(false);}
 }
 return <>{state?.authorized && <Studio/>}<section className="inside">
 <h1>{state?.authorized?"Seguridad del panel":"Acceso del estudio"}</h1>
 {state && <form key={String(state.authorized)} className="manage" onSubmit={submit}>
 <label>{state.setup?"Contraseña inicial":"Contraseña actual"}<input name="password" type="password" autoComplete="current-password" required/></label>
 {state.setup && <label>Código de activación<input name="code" required autoComplete="off"/></label>}
 {(state.setup || state.authorized) && <label>Nueva contraseña (mínimo 12 caracteres)<input name="next" type="password" minLength={12} maxLength={160} autoComplete="new-password" required/></label>}
 <button disabled={busy} className="primary">{state.setup?"Activar panel":state.authorized?"Cambiar contraseña":"Ingresar"}</button></form>}
 {state?.authorized && <button onClick={async()=>{try{const r=await fetch("/api/estudio/logout",{method:"POST"});if(!r.ok)throw Error();await refresh();setMessage("");}catch{setMessage("Volvé a intentar cerrar sesión.");}}}>Cerrar sesión</button>}
 <p role="status">{message}</p></section></>;
}
