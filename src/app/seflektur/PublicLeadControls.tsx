"use client";
import { useFormStatus } from "react-dom";
export function PublicLeadControls({label}:{label:string}){
  const {pending}=useFormStatus();
  return <><div className="lead-honeypot" aria-hidden="true"><label>Web sitesi<input name="_website" tabIndex={-1} autoComplete="off"/></label></div><button className="site-primary" type="submit" disabled={pending} aria-disabled={pending}>{pending?"Gönderiliyor…":label}</button><span role="status" aria-live="polite">{pending?"Talebiniz kaydediliyor. Lütfen bekleyin.":""}</span></>;
}
