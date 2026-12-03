require("@next/env").loadEnvConfig(process.cwd());
const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
const {PrismaClient}=require("@prisma/client");
require.extensions[".ts"]=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {buildMonthlyTransferPlan}=require("../src/lib/monthly-transfer.ts");
const prisma=new PrismaClient(),base="http://127.0.0.1:3100",tag=`transfer-fee-test-${Date.now()}`;
const manifest=require("../.next/server/server-reference-manifest.json");
const actionId=name=>Object.entries(manifest.node).find(([,entry])=>entry.exportedName===name)?.[0];
(async()=>{
 assert.equal(new URL(process.env.DATABASE_URL).hostname,"127.0.0.1","local database only");
 let sub,vehicle,project,route,company;
 try{
  const login=await fetch(base+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:"MANAGER",loginId:process.env.ADMIN_LOGIN_ID||"admin",password:process.env.ADMIN_PASSWORD})});assert.equal(login.status,200);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const post=async(name,path,fields)=>{const form=new FormData();form.set(`$ACTION_ID_${actionId(name)}`,"");for(const [key,value]of Object.entries(fields))for(const item of Array.isArray(value)?value:[value])form.append(key,String(item));return fetch(base+path,{method:"POST",headers:{cookie,origin:base},body:form,redirect:"manual"});};
  sub=await prisma.subcontractor.create({data:{companyName:tag,authorizedPerson:"Local test",phone:"+90 (555) 000 00 00"}});
  vehicle=await prisma.vehicle.create({data:{subcontractorId:sub.id,fleetNumber:tag,plateNumber:tag,capacity:16}});
  company=await prisma.projectCompany.create({data:{name:tag}});
  project=await prisma.project.create({data:{name:tag,clientCompany:tag,projectCompanyId:company.id,personnelCount:1}});
  route=await prisma.serviceRoute.create({data:{projectId:project.id,name:tag,startPoint:"A",endPoint:"B"}});
  for(let day=1;day<=30;day++){const date=new Date(2026,10,day,12),time=new Date(2026,10,day,7,30);await prisma.serviceAssignment.create({data:{projectId:project.id,routeId:route.id,vehicleId:vehicle.id,serviceDate:date,serviceTime:time,direction:"MORNING",serviceCount:2,kilometers:0,pricePerService:"123.45",clientPricePerService:9999,monthKey:"2026-11"}});}
  const query=`?date=2026-11-30&subcontractor=${sub.id}&vehicle=${vehicle.id}`;
  assert.equal((await fetch(base+"/api/expenses/gross"+query)).status,403);
  const basis=await(await fetch(base+"/api/expenses/gross"+query,{headers:{cookie}})).json();assert.equal(basis.gross,"7407.00");
  const expenseFields={subcontractorId:sub.id,vehicleId:vehicle.id,expenseDate:"2026-11-30",category:"COMPANY_PROCESSING_FEE",amountMode:"percentage",percentageRate:"2.5",amount:"999999",notes:tag};
  assert.equal((await post("createExpense","/transitos/expenses",expenseFields)).status,303);
  let fee=await prisma.expense.findFirst({where:{subcontractorId:sub.id}});assert.equal(fee.amount.toFixed(2),"185.18");assert.ok(fee.notes.includes("7407.00"));
  assert.equal((await post("updateExpense","/transitos/expenses",{...expenseFields,id:fee.id,percentageRate:"5"})).status,303);
  fee=await prisma.expense.findUnique({where:{id:fee.id}});assert.equal(fee.amount.toFixed(2),"370.35");
  console.log("PASS manager-only gross API, subcontractor-price basis, percentage expense save/update, posted amount ignored, exact rounding");
  const source=await prisma.serviceAssignment.findMany({where:{routeId:route.id}}),plan=buildMonthlyTransferPlan(source,2026,11);
  const transferFields={routeId:route.id,targetMonth:"2026-12",sourceAssignmentIds:plan.map(row=>row.selectionKey),conflictPolicy:"safe-only"};
  assert.equal((await post("copyPreviousMonthAssignments","/transitos/projects",transferFields)).status,200);
  let copied=await prisma.serviceAssignment.findMany({where:{routeId:route.id,monthKey:"2026-12"}});assert.equal(copied.length,31);for(const day of [29,30,31])assert.ok(copied.some(row=>row.serviceDate.getDate()===day));
  assert.equal((await post("copyPreviousMonthAssignments","/transitos/projects",transferFields)).status,200);
  assert.equal(await prisma.serviceAssignment.count({where:{routeId:route.id,monthKey:"2026-12"}}),31);
  console.log("PASS full month transfer includes Dec 29–31 and repeated submit creates no duplicate services");
 }finally{
  if(sub){const fees=await prisma.expense.findMany({where:{subcontractorId:sub.id},select:{id:true}});await prisma.auditLog.deleteMany({where:{entityId:{in:[...fees.map(f=>f.id),...(route?[route.id]:[])]}}});await prisma.expense.deleteMany({where:{subcontractorId:sub.id}});}
  if(route){await prisma.serviceAssignment.deleteMany({where:{routeId:route.id}});await prisma.serviceRoute.delete({where:{id:route.id}});}
  if(project)await prisma.project.delete({where:{id:project.id}});if(company)await prisma.projectCompany.delete({where:{id:company.id}});if(vehicle)await prisma.vehicle.delete({where:{id:vehicle.id}});if(sub)await prisma.subcontractor.delete({where:{id:sub.id}});
  console.log("Local fixtures removed; existing records untouched");
 }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>prisma.$disconnect());
