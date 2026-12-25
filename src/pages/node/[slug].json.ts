import type { APIRoute, GetStaticPaths } from 'astro';
import { SOVEREIGN_SUITE } from '../../data/sovereignSuite';
import type { StolithManifestV6 } from '../../core/manifest.schema';

export const getStaticPaths: GetStaticPaths = () => {
  return SOVEREIGN_SUITE.map((node) => ({
    params: { slug: node.id },
    props: { node },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const node = (props as { node: StolithManifestV6 }).node;
  return new Response(`${JSON.stringify(node, null, 2)}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Stolith-Schema': node.schemaVersion,
      'X-Stolith-Node': node.id,
      'Cache-Control': 'public, max-age=300',
    },
  });
};
