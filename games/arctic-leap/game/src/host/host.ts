/** What the game needs from the page around it. The standalone page provides this now; Keystone can in M4. */
export interface HostAdapter {
  /** Folder that asset files are loaded from, ending in a slash. */
  readonly assetBaseUrl: string;
  /** IDs of the factory models in that folder, as `<id>.glb`. The others are drawn as temporary shapes. */
  readonly models?: readonly string[];
  readonly player?: { readonly displayName: string };
  /** Called once the player leaves and everything has been released. */
  onExit(): void;
}

export interface RunningGame { stop(): void }
