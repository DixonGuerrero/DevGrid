import fs from 'node:fs';
import * as nodeModule from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('?raw')) {
        const clean = specifier.slice(0, -4);
        const resolved = nextResolve(clean, context);
        return { url: `${resolved.url}?raw`, shortCircuit: true };
      }

      try {
        return nextResolve(specifier, context);
      } catch (err) {
        if (
          (specifier.startsWith('./') || specifier.startsWith('../')) &&
          !/\.(?:ts|js|mjs|cjs|json|svg)$/i.test(specifier)
        ) {
          return nextResolve(`${specifier}.ts`, context);
        }
        throw err;
      }
    },
    load(url, context, nextLoad) {
      if (url.endsWith('?raw')) {
        const raw = fs.readFileSync(fileURLToPath(url.slice(0, -4)), 'utf8');
        return {
          format: 'module',
          shortCircuit: true,
          source: `export default ${JSON.stringify(raw)};`,
        };
      }

      if (url.endsWith('.svg')) {
        const filePath = fileURLToPath(url);
        fs.accessSync(filePath, fs.constants.R_OK);
        return {
          format: 'module',
          shortCircuit: true,
          source: `export default ${JSON.stringify(pathToFileURL(filePath).href)};`,
        };
      }

      if (url.endsWith('.ts')) {
        const filePath = fileURLToPath(url);
        const raw = fs.readFileSync(filePath, 'utf8');
        const transformed = esbuild.transformSync(raw, {
          loader: 'ts',
          format: 'esm',
          target: 'es2022',
          sourcemap: 'inline',
          sourcefile: filePath,
        });
        return {
          format: 'module',
          shortCircuit: true,
          source: transformed.code,
        };
      }

      return nextLoad(url, context);
    },
  });
} else {
  nodeModule.register('./loader.mjs', import.meta.url);
}
