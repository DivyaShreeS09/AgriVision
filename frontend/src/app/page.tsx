"use client";

import {useState} from "react";
import {ArrowUpRight,CloudRain,Layers3,MapPin,ShoppingBasket} from "lucide-react";
import {motion,useScroll,useTransform,useReducedMotion} from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import Brand from "@/components/ui/Brand";
import LanguageControl,{useLanguage} from "@/components/providers/Language";
import Sustainability from "@/components/Sustainability";
import LandingEvidence from "@/components/LandingEvidence";
import ThemeToggle from "@/components/layout/ThemeToggle";
import s from "./landing.module.css";

const tools=[
  {id:"earth",icon:Layers3,label:["Earth intelligence","செயற்கைக்கோள் ஆய்வு"],headline:["See how a field changes.","வயலின் மாற்றங்களைப் பாருங்கள்."],
    statement:["Compare saved Sentinel-2 and Landsat images from the same field. Dates, usable coverage and quality flags show which comparisons are meaningful.","ஒரே வயலின் சேமிக்கப்பட்ட சென்டினல்-2 மற்றும் லேண்ட்சாட் படங்களை ஒப்பிடுங்கள். தேதி, பயன்படுத்தக்கூடிய பரப்பு, தரக் குறிப்புகள் ஆகியவை ஒப்பீட்டிற்கு உதவும்."],
    notes:[["Natural colour","இயற்கை நிறம்"],["Vegetation and water indices","தாவர மற்றும் நீர்க் குறியீடுகள்"],["Pixel quality","படப்புள்ளித் தரம்"]]},
  {id:"weather",icon:CloudRain,label:["Climate & crops","காலநிலையும் பயிரும்"],headline:["Read the season ahead.","வரும் பருவத்தை அறியுங்கள்."],
    statement:["Review seven days of modeled weather on the Indian calendar. Compare expected rain with reference water loss and keep local field checks in view.","இந்திய நாட்காட்டியில் ஏழு நாட்களுக்கான வானிலை மதிப்பீட்டைப் பாருங்கள். எதிர்பார்க்கப்படும் மழையையும் குறிப்பு நீர் இழப்பையும் ஒப்பிட்டு, வயலின் உண்மை நிலையைச் சரிபாருங்கள்."],
    notes:[["Seven-day forecast","ஏழு நாள் முன்னறிவிப்பு"],["Crop calendar","பயிர் நாட்காட்டி"],["Soil estimates","மண் மதிப்பீடுகள்"]]},
  {id:"market",icon:ShoppingBasket,label:["Market reports","சந்தை அறிக்கைகள்"],headline:["Compare prices before you sell.","விற்பனைக்கு முன் விலைகளை ஒப்பிடுங்கள்."],
    statement:["Compare dated wholesale reports for the same commodity, variety and grade. Explore buyer matching and practise order workflows in a simulation.","ஒரே விளைபொருள், வகை மற்றும் தரத்திற்கான தேதியிட்ட மொத்த விலைகளை ஒப்பிடுங்கள். வாங்குபவர் பொருத்தத்தையும் மாதிரி ஆர்டர் முறையையும் பயிற்சி செய்யுங்கள்."],
    notes:[["Reported wholesale prices","அறிக்கையிடப்பட்ட மொத்த விலைகள்"],["Market and grade filters","சந்தை மற்றும் தர வடிகட்டிகள்"],["Simulated orders","மாதிரி ஆர்டர்கள்"]]},
] as const;

