import { EmailDraft } from "@/components/ui/email-draft-clean";

export default function Demo() {
  return <div style={{ width: 520, maxWidth: "100%" }}><EmailDraft reference="SUB-1182" account="Northwind" amount="$8,900" status="Renews in 5 days" agent="Renewal agent" contacts={[{ name: "Tomas Berg", email: "tomas@northwind.dev" }, { name: "Iris Okafor", email: "iris@northwind.dev" }]} attachment="renewal-quote.pdf" link={{ label: "Review quote", href: "#email-draft" }} onSend={() => {}} /></div>;
}
