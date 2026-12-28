import { Changelog } from "../../../gallery/pages";
import { meta } from "../../content";

export const metadata = meta("changelog", "Changelog", "What is new in each version of Enigma Kit, with every new component running on the page.");

export default function Page() {
  return <Changelog />;
}
