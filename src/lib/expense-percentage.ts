import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export function percentageExpenseAmount(gross:Prisma.Decimal.Value,rate:unknown) {
  const value=String(rate??"").trim().replace(",",".");
  if(!/^\d{1,3}(\.\d{1,4})?$/.test(value))throw new Error("Yüzde oranı geçerli bir sayı olmalıdır.");
  const percent=new Prisma.Decimal(value);
  if(percent.lte(0)||percent.gt(100))throw new Error("Yüzde oranı 0'dan büyük ve en fazla 100 olmalıdır.");
  return new Prisma.Decimal(gross).mul(percent).div(100).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_UP);
}

export async function expenseGrossBasis(subcontractorId:string,vehicleId:string|null,date:Date){
  if(!subcontractorId||!Number.isFinite(date.getTime()))throw new Error("Taşeron ve geçerli bir gider tarihi seçin.");
  if(vehicleId && !(await prisma.vehicle.findFirst({where:{id:vehicleId,subcontractorId},select:{id:true}})))throw new Error("Araç seçilen taşerona ait değil.");
  const start=new Date(date.getFullYear(),date.getMonth(),1);
  const end=new Date(date.getFullYear(),date.getMonth()+1,0,23,59,59,999);
  const today=new Date();today.setHours(23,59,59,999);
  const assignments=await prisma.serviceAssignment.findMany({where:{vehicle:{subcontractorId},...(vehicleId?{vehicleId}:{}),serviceDate:{gte:start,lte:new Date(Math.min(end.getTime(),today.getTime()))}},select:{pricePerService:true,serviceCount:true}});
  return assignments.reduce((sum,item)=>sum.plus(item.pricePerService.mul(item.serviceCount)),new Prisma.Decimal(0));
}
