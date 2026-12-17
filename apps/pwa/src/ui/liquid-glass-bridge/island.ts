/**
 * ui/liquid-glass-bridge/island.ts — Pure-TS lazy loader cho React 19 Liquid Glass Islands.
 *
 * File này KHÔNG import React, Tailwind hay bất kỳ file nào trong components/liquid-glass/.
 * Khi Theme "Puzzle" đang bật, `loadLiquidGlassBridge()` không bao giờ được gọi
 * → 0 KB React / Tailwind / WebGL2 được tải xuống trình duyệt.
 */

import type * as LiquidGlassBridgeModule from './index';

export type LiquidGlassBridge = typeof LiquidGlassBridgeModule;

let bridgePromise: Promise<LiquidGlassBridge> | null = null;

export function loadLiquidGlassBridge(): Promise<LiquidGlassBridge> {
  if (!bridgePromise) {
    bridgePromise = import('./index');
  }
  return bridgePromise;
}

export function preloadLiquidGlassBridge(): void {
  void loadLiquidGlassBridge();
}
