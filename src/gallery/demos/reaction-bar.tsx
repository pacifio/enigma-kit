import { ReactionBar } from "@/components/ui/reaction-bar-clean";

export default function Demo() {
  return <ReactionBar reactions={{ like: { count: 128 }, comment: { count: 24 }, repost: { count: 9 } }} onReact={() => {}} />;
}
