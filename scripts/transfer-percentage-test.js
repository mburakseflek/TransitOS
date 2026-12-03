const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript");
require.extensions[".ts"]=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
const {buildMonthlyTransferPlan,transferDateKey}=require("../src/lib/monthly-transfer.ts");
const {percentageExpenseAmount}=require("../src/lib/expense-percentage.ts");
const source=Array.from({length:30},(_,i)=>({id:`nov-${i+1}`,serviceDate:new Date(2026,10,i+1,12)}));
const plan=buildMonthlyTransferPlan(source,2026,11);
assert.equal(plan.length,31);
for(const day of [29,30,31]){const row=plan.find(r=>r.targetDate.getDate()===day);assert.ok(row?.repeated);assert.equal(row.assignment.serviceDate.getDay(),row.targetDate.getDay());}
assert.equal(plan.find(r=>r.targetDate.getDate()===29).assignment.id,"nov-24");
assert.equal(plan.find(r=>r.targetDate.getDate()===30).assignment.id,"nov-25");
assert.equal(new Set(plan.map(r=>r.selectionKey)).size,plan.length);
const multiple=buildMonthlyTransferPlan([...source,{id:"second-car",serviceDate:new Date(2026,10,24,12)}],2026,11);
assert.equal(multiple.filter(r=>r.targetDate.getDate()===29).length,2);
const gap=buildMonthlyTransferPlan(source.filter(r=>r.serviceDate.getDate()!==10),2026,11);
assert.ok(!gap.some(r=>r.targetDate.getDate()===8)); // missing second Tuesday stays missing
assert.equal(buildMonthlyTransferPlan([],2026,11).length,0);
for(const year of [2024,2025,2026,2027])for(let month=0;month<12;month++){
 const last=new Date(year,month,0).getDate(),previous=Array.from({length:last},(_,i)=>({id:`${i}`,serviceDate:new Date(year,month-1,i+1,12)}));
 const rows=buildMonthlyTransferPlan(previous,year,month);
 assert.equal(new Set(rows.map(r=>transferDateKey(r.targetDate))).size,new Date(year,month+1,0).getDate());
 assert.ok(rows.every(r=>r.targetDate.getDay()===r.assignment.serviceDate.getDay()));
}
assert.equal(percentageExpenseAmount("100000","5").toFixed(2),"5000.00");
assert.equal(percentageExpenseAmount("12345.67","2,5").toFixed(2),"308.64");
assert.equal(percentageExpenseAmount("1","0.5").toFixed(2),"0.01");
for(const rate of ["0","-1","101","NaN","Infinity","1e2",""])assert.throws(()=>percentageExpenseAmount("1000",rate));
console.log("PASS Dec 29–31, same-weekday mapping, intentional gaps, multiple vehicles, leap/year boundaries (48 month pairs), exact percentage rounding and invalid rates");
