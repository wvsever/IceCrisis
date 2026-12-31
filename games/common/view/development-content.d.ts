/** Comes from the folder of a development build. In every other build `openLand` is null. */
declare module 'virtual:development-content' {
  export const openLand: null | import('../../../arctic-engine/land/landscape.ts').OpenLandscape;
}
