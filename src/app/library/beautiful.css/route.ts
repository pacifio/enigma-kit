import { beautifulCss } from "../../../../scripts/beautiful-css.mjs";

export const dynamic = "force-static";

export async function GET() {
  return new Response(await beautifulCss(), { headers: { "Content-Type": "text/css; charset=utf-8" } });
}
