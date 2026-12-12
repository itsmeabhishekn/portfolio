import { THEME_STORAGE_KEY } from "@/lib/theme";

/**
 * Runs before first paint, so the page never flashes the wrong theme. Follows
 * the system setting unless the visitor has picked light or dark.
 */
const script = `(function(){
var m=matchMedia("(prefers-color-scheme: dark)");
function apply(){var p=null;try{p=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}
document.documentElement.dataset.theme=p==="light"||p==="dark"?p:m.matches?"dark":"light"}
apply();m.addEventListener("change",apply)})()`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
