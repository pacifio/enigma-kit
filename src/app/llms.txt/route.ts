import { indexText } from "../../gallery/texts";

/* The front page for agents, see https://llmstxt.org */

export const dynamic = "force-static";
export const GET = () => new Response(indexText(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
