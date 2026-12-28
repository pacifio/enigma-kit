import { Home } from "../../gallery/pages";
import { releases } from "../../gallery/changelog";
import { REPO, SITE, TAGLINE } from "../../gallery/site";
import { facts, meta } from "../content";

export const metadata = meta("", "Enigma Kit – Interfaces for AI Agents");

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={facts({ "@type": "SoftwareSourceCode", name: "Enigma Kit", description: TAGLINE, url: SITE, codeRepository: REPO, programmingLanguage: "TypeScript", runtimePlatform: "React 19", license: "https://opensource.org/license/mit", version: releases[0].version })} />
      <Home />
    </>
  );
}
