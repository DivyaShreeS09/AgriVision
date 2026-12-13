"use client";
import {useCallback,useEffect,useState} from "react";
import {backendApi,errorMessage} from "@/services/api";
export function useApi<T>(path:string) {
 const [state,setState]=useState<{data:T|null;loading:boolean;error:string;nextCursor?:string|null}>({data:null,loading:true,error:""});
 const [version,setVersion]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   // Skip requests from effects cleaned up before the browser can use the result.
   await Promise.resolve();
   if(controller.signal.aborted)return;
   try{
    const response=await backendApi.get<{data:T;next_cursor?:string|null}>(path,{signal:controller.signal});
    if(!controller.signal.aborted)setState({data:response.data.data,loading:false,error:"",nextCursor:response.data.next_cursor});
   }catch(error){if(!controller.signal.aborted)setState({data:null,loading:false,error:errorMessage(error)});}
  }
  void load();return()=>controller.abort();
 },[path,version]);
 const reload = useCallback(() => setVersion(n => n+1), []);
 return {...state,reload};
}
