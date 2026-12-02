import { requireOptionalNativeModule } from 'expo-modules-core';

export interface WidgetPayload {
  episodeId: string;
  episodeTitle: string;
  channelTitle: string;
  artworkUrl?: string;
  positionSec: number;
  durationSec: number;
  progressPercent: number;
  remainingMinutes: number;
  updatedAt: number;
}

interface PodnyangiWidgetNativeModule {
  updateWidgetData(dataJson: string): void;
  getWidgetData(): string | null;
  reloadTimelines(): void;
}

const NativeWidget = requireOptionalNativeModule<PodnyangiWidgetNativeModule>('PodnyangiWidgetModule');

export function updateNativeWidget(payload: WidgetPayload): void {
  if (!NativeWidget) return;
  try {
    const json = JSON.stringify(payload);
    NativeWidget.updateWidgetData(json);
  } catch (error) {
    // Non-fatal: widget update should not throw
    console.warn('[PodnyangiWidget] Failed to update native widget data:', error);
  }
}

export function getNativeWidgetData(): WidgetPayload | null {
  if (!NativeWidget) return null;
  try {
    const json = NativeWidget.getWidgetData();
    if (!json) return null;
    return JSON.parse(json) as WidgetPayload;
  } catch {
    return null;
  }
}

export function reloadNativeWidget(): void {
  if (!NativeWidget) return;
  try {
    NativeWidget.reloadTimelines();
  } catch {
    // Non-fatal
  }
}
