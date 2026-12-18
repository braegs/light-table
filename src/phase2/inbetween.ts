/**
 * Phase 2 architectural hook: optional AI in-between / tracing guide.
 *
 * Phase 1 does not call any network API, does not read an API key, and does
 * not ask the animator to sign in. Hand-drawn pixels stay on the locked
 * original layer (`FrameRecord.png`). A future guide is a separate image
 * stored on `FrameRecord.guide` and composited underneath the ink so it can
 * be traced. Export always flattens the original only.
 *
 * Phase 2 can replace `phase2Inbetween` with an xAI Grok client that returns
 * a PNG guide. Nothing in the drawing loop should write that guide into the
 * original.
 */

export type InbetweenRequest = {
  previousOriginal: Blob;
  nextOriginal: Blob;
  width: number;
  height: number;
};

export type InbetweenGuide = {
  png: Blob;
  label: string;
};

export interface InbetweenProvider {
  readonly id: string;
  /** Phase 1 is intentionally not configured. No key, no login. */
  isConfigured(): boolean;
  createGuide(request: InbetweenRequest): Promise<InbetweenGuide | null>;
}

export const phase2Inbetween: InbetweenProvider = {
  id: 'xai-grok-inbetween',
  isConfigured() {
    return false;
  },
  async createGuide(request: InbetweenRequest): Promise<InbetweenGuide | null> {
    void request;
    return null;
  },
};

let activeProvider: InbetweenProvider = phase2Inbetween;

/** Phase 2 registers its provider here. Phase 1 never calls this. */
export function registerInbetweenProvider(provider: InbetweenProvider): void {
  activeProvider = provider;
}

export function getInbetweenProvider(): InbetweenProvider {
  return activeProvider;
}
