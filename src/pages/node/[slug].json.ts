import type { APIRoute, GetStaticPaths } from 'astro';
import { SOVEREIGN_SUITE } from '../../data/sovereignSuite';
import type { StolithManifestV6 } from '../../core/manifest.schema';
import { toPublicManifest } from '../../core/publicManifest';

export const getStaticPaths: GetStaticPaths = () => {
  return SOVEREIGN_SUITE.map((node) => ({
    params: { slug: node.id },
    props: { node },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const node = (props as { node: StolithManifestV6 }).node;
  const publicNode = toPublicManifest(node);
  return new Response(`${JSON.stringify(publicNode, null, 2)}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Stolith-Schema': publicNode.schemaVersion,
      'X-Stolith-Node': publicNode.id,
      'X-Stolith-Disclosure': publicNode.disclosureLevel,
      'Cache-Control': 'public, max-age=300',
    },
  });
};
