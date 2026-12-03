export function mapToEquivalentWeekday(sourceDate: Date, targetYear: number, targetMonthIndex: number) {
  const weekday = sourceDate.getDay();
  const occurrence = Math.floor((sourceDate.getDate() - 1) / 7);
  const firstDay = new Date(targetYear, targetMonthIndex, 1, 12, 0, 0, 0);
  const offset = (weekday - firstDay.getDay() + 7) % 7;
  const targetDay = 1 + offset + occurrence * 7;
  const lastDay = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  return targetDay <= lastDay ? new Date(targetYear, targetMonthIndex, targetDay, 12, 0, 0, 0) : null;
}

export function transferDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

// Map normal occurrences first; a longer target month may need one extra week.
// Repeat only the last available source weekday, never fill intentional mid-month gaps.
export function buildMonthlyTransferPlan<T extends {id:string;serviceDate:Date}>(source:T[],year:number,month:number) {
  const result:{assignment:T;targetDate:Date;repeated:boolean;selectionKey:string}[]=[];
  const append=(assignment:T,targetDate:Date,repeated:boolean)=>result.push({assignment,targetDate,repeated,selectionKey:`${assignment.id}@${transferDateKey(targetDate)}`});
  for(const assignment of source){const targetDate=mapToEquivalentWeekday(assignment.serviceDate,year,month);if(targetDate)append(assignment,targetDate,false);}
  const lastDay=new Date(year,month+1,0).getDate();
  for(let day=1;day<=lastDay;day++){
    const targetDate=new Date(year,month,day,12),occurrence=Math.floor((day-1)/7);
    const matching=source.filter(item=>item.serviceDate.getDay()===targetDate.getDay());
    if(!matching.length)continue;
    const lastSourceDay=Math.max(...matching.map(item=>item.serviceDate.getDate()));
    if(occurrence<=Math.floor((lastSourceDay-1)/7))continue;
    for(const assignment of matching.filter(item=>item.serviceDate.getDate()===lastSourceDay))append(assignment,targetDate,true);
  }
  return result.sort((a,b)=>a.targetDate.getTime()-b.targetDate.getTime());
}
