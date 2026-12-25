import { useState } from "react";
import { classes, type AdFilters } from "@/lib/ad-filters";

function Choices<T extends string>({label,all,options,values,onChange}:{
  label:string;all:string;options:Record<T,string>;values:T[];onChange:(next:T[])=>void;
}) {
  return <fieldset>
    <legend className="mb-2 text-sm font-bold">{label}</legend>
    <div className="flex flex-wrap gap-2">
      {([null,...Object.keys(options) as T[]]).map(value=>{
        const selected=value===null ? !values.length : values.includes(value);
        return <button key={value??"all"} type="button" aria-pressed={selected}
          onClick={()=>onChange(value===null ? [] : selected ? values.filter(v=>v!==value) : [...values,value])}
          className={`rounded-full border px-3 py-2 text-sm font-semibold ${selected?"border-teal-800 bg-teal-800 text-white":"bg-white text-slate-700 hover:border-teal-600"}`}>
          {value===null ? all : options[value]}
        </button>;
      })}
    </div>
  </fieldset>;
}

export function StudyAdFilters({value,onChange}:{value:AdFilters;onChange:(f:AdFilters)=>void}) {
  const [subject,setSubject]=useState("");
  const subjects=[...new Set(["Physics","Chemistry","Biology","Mathematics","Computer Science","English","Urdu","Islamiat","Pakistan Studies",...value.subjects])];
  function add(){
    const name=subject.trim();
    if(name && !value.subjects.some(v=>v.toLowerCase()===name.toLowerCase())) onChange({...value,subjects:[...value.subjects,name]});
    setSubject("");
  }
  return <section className="space-y-5 rounded-2xl border bg-slate-50 p-5 sm:col-span-2">
    <div><h3 className="font-bold">Ad audience on ilmai.study</h3>
      <p className="mt-1 text-sm text-slate-600">Choose one or more options per row. Every row must match. Reset to reach everyone.</p></div>
    <Choices label="Audience" all="Everyone" options={{student:"Students",parent:"Parents",teacher:"Teachers",principal:"Principals"}}
      values={value.roles} onChange={roles=>onChange({...value,roles})}/>
    <fieldset><legend className="mb-2 text-sm font-bold">Gender</legend>
      <div className="flex gap-2">{(["both","boy","girl"] as const).map(gender=>
        <label key={gender} className="flex items-center gap-1 rounded-xl border bg-white px-3 py-2 text-sm">
          <input type="radio" name="adGender" checked={value.gender===gender} onChange={()=>onChange({...value,gender})}/>
          {{both:"Both",boy:"Boys",girl:"Girls"}[gender]}
        </label>)}</div>
    </fieldset>
    <Choices label="Classes · All boards" all="All classes" options={classes} values={value.grades} onChange={grades=>onChange({...value,grades})}/>
    <Choices label="Subjects" all="All subjects" options={Object.fromEntries(subjects.map(s=>[s,s]))}
      values={value.subjects} onChange={subjects=>onChange({...value,subjects})}/>
    <div className="flex gap-2"><input aria-label="Other subject" maxLength={60} placeholder="Other subject" value={subject}
      onChange={e=>setSubject(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add();}}}
      className="min-w-0 rounded-xl border px-3 py-2 text-sm"/>
      <button type="button" disabled={!subject.trim()} onClick={add} className="text-sm font-semibold text-teal-800">Add subject</button></div>
    <button type="button" className="text-sm font-bold text-teal-800" onClick={()=>{setSubject("");onChange({roles:[],gender:"both",grades:[],subjects:[]});}}>Reset all filters</button>
  </section>;
}
