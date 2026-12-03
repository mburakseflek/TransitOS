import { cookies } from "next/headers";
import { readSessionToken } from "@/lib/auth";
import { isManager } from "@/lib/permissions";
import { expenseGrossBasis } from "@/lib/expense-percentage";
export async function GET(request:Request){
  const token=(await cookies()).get("transitos_session")?.value;
  const user=token?await readSessionToken(token).catch(()=>null):null;
  if(!isManager(user))return Response.json({error:"Yetkisiz erişim"},{status:403});
  const query=new URL(request.url).searchParams,date=query.get("date")||"";
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return Response.json({error:"Geçerli bir tarih seçin."},{status:400});
  try{const gross=await expenseGrossBasis(query.get("subcontractor")||"",query.get("vehicle")||null,new Date(`${date}T12:00:00`));return Response.json({gross:gross.toFixed(2)},{headers:{"Cache-Control":"no-store"}});}
  catch{return Response.json({error:"Brüt hakediş hesaplanamadı. Taşeron, araç ve tarihi kontrol edin."},{status:400});}
}