export default function Home() {
  const {text,t,language}=useLanguage();
  const reduced=useReducedMotion();
  const {scrollY}=useScroll();
  const y=useTransform(scrollY,[0,900],[0,110]);
  const [active,setActive]=useState<(typeof tools)[number]["id"]>("earth");
  const tool=tools.find(entry=>entry.id===active)??tools[0];
  const local=language==="ta"?1:0;

  return <div className={s.site}>
    <section className={s.hero}>
      <motion.div className={s.heroPhoto} style={{y:reduced?0:y}} aria-hidden="true">
        <Image src="/cinema/nagercoil.webp" alt="" fill preload sizes="100vw" className={s.photo}/>
      </motion.div>
      <div className={s.shade}/>
      <header className={s.header}>
        <Brand/>
        <nav aria-label={text("Public navigation","பொது வழிசெலுத்தல்")} className={s.nav}>
          <a href="#explore">{text("Explore","ஆராயுங்கள்")}</a>
          <a href="#sustainability">{text("Sustainability","நிலைத்தன்மை")}</a>
          <LanguageControl/>
          <ThemeToggle/>
          <Link href="/login" className={s.sign}>{t("signIn")}</Link>
        </nav>
      </header>
      <motion.div className={s.heroText} initial={reduced?false:"hidden"} animate="visible"
        variants={{hidden:{},visible:{transition:{staggerChildren:.11}}}}>
        <motion.p className={s.eyebrow} variants={{hidden:{y:8,opacity:.9},visible:{y:0,opacity:1}}}><MapPin size={15} aria-hidden="true"/>{text("Tamil Nadu, India","தமிழ்நாடு, இந்தியா")}</motion.p>
        <motion.h1 variants={{hidden:{y:14,opacity:.9},visible:{y:0,opacity:1}}}>
          {text("Beyond the field.","வயலுக்கு அப்பால்.")}<em>{text("Ahead of the future.","எதிர்காலத்தை நோக்கி.")}</em>
        </motion.h1>
        <motion.p className={s.lead} variants={{hidden:{y:8,opacity:.9},visible:{y:0,opacity:1}}}>
          {text("Field observations, climate information and market reports for Tamil Nadu agriculture.","தமிழ்நாட்டு வேளாண்மைக்கான வயல் பதிவுகள், காலநிலைத் தகவல்கள் மற்றும் சந்தை அறிக்கைகள்.")}
        </motion.p>
        <motion.div variants={{hidden:{y:8,opacity:.9},visible:{y:0,opacity:1}}}>
          <Link className={s.cta} href="/register">{t("createAccount")}<ArrowUpRight size={19} aria-hidden="true"/></Link>
        </motion.div>
      </motion.div>
      <div className={s.heroFoot}>
        <nav aria-label={text("Preview real evidence","உண்மைத் தரவு முன்னோட்டம்")} className={s.heroEvidence}>
          {tools.map(({id,label,icon:Icon})=><a href="#explore" key={id} onClick={()=>setActive(id)}>
            <Icon size={17} aria-hidden="true"/>{text(label[0],label[1])}
          </a>)}
        </nav>
        <a href="#photo-credits">{text("Rice fields, Nagercoil","நெல் வயல்கள், நாகர்கோவில்")}</a>
      </div>
    </section>

    <section id="explore" tabIndex={-1} className={s.explore}>
      <div className={s.sectionHeading}>
        <p className={s.eyebrow}>{text("The field workspace","வயல் பணியிடம்")}</p>
        <h2>{text("Field observations and market prices","வயல் பதிவுகளும் சந்தை விலைகளும்")}</h2>
      </div>
      <div className={s.demo}>
        <div className={s.demoNav} role="group" aria-label={text("Explore capabilities","வசதிகளை அறியுங்கள்")}>
          {tools.map(({id,label,icon:Icon})=><button key={id} type="button" aria-pressed={id===active} onClick={()=>setActive(id)}>
            <Icon size={20} aria-hidden="true"/>{label[local]}
            {id===active&&<motion.span className={s.selection} layoutId={reduced?undefined:"vision-capability"} aria-hidden="true"/>}
          </button>)}
        </div>
        <div className={s.demoBody}>
          <motion.div key={tool.id} initial={reduced?false:{y:8,opacity:.65}} animate={{y:0,opacity:1}}>
            <h3>{tool.headline[local]}</h3><p>{tool.statement[local]}</p>
            <ul>{tool.notes.map(note=><li key={note[0]}>{note[local]}</li>)}</ul>
          </motion.div>
          <LandingEvidence kind={tool.id}/>
        </div>
      </div>
    </section>
    <section className={s.fieldStory} aria-labelledby="field-story">
      <div className={s.storyPhoto}>
        <Image src="/cinema/planting.webp" alt={text("Rice planting in Kancheepuram district","காஞ்சிபுரம் மாவட்டத்தில் நெல் நடவு")} fill sizes="(max-width:900px) 100vw, 55vw"/>
      </div>
      <div className={s.storyText}>
        <h2 id="field-story">{text("From field records to selling decisions","வயல் பதிவிலிருந்து விற்பனை முடிவு வரை")}</h2>
        <ol>
          <li><strong>{text("Locate the field","வயலைக் குறியுங்கள்")}</strong><p>{text("Draw a boundary to estimate area and open local weather and satellite records.","எல்லையை வரைந்து பரப்பளவை மதிப்பிடுங்கள். உள்ளூர் வானிலை மற்றும் செயற்கைக்கோள் பதிவுகளைத் திறக்கவும்.")}</p></li>
          <li><strong>{text("Decide what to check","எதைச் சரிபார்க்க வேண்டும் என்று முடிவெடுங்கள்")}</strong><p>{text("Review rainfall, crop stage and usable satellite pixels before making a field decision.","வயல் முடிவிற்கு முன் மழை, பயிர் நிலை, பயன்படக்கூடிய செயற்கைக்கோள் படப்புள்ளிகளைப் பாருங்கள்.")}</p></li>
          <li><strong>{text("Compare selling options","விற்பனை வாய்ப்புகளை ஒப்பிடுங்கள்")}</strong><p>{text("Compare dated market reports for the same grade and test transport costs in a seasonal budget.","ஒரே தரத்துக்கான தேதியிட்ட சந்தை அறிக்கைகளை ஒப்பிட்டு, பருவ வரவு செலவில் போக்குவரத்துச் செலவைச் சேர்த்துப் பாருங்கள்.")}</p></li>
        </ol>
        <Link href="/login" className={s.storyLink}>{t("signIn")} <ArrowUpRight size={18} aria-hidden="true"/></Link>
      </div>
    </section>
    <Sustainability/>
    <footer id="photo-credits" className={s.footer}>
      <Brand/>
      <div>
        <p>{text("Photography, resized and converted to WebP","புகைப்படங்கள் அளவு மாற்றப்பட்டு WebP வடிவத்தில் வழங்கப்படுகின்றன")}</p>
        <ul>
          <li><a href="https://commons.wikimedia.org/wiki/File:Green_Rice_fields,Nagerkoil,tamilnadu_-_panoramio.jpg">Nagercoil · rajaraman sundaram</a> · <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a></li>
          <li><a href="https://commons.wikimedia.org/wiki/File:India_-_Sights_%26_Culture_-_Planting_Rice_Paddy_6_(3245011208).jpg">Kancheepuram · McKay Savage</a> · <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a></li>
        </ul>
      </div>
    </footer>
  </div>;
}
