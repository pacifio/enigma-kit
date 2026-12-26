import { Breadcrumb } from "@/components/ui/breadcrumb-clean";

export default function Demo() {
  return <div style={{ width: 440, maxWidth: "100%" }}><Breadcrumb items={[{ label: "Northwind", href: "#breadcrumb" }, { label: "Agents", href: "#breadcrumb" }, { label: "Scout", href: "#breadcrumb" }, { label: "Runs", href: "#breadcrumb" }, { label: "Compare five competitors and draft a pricing page" }]} /></div>;
}
