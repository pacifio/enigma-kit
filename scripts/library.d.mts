export interface RegistryEntry {
  name: string;
  registryDependencies?: string[];
  files?: { path: string; target?: string; content?: string }[];
}
export function createLibrary(): {
  names(): string[];
  components(): string[];
  index(): object;
  entry(name: string): RegistryEntry | null;
  docs(name: string): { usage: string | null; props: { name: string; rows: unknown[] } | null } | null;
};
