import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2020'],
  outfile: 'docs/app.bundle.js',
  define: {
    'process.env.NODE_ENV': '"production"'
  }
});

console.log('Built docs/app.bundle.js');
