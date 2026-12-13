"use client";

import {useLanguage} from "@/components/providers/Language";
import DataTableRegion from "@/components/ui/DataTableRegion";

import {
  ResponsiveContainer, LineChart, Line,
  BarChart, Bar, CartesianGrid, XAxis, YAxis,
  Tooltip, Legend
} from "recharts";

type Row = Record<string, unknown>;

function finite(value:unknown):number|null {
  return typeof value==="number" &&
    Number.isFinite(value) ? value : null;
}

function at(value:unknown,index:number):number|null {
  return Array.isArray(value) ? finite(value[index]) : null;
}

function ChartTable({title, headings, rows}:{
  title:string;
  headings:string[];
  rows:[string,...(number|null)[]][];
}) {
  const {t,text}=useLanguage();
  return <details className="mt-2 rounded-xl border border-border p-3">
    <summary className="min-h-11 cursor-pointer">
      {text("View chart data","வரைபடத் தரவைப் பார்க்கவும்")}
    </summary>
    <DataTableRegion label={title}>
      <table className="w-full text-left text-sm">
        <caption className="text-left font-semibold">{title}</caption>
        <thead><tr>{headings.map(heading=><th key={heading} scope="col" className="p-2">{heading}</th>)}</tr></thead>
        <tbody>{rows.map(([date,...values],index)=><tr key={index} className="border-t border-border">
          <th scope="row" className="whitespace-nowrap p-2">{date}</th>
          {values.map((value,column)=><td key={column} className="p-2">{value??t("sciNotReported")}</td>)}
        </tr>)}</tbody>
      </table>
    </DataTableRegion>
  </details>;
}

export default function ScienceCharts({
  daily, periods
}:{
  daily:Row;
  periods:Row[];
}) {
  const {t}=useLanguage();
  const weather=Array.isArray(daily.time)
    ? daily.time.map((date,i)=>({
        date:String(date),
        minimum:at(daily.temperature_2m_min,i),
        maximum:at(daily.temperature_2m_max,i),
        rainfall:at(daily.precipitation_sum,i),
        et0:at(daily.et0_fao_evapotranspiration,i)
      }))
    : [];

  const vegetation=periods.map(row=>({
    month:String(row.month),
    ndvi:finite(row.ndvi),
    ndmi:finite(row.ndmi)
  }));

  const temperatureAvailable=weather.some(
    row=>row.minimum!==null||row.maximum!==null
  );

  const waterAvailable=weather.some(
    row=>row.rainfall!==null||row.et0!==null
  );

  const vegetationAvailable=vegetation.some(
    row=>row.ndvi!==null||row.ndmi!==null
  );

  return <div className="space-y-6">
    {temperatureAvailable&&<section>
      <h3 className="font-semibold">{t("sciTemperatureTrends")}</h3>
      <div className="w-full min-w-0" style={{height:260}}>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={weather}>
            <CartesianGrid strokeDasharray="3 3"/>
            <XAxis dataKey="date" minTickGap={35}/>
            <YAxis unit=" °C"/>
            <Tooltip/>
            <Legend/>
            <Line type="linear" dataKey="minimum"
              name={t("sciMinimumTemperature")}
              stroke="#3b82f6" connectNulls={false}
              dot={false}/>
            <Line type="linear" dataKey="maximum"
              name={t("sciMaximumTemperature")}
              stroke="#ea580c" connectNulls={false}
              dot={false}/>
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartTable title={t("sciTemperatureTrends")}
        headings={[t("sciDate"),t("sciMinimumTemperature")+" (°C)",t("sciMaximumTemperature")+" (°C)"]}
        rows={weather.map(row=>[row.date,row.minimum,row.maximum])}/>
    </section>}

    {waterAvailable&&<section>
      <h3 className="font-semibold">
        {t("sciRainET")}
      </h3>
      <div className="w-full min-w-0" style={{height:260}}>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={weather}>
            <CartesianGrid strokeDasharray="3 3"/>
            <XAxis dataKey="date" minTickGap={35}/>
            <YAxis unit=" mm"/>
            <Tooltip/>
            <Legend/>
            <Bar dataKey="rainfall"
              name={t("sciRainfall")} fill="#3b82f6"/>
            <Bar dataKey="et0"
              name={t("sciReferenceET")} fill="#d97706"/>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-sm">
        {t("sciAtmosphericEstimate")}
      </p>
      <ChartTable title={t("sciRainET")}
        headings={[t("sciDate"),t("sciRainfall")+" (mm)",t("sciReferenceET")+" (mm)"]}
        rows={weather.map(row=>[row.date,row.rainfall,row.et0])}/>
    </section>}

    {vegetationAvailable&&<section>
      <h3 className="font-semibold">
        {t("sciVegetationTrends")}
      </h3>
      <div className="w-full min-w-0" style={{height:260}}>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={vegetation}>
            <CartesianGrid strokeDasharray="3 3"/>
            <XAxis dataKey="month" minTickGap={30}/>
            <YAxis domain={[-1,1]}/>
            <Tooltip/>
            <Legend/>
            <Line type="linear" dataKey="ndvi"
              name="NDVI" stroke="#16a34a"
              connectNulls={false}/>
            <Line type="linear" dataKey="ndmi"
              name="NDMI" stroke="#0891b2"
              connectNulls={false}/>
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-sm">
        {t("sciMonthlyNotice")}
      </p>
      <ChartTable title={t("sciVegetationTrends")}
        headings={[t("sciMonth"),"NDVI","NDMI"]}
        rows={vegetation.map(row=>[row.month,row.ndvi,row.ndmi])}/>
    </section>}
  </div>;
}
