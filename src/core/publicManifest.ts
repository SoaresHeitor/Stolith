import type { StolithManifestV6 } from './manifest.schema';

/**
 * Public-facing redacted view of a StolithManifestV6.
 * Strips internal commit hashes and local build pipelines so proprietary source layout
 * and build recipes are never exposed in public HTML, JSON, ZIP exports, or LLM indexes.
 */
export type PublicStolithManifest = Omit<StolithManifestV6, 'commitRef' | 'localBuildCommands'> & {
  disclosureLevel: 'PUBLIC_REDACTED';
};

export function toPublicManifest(node: StolithManifestV6): PublicStolithManifest {
  const { commitRef: _commitRef, localBuildCommands: _localBuildCommands, ...rest } = node;
  return {
    ...rest,
    disclosureLevel: 'PUBLIC_REDACTED',
  };
}

export function toPublicManifestList(
  nodes: readonly StolithManifestV6[],
): PublicStolithManifest[] {
  return nodes.map(toPublicManifest);
}
