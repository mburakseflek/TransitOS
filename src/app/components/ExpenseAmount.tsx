"use client";
import { useEffect,useRef,useState } from "react";
import { MoneyInput } from "./MoneyInput";
export function ExpenseAmount({defaultAmount=0}:{defaultAmount?:number}){
  const [mode,setMode]=useState("amount"),[rate,setRate]=useState(""),[gross,setGross]=useState<number|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  const rateInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{rateInput.current?.setCustomValidity(mode==="percentage"?(loading?"Brüt hakediş hesaplanıyor. Lütfen bekleyin.":error||gross===null?error||"Brüt hakediş hesaplanamadı.":gross<=0?"Seçilen ay ve araç kapsamında brüt hakediş bulunmuyor.":""):"");},[mode,loading,error,gross]);
  useEffect(()=>{
    const form=host.current?.closest("form");if(!form||mode!=="percentage")return;
    let controller:AbortController|undefined;
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function refresh(){
      controller?.abort();controller=new AbortController();const signal=controller.signal;
      const data=new FormData(form!);const date=String(data.get("expenseDate")||"");
      setGross(null);setError("");if(!date){setError("Önce gider tarihini seçin.");setLoading(false);return;}
      setLoading(true);
      try{const query=new URLSearchParams({date,subcontractor:String(data.get("subcontractorId")||""),vehicle:String(data.get("vehicleId")||"")});const response=await fetch(`/api/expenses/gross?${query}`,{signal,cache:"no-store"});const result=await response.json();if(!response.ok)throw new Error(result.error);if(!signal.aborted)setGross(Number(result.gross));}
      catch(error){if(!signal.aborted)setError(error instanceof Error?error.message:"Hesaplama yapılamadı.");}finally{if(!signal.aborted)setLoading(false);}
    }
    const changed=(event:Event)=>{if(["subcontractorId","vehicleId","expenseDate"].includes((event.target as HTMLInputElement).name)){clearTimeout(timer);timer=setTimeout(()=>void refresh(),0);}};
    form.addEventListener("change",changed);void refresh();return()=>{clearTimeout(timer);controller?.abort();form.removeEventListener("change",changed);};
  },[mode]);
  const percent=Number(rate.replace(",","."));
  const money=(value:number)=>value.toLocaleString("tr-TR",{style:"currency",currency:"TRY"});
  return <div ref={host} className="stack"><label className="field-row"><span><strong>Hesaplama yöntemi</strong><small>Yüzde seçilirse gider tarihinin ayındaki brüt hakediş esas alınır.</small></span><select name="amountMode" value={mode} onChange={e=>setMode(e.target.value)}><option value="amount">Sabit tutar (₺)</option><option value="percentage">Brüt hakedişin yüzdesi (%)</option></select></label>
    {mode==="amount"?<label className="field-row"><span><strong>Tutar</strong></span><MoneyInput name="amount" label="₺ Gider tutarı" defaultValue={defaultAmount} required/></label>:<><label className="field-row"><span><strong>Yüzde oranı</strong><small>Örnek: %5 işlem ücreti için 5 yazın. Genel giderde taşeronun tüm araçları, araç seçilirse yalnız o araç hesaplanır.</small></span><input ref={rateInput} name="percentageRate" aria-label="Yüzde oranı" type="number" min="0.0001" max="100" step="0.0001" value={rate} onChange={e=>setRate(e.target.value)} required/></label><div role="status">{loading?"Brüt hakediş hesaplanıyor…":error||gross===null?error||"Brüt tutar bekleniyor.":`Brüt hakediş: ${money(gross)} · Gider: ${money(Number.isFinite(percent)?Math.round(gross*percent)/100:0)}`}</div><p className="muted">Bugüne kadar hakedişe dahil olan servisler üzerinden hesaplanır. Tutar kayıt anında sabitlenir; servisler sonradan değişirse otomatik güncellenmez.</p></>}
  </div>;
}
