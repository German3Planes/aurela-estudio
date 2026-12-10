"use client";
import {useState,useEffect,useRef,useCallback,FormEvent} from "react";
import Link from "next/link";
import { LockKeyhole, Eye, EyeOff, CircleHelp, X, Download, ChevronLeft, ChevronRight, MapPin, MessageCircle, Aperture, Expand, KeyRound } from "lucide-react";
import { galleryFileUrl, type GalleryFile } from "./client-gallery";
import ClientLibrary, { type ClientLibraryData } from "./client-library";
import { trackAnalyticsEvent } from "./analytics";
import MetricoolConsent from "./metricool-consent";
import PrintCart, {type PrintItem} from "./print-cart";
const whatsappNumber = "264 477-6785";
const whatsappUrl = "https://wa.me/5492644776785";

const collections=[
 {name:"Casamientos",pic:1,photos:[1,5,6],description:"El sí, los abrazos y la fiesta."},
 {name:"Fiestas de 15",pic:2,photos:[2,4],description:"Una noche para volver a vivir."},
 {name:"Celebraciones",pic:3,photos:[3,4,6],description:"Los detalles que nos reúnen."}
];
export function Brand(){return <span className="brand"><svg viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.7" transform="translate(32 32)">{[0,60,120].map(n=><ellipse key={n} rx="11" ry="26" transform={'rotate('+n+')'}/>)}</g></svg><span>Áurela <i>Estudio</i></span></span>}
export default function Home(){
 const [help,H]=useState(false),[active,A]=useState<number|null>(null),[index,I]=useState(0),[show,S]=useState(false),[error,E]=useState(""),[busy,B]=useState(false),[library,L]=useState<ClientLibraryData|null>(null),[file,F]=useState<GalleryFile|null>(null),[publicPage,P]=useState(false);
 const [printItems,setPrintItems]=useState<PrintItem[]>([]);
 const dialog=useRef<HTMLDialogElement>(null),opened=help||active!==null||!!file;
 function close(){H(false);A(null);F(null)}
 useEffect(()=>{if(opened&&!dialog.current?.open)dialog.current?.showModal();else if(!opened)dialog.current?.close()},[opened]);
 const read=useCallback(async()=>{const r=await fetch("/api/biblioteca",{cache:"no-store"});if(r.status===401)return false;if(!r.ok)throw Error("No pudimos comprobar tu acceso.");L(await r.json());return true},[]);
 useEffect(()=>{let current=true;const timer=window.setTimeout(()=>{read().then(authenticated=>{if(current)P(!authenticated)}).catch(()=>{if(current)P(false)})},0);return()=>{current=false;window.clearTimeout(timer)}},[read]);
 async function login(e:FormEvent<HTMLFormElement>){e.preventDefault();B(true);E("");try{const res=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});if(!res.ok)throw Error((await res.json() as { error?: string }).error);if(!await read())throw Error("Volvé a intentar.");P(false);window.scrollTo(0,0)}catch(err){E(err instanceof Error?err.message:"No pudimos conectar con el estudio.")}finally{B(false)}}
 const sample=active===null?null:collections[active];
 return <><header><div className="bar"><Link className="brandlink" href="/" aria-label="Áurela Estudio, inicio"><Brand/></Link><nav><a className="navlink" href={library?"#biblioteca":"#acceso"}><LockKeyhole size={15}/> Portal de clientes</a><button className="help" onClick={()=>H(true)}><CircleHelp size={17}/>Ayuda</button></nav></div></header>
 {!library?<main><section className="hero" id="acceso"><div className="mosaic" aria-hidden="true">{[1,2,6,5,3].map(n=><img key={n} className={'tile t'+n} src={'/fotos/'+n+'.webp'} alt=""/>)}</div><div className="heroInner"><div className="intro"><div className="eyebrow white"><span/> FOTOGRAFÍA & VIDEO</div><h1>El arte de<br/><em>recordar.</em></h1><p>Casamientos, fiestas de 15 y celebraciones.<br/>Cada historia, una mirada única.</p></div>
 <form className="login" onSubmit={login}><div className="eyebrow"><LockKeyhole size={14}/> ACCESO PRIVADO</div><h2>Tu galería</h2><p>Ingresá con los datos que te entregó el estudio.</p><label htmlFor="dni">DNI</label><div className="field"><input id="dni" name="dni" inputMode="numeric" autoComplete="username" placeholder="Tu número de documento" required pattern="[0-9.]{7,10}"/></div><label htmlFor="pw">Contraseña</label><div className="field"><input id="pw" type={show?"text":"password"} name="password" autoComplete="current-password" placeholder="Tu contraseña" required/><button type="button" aria-label={show?"Ocultar contraseña":"Mostrar contraseña"} onClick={()=>S(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>{error&&<div role="alert" className="err">{error}</div>}<button className="primary" disabled={busy}>{busy?"Ingresando…":"Ingresar a mi galería"}</button><button type="button" className="recover" onClick={()=>H(true)}>¿Necesitás ayuda para ingresar?</button></form></div></section>
 <section className="selection"><div className="sectionheading"><div className="eyebrow"><span/> NUESTRO PORTFOLIO</div><h2>Historias en <em>imágenes</em></h2></div><div className="cards">{collections.map((c,i)=><button key={c.name} className="piccard" onClick={()=>{I(0);A(i)}}><img src={'/fotos/'+c.pic+'.webp'} alt=""/><div><h3>{c.name}</h3><p>{c.description}</p></div><span className="expand"><Expand size={16}/></span></button>)}</div></section>
 </main>:<><ClientLibrary data={library} suspended={opened} onOpenPhoto={F} onLogout={async()=>{const r=await fetch("/api/logout",{method:"POST"});if(r.ok){L(null);setPrintItems([]);E("");P(true)}}} /><div className="inside"><PrintCart items={printItems.filter(i=>library.files.some(f=>f.id===i.id))} onChange={setPrintItems} event={library.profile?.event||undefined} albums={library.albums}/></div></>}
 <footer>
   <Brand/>
   <span><MapPin size={16} aria-hidden="true"/> San Juan, Argentina</span>
   <a className="footer-whatsapp" href={whatsappUrl} onClick={()=>trackAnalyticsEvent("whatsapp_click")}>
     <MessageCircle size={16} aria-hidden="true"/> WhatsApp {whatsappNumber}
   </a>
 </footer>
 {publicPage && !library && <MetricoolConsent/>}
 <dialog ref={dialog} className={file?"gallery-photo-dialog":undefined} aria-label={help?"Ayuda para ingresar":sample?.name??file?.name} onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}><div className="modal"><button className="dismiss" aria-label="Cerrar" onClick={close}><X/></button>{help?<><div className="eyebrow"><KeyRound size={16}/> ACCESO PRIVADO</div><h2>Ayuda para ingresar</h2><p>Usá el DNI del titular de la galería y la contraseña que recibiste del estudio. Podés escribir el DNI con o sin puntos.</p><h3>¿Perdiste tu contraseña?</h3><p>Escribinos con tu nombre y la fecha del evento para que podamos ayudarte.</p>
 <a className="primary help-whatsapp" href={whatsappUrl}>
   <MessageCircle size={19} aria-hidden="true"/> Consultar por WhatsApp
 </a><h3>¿Hasta cuándo puedo descargar?</h3><p>Tu galería estará disponible durante uno o tres meses, según tu entrega. Encontrás la fecha de vencimiento en tu biblioteca.</p></>:sample?<><div className="eyebrow"><Aperture size={15}/> PORTFOLIO ILUSTRATIVO · IA</div><h2>{sample.name}</h2><img className="largephoto" src={'/fotos/'+sample.photos[index]+'.webp'} alt={sample.name+' · imagen '+(index+1)}/><div className="controls"><button aria-label="Anterior" onClick={()=>I((index+sample.photos.length-1)%sample.photos.length)}><ChevronLeft/></button><span>{index+1} / {sample.photos.length}</span><button aria-label="Siguiente" onClick={()=>I((index+1)%sample.photos.length)}><ChevronRight/></button></div></>:file?<><h3>{file.name}</h3><img className="largephoto" src={galleryFileUrl(file)} alt={file.name}/><a className="primary" href={galleryFileUrl(file,true)} download><Download size={17}/> Descargar original</a>{library&&file.type.startsWith("image/")&&<PrintCart key={file.id} photo={file} items={printItems} onChange={setPrintItems} event={library.profile?.event||undefined} albums={library.albums}/>}</>:null}</div></dialog></>
}
