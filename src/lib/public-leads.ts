import { z } from "zod";
const short=z.string().trim().min(2).max(180);
const phone=z.string().trim().min(7).max(40).refine(value=>{const digits=value.replace(/\D/g,"");return digits.length>=7&&digits.length<=15&&!/^(\d)\1+$/.test(digits);});
const email=z.union([z.literal(""),z.string().trim().email().max(254)]);
const optionalText=(max:number)=>z.string().trim().max(max);
const common={companyName:short,phone,email,note:optionalText(3000)};
export const serviceLeadSchema=z.object({...common,contactPerson:short,serviceType:z.enum(["Personel Taşımacılığı","Öğrenci ve Okul Taşımacılığı","Turizm / Gezi Turu","Günlük Genel Yolculuk","VIP Yolculuk"]),routeInfo:optionalText(1500),passengerCount:optionalText(80)});
export const carrierLeadSchema=z.object({...common,authorizedPerson:short,city:optionalText(160),vehicleCount:optionalText(40),vehicleTypes:optionalText(1500)});
export function publicLeadValues(formData:FormData,keys:string[]){return Object.fromEntries(keys.map(key=>[key,String(formData.get(key)||"")]));}
