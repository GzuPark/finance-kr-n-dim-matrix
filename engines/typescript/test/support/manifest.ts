type Manifest = Partial<
  Record<'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies', Record<string, string>>
>;

const LOCAL_PROTOCOL = /^(workspace:|file:|link:|portal:|[./~])/;

export function localDependencies(manifest: Manifest): string[] {
  const all = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
    ...manifest.optionalDependencies,
  };
  return Object.entries(all)
    .filter(([, spec]) => LOCAL_PROTOCOL.test(spec))
    .map(([name]) => name)
    .sort();
}
