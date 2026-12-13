"use client";
import {Fragment,useEffect,useRef,useState} from "react";
import {MapContainer,TileLayer,Marker,Popup,Polygon,FeatureGroup,ImageOverlay,useMap} from "react-leaflet";
import {EditControl} from "react-leaflet-draw";
import L from "leaflet";
import type {Farm} from "@/services/types";
import {useLanguage} from "@/components/providers/Language";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
const icon=new L.Icon({iconUrl:"/leaflet/marker-icon.png",iconRetinaUrl:"/leaflet/marker-icon-2x.png",shadowUrl:"/leaflet/marker-shadow.png",iconSize:[25,41],iconAnchor:[12,41]});
export type FarmOverlay={url:string;bounds:[[number,number],[number,number]];opacity:number;label:string;onError:()=>void};
interface Props{farms:Farm[];readOnly?:boolean;height?:number|string;onPolygonCreated?:(coords:[number,number][],area:number)=>void;overlay?:FarmOverlay;fit?:number}
function FitField({farm,fit}:{farm?:Farm;fit?:number}) {
 const map=useMap();
 useEffect(()=>{
  const bounds=fit!==undefined&&farm
   ? L.latLngBounds(farm.boundaries.coordinates[0].map(([lng,lat])=>L.latLng(lat,lng)))
   : undefined;
  const fitBoundary=()=>{if(bounds)map.fitBounds(bounds,{padding:[20,20],maxZoom:19,animate:false});};
  fitBoundary();
  const observer=new ResizeObserver(()=>{
   const container=map.getContainer();
   if(!container.clientWidth||!container.clientHeight)return;
   map.invalidateSize({animate:false});
   fitBoundary();
  });
  observer.observe(map.getContainer());
  return ()=>observer.disconnect();
 },[farm,fit,map]);
 return null;
}
function FocusFirstFarm({farm}:{farm?:Farm}) {
 const map=useMap();
 const focused=useRef(false);
 useEffect(()=>{
  if(!farm||focused.current)return;
  const [lng,lat]=farm.location.coordinates;
  map.setView([lat,lng],16,{animate:false});
  focused.current=true;
 },[farm,map]);
 return null;
}
export default function FarmMap({farms,readOnly=false,height=600,onPolygonCreated,overlay,fit}:Props){
 const {text}=useLanguage();
 const [tileFailure,setTileFailure]=useState(false);
 const [tileLoading,setTileLoading]=useState(true);
 const [tileLoaded,setTileLoaded]=useState(false);
 const [showTiles,setShowTiles]=useState(true);
 const [tileAttempt,setTileAttempt]=useState(0);
 const center:[number,number]=farms.length?[farms[0].location.coordinates[1],farms[0].location.coordinates[0]]:[10.79,78.7];
 function created(e:{layerType:string;layer:L.Layer}){
  if(e.layerType==="polygon"){
   const points=(e.layer as L.Polygon).getLatLngs()[0] as L.LatLng[];
   onPolygonCreated?.(points.map(p=>[p.lat,p.lng]),0);
  }
 }
 return <div className="rounded-3xl overflow-hidden border border-border relative"><p className="p-3 text-sm bg-card">{readOnly?text("OpenStreetMap reference basemap. Registered field boundary.","OpenStreetMap அடிப்படை வரைபடம். பதிவு செய்யப்பட்ட வயல் எல்லை."):text("OpenStreetMap reference basemap. Zoom to the field before drawing.","OpenStreetMap அடிப்படை வரைபடம். எல்லையை வரைவதற்கு முன் வயலைப் பெரிதாக்கவும்.")}</p>
 <div className="flex flex-wrap items-center justify-between gap-x-3 bg-muted px-3 text-sm">
   <p role="status">{!showTiles
     ?text("Reference basemap hidden.","அடிப்படை வரைபடம் மறைக்கப்பட்டது.")
     :tileFailure
     ?tileLoaded?text("Some basemap tiles could not load.","சில அடிப்படை வரைபடப் பகுதிகளை ஏற்ற முடியவில்லை.")
       :text("Basemap unavailable. Field boundaries and saved layers remain available.","அடிப்படை வரைபடம் கிடைக்கவில்லை. வயல் எல்லைகளும் சேமித்த அடுக்குகளும் கிடைக்கும்.")
     :tileLoading?text("Loading reference basemap…","அடிப்படை வரைபடம் ஏற்றப்படுகிறது…"):""}</p>
   <button type="button" className="min-h-11 font-semibold underline" aria-pressed={showTiles} onClick={()=>{
     if(!showTiles){setTileFailure(false);setTileLoaded(false);setTileLoading(true);}
     setShowTiles(!showTiles);
   }}>{text("Reference basemap","அடிப்படை வரைபடம்")}</button>
   {showTiles&&tileFailure&&
   <button type="button" className="min-h-11 rounded-lg px-3 font-semibold underline" onClick={()=>{
     setTileFailure(false);setTileLoaded(false);setTileLoading(true);
     setTileAttempt(attempt=>attempt+1);
   }}>{text("Retry basemap","அடிப்படை வரைபடத்தை மீண்டும் ஏற்று")}</button>
   }
 </div>
 <MapContainer center={center} zoom={farms.length?16:6} className="agri-field-map" style={{height,width:"100%"}}><FocusFirstFarm farm={farms[0]}/><FitField farm={farms[0]} fit={fit}/>{showTiles&&<TileLayer key={tileAttempt} eventHandlers={{tileerror:()=>setTileFailure(true),tileload:()=>setTileLoaded(true),load:()=>setTileLoading(false)}} referrerPolicy="strict-origin-when-cross-origin" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>}{overlay&&<ImageOverlay key={overlay.url} url={overlay.url} bounds={overlay.bounds} opacity={overlay.opacity} alt={overlay.label} eventHandlers={{error:overlay.onError}}/>}<FeatureGroup>{!readOnly&&<EditControl position="topleft" onCreated={created} onDeleted={()=>onPolygonCreated?.([],0)} edit={{edit:false,remove:true}} draw={{rectangle:false,circle:false,polyline:false,circlemarker:false,marker:false,polygon:{allowIntersection:false}}}/>}</FeatureGroup>{farms.map(f=><Fragment key={f._id}><Marker position={[f.location.coordinates[1],f.location.coordinates[0]]} icon={icon}><Popup>{f.farmName} / {f.cropType}</Popup></Marker><Polygon positions={f.boundaries.coordinates[0].map(([lng,lat])=>[lat,lng])} pathOptions={{color:"#6A994E",fillOpacity:overlay?0:0.15}}><Popup>{f.farmName} / {text("Registered boundary. Use the satellite legend to interpret saved layers.","பதிவு செய்யப்பட்ட எல்லை. செயலாக்கப்பட்ட செயற்கைக்கோள் பதிவு இல்லாமல் பயிர் ஆரோக்கியத்தை அறிய முடியாது.")}</Popup></Polygon></Fragment>)}</MapContainer></div>;
}
