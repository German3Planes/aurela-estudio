"use client";
import {useState} from "react";
import { ShoppingCart, MessageCircle } from "lucide-react";
const formats = {A4:{price:10000,dim:"21 × 29,7 cm"},A5:{price:5000,dim:"14,8 × 21 cm"},A6:{price:3000,dim:"10,5 × 14,8 cm"},A8:{price:1500,dim:"5,2 × 7,4 cm"}} as const;
type Size=keyof typeof formats;
type Photo={id:string;name:string;album:string};
type Item=Photo & {size:Size;qty:number};
const money=(n:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(n);
export default function PrintCart({photo,items,onChange,event,albums}:{photo?:Photo;items:Item[];onChange:(items:Item[])=>void;event?:string;albums:{id:string;title:string}[]}) {
 const [size,S]=useState<Size>("A6"),[qty,Q]=useState(1),[delivery,D]=useState("Centro de San Juan"),[name,N]=useState("");
 const total=items.reduce((sum,i)=>sum+formats[i.size].price*i.qty,0);
 const add=()=>{if(!photo)return;const existing=items.find(i=>i.id===photo.id&&i.album===photo.album&&i.size===size);onChange(existing?items.map(i=>i===existing?{...i,qty:Math.min(99,i.qty+qty)}:i):[...items,{id:photo.id,name:photo.name,album:photo.album,size,qty}]);Q(1)};
 const message=["Hola Áurela Estudio, quisiera encargar impresiones.",name.trim()?"Nombre: "+name.trim():"",event?"Evento: "+event:"",...items.map(i=>"- "+(albums.find(a=>a.id===i.album)?.title||i.album)+" / "+i.name+" (ID: "+i.id+") · "+i.size+" × "+i.qty+" = "+money(formats[i.size].price*i.qty)),"Total estimado: "+money(total),"Entrega: "+delivery,"Quisiera confirmar precio, disponibilidad y forma de pago."].filter(Boolean).join("\n");
 return <section className="print-cart" aria-label={photo?"Comprar impresión":"Carrito de impresiones"}>
 {photo?<><h3>Comprá esta fotografía impresa</h3><div className="print-formats">{(Object.keys(formats) as Size[]).map(s=><button type="button" key={s} aria-pressed={size===s} onClick={()=>S(s)}><strong>{s}</strong><small>{formats[s].dim}</small><span>{money(formats[s].price)}</span></button>)}</div><label>Cantidad <input type="number" min={1} max={99} value={qty} onChange={e=>Q(Math.max(1,Math.min(99,Math.trunc(Number(e.target.value)||1))))}/></label><p>Subtotal: {money(formats[size].price*qty)}</p><button type="button" className="primary" onClick={add}><ShoppingCart size={17}/> Agregar al carrito</button><p role="status">{items.reduce((s,i)=>s+i.qty,0)} impresiones en el carrito. Revisalo en tu galería.</p></>:<>
 <h2><ShoppingCart size={21}/> Mi carrito de impresiones</h2>
 {items.length===0?<p>Abrí una foto de tu galería para elegir el tamaño y agregarla.</p>:<>
 <ul>{items.map(i=><li key={i.album+":"+i.id+":"+i.size}><div><strong>{i.name}</strong><small>{albums.find(a=>a.id===i.album)?.title||i.album} · {i.size} · {money(formats[i.size].price)} c/u</small></div><label>Cantidad <input type="number" min={1} max={99} value={i.qty} onChange={e=>onChange(items.map(x=>x===i?{...x,qty:Math.max(1,Math.min(99,Math.trunc(Number(e.target.value)||1)))}:x))}/></label><button type="button" className="help" onClick={()=>onChange(items.filter(x=>x!==i))}>Quitar</button></li>)}</ul>
 <p><strong>Total estimado: {money(total)}</strong></p><label>Tu nombre (opcional)<input value={name} maxLength={100} onChange={e=>N(e.target.value)}/></label><label>Entrega<select value={delivery} onChange={e=>D(e.target.value)}><option>Centro de San Juan</option><option>Otro punto a coordinar</option><option>Envío a domicilio a cotizar</option></select></label><p>Precios en pesos argentinos. El envío a domicilio se cotiza aparte. El pedido y el pago se coordinan por WhatsApp; no se realiza ningún cobro en esta página.</p><a className="primary" href={"https://wa.me/5492644776785?text="+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/> Enviar pedido por WhatsApp</a></>}
 </>}
 </section>
}
export type {Item as PrintItem};
