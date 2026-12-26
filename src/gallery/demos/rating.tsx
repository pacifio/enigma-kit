import { useState } from "react";
import { Rating } from "@/components/ui/rating-clean";
import { Stack } from "../kit";

export default function Demo() {
  const [stars, setStars] = useState<number | null>(4);
  return <Stack style={{ justifyItems: "center" }}><Rating aria-label="Rate this run" value={stars} onValueChange={setStars} /><Rating aria-label="Average rating" value={4.5} readOnly /></Stack>;
}
