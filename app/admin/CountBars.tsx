type CountBar = {
 label:string;
 value:number;
 tone:"sage"|"teal"|"blue"|"violet"|"amber";
};

export default function CountBars({rows,total,label}:{rows:CountBar[];total:number;label:string}){
 return <ul className="overviewChartRows countBarRows" aria-label={label}>
  {rows.map(row=><li key={row.label}>
   <div className="overviewChartRowHead"><span>{row.label}</span><strong>{row.value.toLocaleString("en-US")}</strong></div>
   <div className="overviewChartTrack" aria-hidden="true">
    <span data-tone={row.tone} style={{width:(total>0?Math.min(100,Math.max(0,100*row.value/total)):0)+"%"}}/>
   </div>
  </li>)}
 </ul>;
}
