export const BROWSERS = ['chrome', 'firefox'] as const;
export type SupportedBrowser = (typeof BROWSERS)[number];

export const CONNECTIVITIES = [
  'native',
  '4g',
  'cable',
  '3gfast',
  '3g',
  '3gslow',
  '3gem',
  '2g'
] as const;
export type ConnectivityProfile = (typeof CONNECTIVITIES)[number];

export const TASK_PROFILES = ['desktop', 'mobile'] as const;
export type TaskProfile = (typeof TASK_PROFILES)[number];

export interface Viewport {
  width: number;
  height: number;
}

export interface ConnectivityConfiguration {
  profile: ConnectivityProfile;
}

export interface TaskConfiguration {
  browser: SupportedBrowser;
  iterations: number;
  profile: TaskProfile;
  visualMetrics: boolean;
  har: boolean;
  screenshot: boolean;
  viewport?: Viewport;
  mobile?: boolean;
  connectivity?: ConnectivityProfile | ConnectivityConfiguration;
}

export interface Task {
  id: string;
  name: string;
  url: string;
  configuration: TaskConfiguration;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export type TaskConfigurationPatch = Partial<TaskConfiguration>;

export const DEFAULT_TASK_CONFIGURATION: TaskConfiguration = {
  browser: 'chrome',
  iterations: 3,
  profile: 'desktop',
  visualMetrics: false,
  har: true,
  screenshot: true
};

export function mergeTaskConfiguration(
  patch: TaskConfigurationPatch | undefined,
  current: TaskConfiguration = DEFAULT_TASK_CONFIGURATION
): TaskConfiguration {
  const merged = {
    ...DEFAULT_TASK_CONFIGURATION,
    ...current,
    ...(patch ?? {})
  };

  if (!BROWSERS.includes(merged.browser)) {
    throw new Error(`browser must be one of: ${BROWSERS.join(', ')}`);
  }
  if (!Number.isInteger(merged.iterations) || merged.iterations < 1 || merged.iterations > 20) {
    throw new Error('iterations must be an integer between 1 and 20');
  }
  if (!TASK_PROFILES.includes(merged.profile)) {
    throw new Error(`profile must be one of: ${TASK_PROFILES.join(', ')}`);
  }
  if (typeof merged.visualMetrics !== 'boolean') {
    throw new Error('visualMetrics must be a boolean');
  }
  if (typeof merged.har !== 'boolean') {
    throw new Error('har must be a boolean');
  }
  if (typeof merged.screenshot !== 'boolean') {
    throw new Error('screenshot must be a boolean');
  }
  if (merged.viewport !== undefined) {
    if (!Number.isInteger(merged.viewport.width) || merged.viewport.width < 1 || merged.viewport.width > 10000) {
      throw new Error('viewport.width must be an integer between 1 and 10000');
    }
    if (!Number.isInteger(merged.viewport.height) || merged.viewport.height < 1 || merged.viewport.height > 10000) {
      throw new Error('viewport.height must be an integer between 1 and 10000');
    }
  }
  if (merged.mobile !== undefined && typeof merged.mobile !== 'boolean') {
    throw new Error('mobile must be a boolean');
  }
  if (merged.connectivity !== undefined) {
    const connectivity = typeof merged.connectivity === 'string'
      ? merged.connectivity
      : merged.connectivity.profile;
    if (!CONNECTIVITIES.includes(connectivity)) {
      throw new Error(`connectivity must be one of: ${CONNECTIVITIES.join(', ')}`);
    }
  }

  return merged;
}
