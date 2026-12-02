// The custom blocks' CSS module, as the app's bundler (Next) and Vitest load it: class names by
// their source name. Scoped to this file name so it never clashes with another declaration.
declare module "*/custom.module.css" {
  const classes: { readonly [name: string]: string };
  export default classes;
}
