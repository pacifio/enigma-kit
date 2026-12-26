import { useEffect, useState } from "react";
import { FieldErrors, StepperForm, type FormStep } from "@/components/ui/stepper-form";
import { Button } from "@/components/ui/button-clean";
import { FormField } from "@/components/ui/form-field-clean";
import { SegmentedControl } from "@/components/ui/segmented-control-clean";
import { TagInput } from "@/components/ui/tag-input-clean";
import { TextField } from "@/components/ui/text-field-clean";
import { Label, Stack } from "../kit";

type Values = { name: string; slug: string; invites: string[]; asks: "always" | "risky" };
const empty: Values = { name: "", slug: "", invites: [], asks: "risky" };
const filled: Values = { name: "Harbor Bakery", slug: "harbor", invites: ["maya@example.com", "sara@example.com"], asks: "risky" };
const ASKS = [{ value: "always" as const, label: "Every step" }, { value: "risky" as const, label: "Only risky ones" }];

const steps: FormStep<Values>[] = [
  {
    id: "workspace", title: "Workspace", heading: "Name your workspace", description: "Your agents and everyone you invite will see it.", fields: ["name", "slug"],
    validate: (v) => ({ name: v.name.trim() ? undefined : "Give it a name, such as your company's", slug: /^[a-z0-9-]{3,}$/.test(v.slug) ? undefined : "Use at least three small letters, numbers or hyphens" }),
    render: ({ text }) => (
      <>
        <TextField label="Name" {...text("name")} autoComplete="organization" />
        <TextField label="Address" suffix=".example.app" {...text("slug")} autoComplete="off" spellCheck={false} />
      </>
    ),
  },
  {
    id: "team", title: "Team", heading: "Invite your team", fields: ["invites"],
    render: ({ values, setValues }) => <TagInput label="Email addresses" optional splitOnSpace value={values.invites} onChange={(invites) => setValues({ invites })} validate={(t) => t.includes("@") || "That isn't an email address"} hint="They get an invitation once you finish" />,
  },
  {
    id: "agents", title: "Agents", heading: "When should agents ask?",
    render: ({ values, setValues }) => <FormField label="Ask me before" hint="You can change it for each agent later">{(c) => <SegmentedControl aria-labelledby={c.labelId} variant="tray" fullWidth value={values.asks} options={ASKS} onChange={(asks) => setValues({ asks })} />}</FormField>,
  },
  {
    id: "review", title: "Review", heading: "Check it and go",
    render: ({ values, goTo }) => (
      <Stack gap={8}>
        {([["workspace", "Workspace", `${values.name}, ${values.slug}.example.app`], ["team", "Team", values.invites.join(", ") || "Nobody yet"], ["agents", "Agents ask before", ASKS.find((a) => a.value === values.asks)!.label.toLowerCase()]] as const).map(([id, name, value]) => (
          <div key={id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><span style={{ display: "block", color: "var(--ds-muted)" }}>{name}</span>{value}</span>
            <Button size="sm" variant="secondary" aria-label={`Edit ${name}`} onClick={() => goTo(id)}>Edit</Button>
          </div>
        ))}
      </Stack>
    ),
  },
];
const nine: FormStep<{ note: string }>[] = ["Company", "Address", "Bank account", "Tax", "Rechtsschutzversicherungsunterlagen", "People", "Roles", "Limits", "Review"].map((title, i) => ({
  id: `s${i}`, title, render: ({ text }) => <TextField label="Note" optional {...text("note")} />,
}));

/** The step in the address: reload and the browser's Back go to it */
function useStepInAddress(name: string) {
  const read = () => new URLSearchParams(typeof window === "undefined" ? "" : location.search).get(name) ?? undefined;
  const [step, setStep] = useState(read);
  useEffect(() => {
    const on = () => setStep(read());
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  });
  return [step ?? "workspace", (next: string) => {
    const url = new URL(location.href);
    url.searchParams.set(name, next);
    history.pushState(null, "", url);
    setStep(next);
  }] as const;
}

const save = async (v: Values) => {
  await new Promise((r) => setTimeout(r, 900));
  if (v.slug === "harbor") throw new FieldErrors({ slug: "Somebody else has this address. Try harbor-bakery" });
};

export default function Demo() {
  const [step, setStep] = useStepInAddress("setup");
  return (
    <div style={{ width: 800, maxWidth: "100%", display: "flex", flexWrap: "wrap", alignItems: "start", gap: 24 }}>
      <Stack gap={24} style={{ flex: "1 1 440px", minWidth: 0 }}>
        <StepperForm aria-label="New workspace" steps={steps} defaultValues={empty} step={step} onStepChange={setStep} onSubmit={save} submitLabel="Create workspace" />
        <Stack gap={6}>
          <Label>The last step. The address is taken, which only the server knows</Label>
          <StepperForm aria-label="Workspace, at the end" steps={steps} defaultValues={filled} defaultStep="review" onSubmit={save} submitLabel="Create workspace" />
        </Stack>
      </Stack>
      <Stack gap={24} style={{ flex: "1 1 300px", minWidth: 0 }}>
        <Stack gap={6}>
          <Label>Nine steps</Label>
          <StepperForm aria-label="Company" steps={nine} defaultValues={{ note: "" }} defaultStep="s4" onSubmit={() => {}} />
        </Stack>
        <Stack gap={6}>
          <Label>A saved draft on its way</Label>
          <StepperForm loading steps={steps} defaultValues={empty} onSubmit={() => {}} />
        </Stack>
      </Stack>
    </div>
  );
}
