/**
 * pdf-lib's own one-file build, which `convert.ts` imports: the package's CommonJS entry reaches
 * into a `core/` folder that Metro on the Windows dev machine wouldn't resolve. Same API.
 */
declare module 'pdf-lib/dist/pdf-lib.esm.js' {
  export * from 'pdf-lib'
}
