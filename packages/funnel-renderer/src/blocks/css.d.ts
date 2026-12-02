// CSS modules: the app's bundler (Next, via transpilePackages) and Vitest both turn a
// `*.module.css` import into a map of local class names.
declare module "*.module.css" {
  const classes: { readonly [name: string]: string };
  export default classes;
}
