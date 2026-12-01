import { HOOK } from "@/content/quiz";
import { PORTRAIT } from "@/content/images";
import { RESUME_TTL_DAYS, STORAGE_KEY } from "@/config/funnel";
import { FunnelApp } from "@/screens/FunnelApp";

/**
 * The quiz. Statically prerendered with the opener (Q1) so the first paint needs no JavaScript: hook, both
 * portraits (preloaded) and the stage bar arrive in the HTML. Two tiny inline scripts run before paint:
 *  1. ?ctx=interview (ad context) → swap the hook text, so ad traffic never sees the default hook flash.
 *  2. A saved, unfinished, not expired quiz → hide the opener until the client renders the saved screen (no Q1 flash on reload).
 */
const BOOT = `(function(){try{
var H=${JSON.stringify(HOOK)};var q=new URLSearchParams(location.search).get("ctx")||((location.hash.match(/^#ctx-(\\w+)$/)||[])[1]);
var raw=null;try{raw=localStorage.getItem(${JSON.stringify(STORAGE_KEY)})}catch(e){}
var s=raw?JSON.parse(raw):null;if(!q&&s&&s.ctx)q=s.ctx;
if(q&&H[q]&&q!=="none"){var h=document.getElementById("hook");if(h){h.firstChild.nodeValue=H[q][0];h.lastChild.textContent=H[q][1];}}
var fresh=s&&s.updatedAt&&Date.now()-s.updatedAt<${RESUME_TTL_DAYS}*864e5;
if(fresh&&s.cur&&s.cur!=="Q1"){var d=document.documentElement;d.setAttribute("data-resume","");setTimeout(function(){d.removeAttribute("data-resume")},2500);}
}catch(e){}})();`;

export default function Page() {
  return (
    <>
      <link rel="preload" as="image" href={PORTRAIT.man} fetchPriority="high" />
      <link rel="preload" as="image" href={PORTRAIT.woman} fetchPriority="high" />
      <FunnelApp />
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
    </>
  );
}
