import { useState } from "react";
import { MessageActions, MessageText } from "@/components/ui/message-actions-clean";

const versions = ["The release adds shared workspaces and halves sync time.", "Shared workspaces are in, sync is twice as fast, and the Windows export bug is gone."];

export default function Demo() {
  const [version, setVersion] = useState(1);
  return (
    <div data-ui-message style={{ width: 420, maxWidth: "100%" }}>
      <MessageText version={version}>{versions[version]}</MessageText>
      <MessageActions text={versions[version]} versions={versions} version={version} onVersionChange={setVersion} onRegenerate={() => {}} onFeedback={() => {}} />
    </div>
  );
}
