import { TestimonialWall } from "@/blocks/testimonial-wall-clean";

// Placeholder text, clearly not real people: replace it with quotes you have permission to use
const items = Array.from({ length: 9 }, (_, i) => ({ quote: `Placeholder quote ${i + 1}. Replace this with something a customer really said, and ask them before you publish it.`, name: `Customer ${i + 1}`, role: "Role", company: "Company" }));

export default function Demo() {
  return <div style={{ width: "100%" }}><TestimonialWall items={items} speed={26} /></div>;
}
