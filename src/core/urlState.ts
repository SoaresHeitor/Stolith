/**
 * STOLITH v5.0: Deterministic URL query serializer / hydrator for /projects & /node/[slug].
 * Canonical query contract: ?view=chamber|matrix&shader=bayer|sobel|ascii&slice=0.00..1.00&focus=node-id
 */
export const STOLITH_VIEWS = ['chamber', 'matrix'] as const;
export const STOLITH_SHADERS = ['bayer', 'sobel', 'ascii'] as const;

export type StolithView = (typeof STOLITH_VIEWS)[number];
export type StolithShader = (typeof STOLITH_SHADERS)[number];

export interface StolithUrlState {
  view: StolithView;
  shader: StolithShader;
  slice: number;
  focus: string | null;
}

export const DEFAULT_URL_STATE: Readonly<StolithUrlState> = {
  view: 'chamber',
  shader: 'bayer',
  slice: 1.0,
  focus: null,
};

const NODE_ID_RE = /^[a-z0-9-]+$/;

function isOneOf<T extends string>(value: string | null, allowed: readonly T[]): value is T {
  return value !== null && (allowed as readonly string[]).includes(value);
}

export function clampSlice(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') {
    return DEFAULT_URL_STATE.slice;
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) {
    return DEFAULT_URL_STATE.slice;
  }
  const clamped = Math.min(1, Math.max(0, num));
  return Math.round(clamped * 100) / 100;
}

export function parseUrlState(input: string | URLSearchParams): StolithUrlState {
  const params =
    input instanceof URLSearchParams
      ? input
      : new URLSearchParams(input.startsWith('?') ? input.slice(1) : input);

  const rawView = params.get('view');
  const rawShader = params.get('shader');
  const rawFocus = params.get('focus');

  return {
    view: isOneOf(rawView, STOLITH_VIEWS) ? rawView : DEFAULT_URL_STATE.view,
    shader: isOneOf(rawShader, STOLITH_SHADERS) ? rawShader : DEFAULT_URL_STATE.shader,
    slice: clampSlice(params.get('slice')),
    focus: rawFocus !== null && NODE_ID_RE.test(rawFocus) ? rawFocus : DEFAULT_URL_STATE.focus,
  };
}

export function serializeUrlState(state: Partial<StolithUrlState>): string {
  const merged: StolithUrlState = {
    view: isOneOf(state.view ?? null, STOLITH_VIEWS) ? state.view! : DEFAULT_URL_STATE.view,
    shader: isOneOf(state.shader ?? null, STOLITH_SHADERS)
      ? state.shader!
      : DEFAULT_URL_STATE.shader,
    slice: clampSlice(state.slice),
    focus:
      state.focus !== undefined && state.focus !== null && NODE_ID_RE.test(state.focus)
        ? state.focus
        : DEFAULT_URL_STATE.focus,
  };

  const params = new URLSearchParams();
  params.set('view', merged.view);
  params.set('shader', merged.shader);
  params.set('slice', merged.slice.toFixed(2));
  if (merged.focus !== null) {
    params.set('focus', merged.focus);
  }
  return params.toString();
}
