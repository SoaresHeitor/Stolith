import { z } from 'zod';

const REAL_SHA256_RE = /^[0-9a-f]{64}$/;
const PLACEHOLDER_SHA_RE = /^([0-9a-f])\1{63}$|^a1b2c3d4|^b2c3d4e5|^c3d4e5f6|^d4e5f607|^e5f60718/;
const EMPTY_FILE_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const ArchitectureSliceSchema = z.object({
  index: z.number().int().nonnegative(),
  designation: z.string().min(2),
  subsystem: z.string().min(2),
  summary: z.string().min(8),
  normalizedHeight: z.number().min(0.05).max(1),
  docAnchor: z.string().startsWith('#'),
  invariants: z.array(z.string().min(1)),
});

export const LocalArtifactSchema = z
  .object({
    platform: z.enum(['web', 'linux', 'windows', 'android', 'wasm']),
    label: z.string().min(2),
    filename: z.string().min(1),
    href: z.string().min(1), // Verified live URL, local /releases/... file, or #request-beta for gated beta
    kind: z.enum(['LIVE_DEPLOYMENT', 'LOCAL_STAGED_BINARY', 'GATED_BETA_PACKAGE']),
    verifiedSha256: z
      .string()
      .regex(REAL_SHA256_RE)
      .refine(
        (h) => !PLACEHOLDER_SHA_RE.test(h) && h !== EMPTY_FILE_SHA256,
        'Fabricated SHA-256 rejected.',
      )
      .nullable(),
  })
  .superRefine((a, ctx) => {
    if (a.kind === 'LOCAL_STAGED_BINARY' && !a.href.startsWith('/releases/')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['href'],
        message: 'LOCAL_STAGED_BINARY must point to a real file inside /releases/.',
      });
    }
    if (a.kind === 'GATED_BETA_PACKAGE') {
      if (a.href !== '#request-beta') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['href'],
          message: 'GATED_BETA_PACKAGE must use href "#request-beta" and never expose a public binary URL.',
        });
      }
      if (a.verifiedSha256 === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['verifiedSha256'],
          message: 'GATED_BETA_PACKAGE must publish a real verifiedSha256 digest.',
        });
      }
    }
    if (
      /github\.com\/.*\/(releases|archive)/i.test(a.href) ||
      /cdn\.stolith\.org|stolith\.org\/dl\//i.test(a.href)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['href'],
        message: 'STOLITH-V6-002 VETO: Unverified GitHub download or dead Cloudflare URL rejected.',
      });
    }
  });

export const EvidencePlateSchema = z.object({
  id: z.string().min(2),
  src: z
    .string()
    .startsWith('/evidence/', 'Evidence screenshot must live inside /evidence/.')
    .endsWith('.webp', 'Evidence screenshot must be optimized WebP.'),
  label: z.string().min(2),
  caption: z.string().min(8),
  subsystem: z.string().min(2),
  resolution: z.string().regex(/^\d+x\d+$/),
  aspect: z.enum(['16:9', '16:10']),
});

export const StolithManifestV6Schema = z
  .object({
    schemaVersion: z.literal('6.0'),
    rank: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    id: z.enum(['demiarch-native', 'erudia-os', 'agon-v2', 'kithord-v2']),
    nodeCode: z.enum(['RANK-01', 'RANK-02', 'RANK-03', 'RANK-04']),
    name: z.string().min(2),
    categoryLabel: z.string().min(2),
    stratum: z.enum(['apex', 'bedrock', 'studio']),
    doctrineCritical: z.boolean(),
    repositoryVisibility: z.enum(['PRIVATE_VAULT', 'PUBLIC']),
    liveDeploymentUrl: z.string().url().nullable(),
    publicRepositoryUrl: z.string().url().nullable(),
    commitRef: z.string().regex(/^[0-9a-f]{7,40}$/),
    headline: z.string().min(12).max(170),
    overview: z.string().min(24),
    proofMetrics: z.array(z.string().min(3)).min(3).max(4),
    platforms: z.array(z.enum(['Windows', 'Linux', 'Android', 'Web', 'WASM', 'CLI'])).min(1),
    stack: z.array(z.string().min(1)).min(1),
    version: z.string().min(1),
    localBuildCommands: z
      .array(z.object({ label: z.string().min(2), command: z.string().min(4) }))
      .min(1),
    artifacts: z.array(LocalArtifactSchema),
    evidence: z.array(EvidencePlateSchema).min(1),
    provingGround: z.object({
      enabled: z.boolean(),
      engineType: z.enum(['none', 'demiarch-fastnoise-wasm', 'kithord-dsp-audioworklet']),
      caption: z.string().optional(),
    }),
    spatial3d: z.object({
      monumentTitle: z.string().min(4),
      geometryId: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
      defaultKernel: z.enum(['bayer', 'sobel', 'ascii']),
      telemetryAccent: z.enum(['#FFFFFF', '#FF0000', '#FFB900']),
      slices: z.array(ArchitectureSliceSchema).min(3),
    }),
  })
  .superRefine((m, ctx) => {
    if (m.doctrineCritical && m.spatial3d.telemetryAccent === '#FFB900') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['spatial3d', 'telemetryAccent'],
        message: 'STOLITH-V6-005 VETO: #FFB900 prohibited on doctrineCritical nodes.',
      });
    }
    if (m.repositoryVisibility === 'PRIVATE_VAULT' && m.publicRepositoryUrl !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['publicRepositoryUrl'],
        message:
          'STOLITH-V6-002 VETO: PRIVATE_VAULT node must NOT expose fabricated publicRepositoryUrl.',
      });
    }
    if (m.provingGround.enabled && m.provingGround.engineType === 'none') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['provingGround', 'engineType'],
        message: 'Enabled provingGround must specify a valid engineType.',
      });
    }
    for (const cmd of m.localBuildCommands) {
      if (
        m.repositoryVisibility === 'PRIVATE_VAULT' &&
        /git\s+clone\s+https?:\/\/github\.com/i.test(cmd.command)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['localBuildCommands'],
          message: 'STOLITH-V6-002 VETO: Public git clone command prohibited for PRIVATE_VAULT repo.',
        });
      }
    }
  });

export type EvidencePlate = z.infer<typeof EvidencePlateSchema>;
export type StolithManifestV6 = z.infer<typeof StolithManifestV6Schema>;
