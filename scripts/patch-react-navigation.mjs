import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const targetPath = path.join(
  rootDir,
  'node_modules',
  '@react-navigation',
  'core',
  'lib',
  'module',
  'PreventRemoveProvider.js'
);

if (!fs.existsSync(targetPath)) {
  process.exit(0);
}

let content = fs.readFileSync(targetPath, 'utf8');
const marker = 'const preventedRoutesMapRef = React.useRef(preventedRoutesMap);';

if (!content.includes(marker)) {
  const stateTarget =
    'const [preventedRoutesMap, setPreventedRoutesMap] = React.useState(() => new Map());';
  const notifyTarget = `  const notifyPreventRemove = useLatestCallback(() => {
    setPreventedRoutesMap(prevPrevented => {
      const nextPrevented = registry.current;
      const hasChanged = prevPrevented.size !== nextPrevented.size || [...nextPrevented].some(([id, routeKey]) => prevPrevented.get(id) !== routeKey);

      // values haven't changed - do nothing
      if (!hasChanged) {
        return prevPrevented;
      }
      return new Map(nextPrevented);
    });
  });`;

  if (content.includes(stateTarget) && content.includes(notifyTarget)) {
    content = content
      .replace(
        stateTarget,
        `${stateTarget}
  const preventedRoutesMapRef = React.useRef(preventedRoutesMap);
  preventedRoutesMapRef.current = preventedRoutesMap;`
      )
      .replace(
        notifyTarget,
        `  const notifyPreventRemove = useLatestCallback(() => {
    const prevSnapshot = preventedRoutesMapRef.current;
    const nextSnapshot = registry.current;
    const changed = prevSnapshot.size !== nextSnapshot.size || [...nextSnapshot].some(([id, routeKey]) => prevSnapshot.get(id) !== routeKey);
    if (!changed) {
      return;
    }
    setPreventedRoutesMap(prevPrevented => {
      const nextPrevented = registry.current;
      const hasChanged = prevPrevented.size !== nextPrevented.size || [...nextPrevented].some(([id, routeKey]) => prevPrevented.get(id) !== routeKey);

      // values haven't changed - do nothing
      if (!hasChanged) {
        return prevPrevented;
      }
      return new Map(nextPrevented);
    });
  });`
      );

    fs.writeFileSync(targetPath, content, 'utf8');
    console.log('[patch-react-navigation] Patched PreventRemoveProvider.js');
  } else {
    console.warn('[patch-react-navigation] Target pattern not found in PreventRemoveProvider.js');
  }
}
