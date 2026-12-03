/** electron-vite copies `?asset` imports next to the bundle and returns their absolute path at runtime. */
declare module '*?asset' {
  const path: string
  export default path
}
