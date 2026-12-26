import { useState } from "react";
import { OtpInput, type OtpStatus } from "@/components/ui/otp-input-clean";

export default function Demo() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<OtpStatus>("idle");
  return (
    <OtpInput
      value={code}
      status={status}
      onChange={(v) => { setCode(v); if (status === "error" && v) setStatus("idle"); }}
      onComplete={(v) => { setStatus("verifying"); setTimeout(() => setStatus(v === "482913" ? "success" : "error"), 900); }}
      errorMessage="That code didn't work. Try 482913."
      separator
      onResend={() => {}}
      resendIn={30}
    />
  );
}
