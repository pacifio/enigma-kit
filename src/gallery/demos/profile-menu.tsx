import { LogoutIcon, ProfileMenu, SettingsIcon } from "@/components/ui/profile-menu-clean";

export default function Demo() {
  return <div style={{ width: 260, maxWidth: "100%" }}><ProfileMenu name="Nadia Rahman" email="nadia@northwind.dev" items={[{ id: "settings", label: "Settings", icon: <SettingsIcon />, onSelect: () => {} }, { id: "logout", label: "Log out", icon: <LogoutIcon />, onSelect: () => {} }]} setup={{ done: 3, total: 5, next: "Connect GitHub", onContinue: () => {} }} /></div>;
}
