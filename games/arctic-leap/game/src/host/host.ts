/** What the game needs from the page around it. The standalone page provides this now; Keystone can in M4. */
export interface HostAdapter {
  /** Folder that asset files are loaded from, ending in a slash. Placeholder shapes need no files. */
  readonly assetBaseUrl: string;
  readonly player?: { readonly displayName: string };
  /** Called once the player leaves and everything has been released. */
  onExit(): void;
}

export interface RunningGame { stop(): void }
