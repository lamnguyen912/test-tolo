// set timezone to UTC and LANG to en
// doesn't seem to always work, so best to have that in your env as well
process.env.TZ = 'UTC';
process.env.LANG = 'en_US.UTF-8';

// some vscode plugins don't use npm run test, so
// we have to get the config from the json file

// load from json or js
const fs = require('node:fs');
const path = require('node:path');
const { cloneDeep } = require('lodash');

let configFile = 'everest.base.test/local/jest/config.uicontroller.js';
let configPath = 'fuse/src/rep/' + configFile;

if (!fs.existsSync(configPath)) {
  configFile = 'everest.base.test/local/jest/ui/config.json';
  configPath = 'fuse/src/rep/' + configFile;
}

if (!fs.existsSync(configPath)) {
  console.error(
    `\n--- WARNING: could not find '${configFile}', using local jest config json ---\n`
  );
  configPath = './local-jest-config.json';
}

const config = configPath.endsWith('.js')
  ? require('./' + configPath)
  : JSON.parse(fs.readFileSync(configPath, 'utf8'));

// Integrating ui sdks start
if (!config.projects) {
  throw new Error(
    `jest config in ${configPath} is expected to have "projects" property`
  );
}

const tsxTestsIndicator = '.spec.tsx';
function hasTsxTests(project) {
  return project.testMatch?.some((t) => t?.includes(tsxTestsIndicator));
}

const projectsWithTSX = config.projects.filter(hasTsxTests);
const projectsWithoutTSX = config.projects.filter((project) => {
  return !hasTsxTests(project);
});

const repRoot = path.resolve(__dirname, 'fuse', 'src', 'rep');
const uiSdkBase = path.join(__dirname, '.everest', 'ui-sdks', 'packages');

const getAllPackagesWithTsxSpec = () => {
  // A `.spec.tsx` project has to be cloned per UI SDK version, because each
  // package can sit on a different one and therefore needs its own
  // moduleNameMapper. Every project costs: jest normalizes each project config
  // and builds a haste map per project before it can tell which one owns the
  // test file. Only ~11 packages contain `.ui.spec.tsx` files at all, so skip
  // the rest.
  const SKIPPED_DIRS = new Set([
    'node_modules',
    'node_modles',
    'types',
    'pkg_types',
    '.git',
  ]);
  function containsTsxSpec(dir) {
    const stack = [dir];
    while (stack.length > 0) {
      let entries;
      try {
        entries = fs.readdirSync(stack.pop(), { withFileTypes: true });
      } catch {
        continue; // unreadable/vanished directory - nothing to expand for it
      }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (!SKIPPED_DIRS.has(entry.name)) {
            stack.push(path.join(entry.parentPath ?? entry.path, entry.name));
          }
        } else if (entry.name.endsWith(tsxTestsIndicator)) {
          return true;
        }
      }
    }
    return false;
  }
  return fs
    .readdirSync(repRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((packageName) => containsTsxSpec(path.join(repRoot, packageName)));
};

function handleTsxProjects() {
  const expandedTsxProjects = [];
  const mappingCache = new Map();

  function getUiSdkSpecificMappingForPackage(packageName) {
    if (mappingCache.has(packageName)) {
      return mappingCache.get(packageName);
    }
    let result;
    try {
      result = {
        mappings: require(
          path.resolve(uiSdkBase, packageName, 'jestMapping.js')
        ),
      };
    } catch {
      result = {
        error: true,
        mappings: {},
      };
    }
    mappingCache.set(packageName, result);
    return result;
  }

  const packagesWithProblems = [];
  // walked once, not once per project: the scan is the expensive part
  const packagesWithTsxSpec = getAllPackagesWithTsxSpec();
  // packages on the same UI SDK version have the same mappings and share one
  // project; usually all of them do
  const packagesByMappings = new Map();
  for (const packageName of packagesWithTsxSpec) {
    const { error, mappings } = getUiSdkSpecificMappingForPackage(packageName);
    if (error) {
      packagesWithProblems.push(packageName);
    }
    const key = JSON.stringify(mappings);
    if (!packagesByMappings.has(key)) {
      packagesByMappings.set(key, { mappings, packageNames: [] });
    }
    packagesByMappings.get(key).packageNames.push(packageName);
  }
  for (const tsxProject of projectsWithTSX) {
    for (const { mappings, packageNames } of packagesByMappings.values()) {
      const clonedProject = cloneDeep(tsxProject);
      // very important to limit the scope of this project to test files of these packages
      clonedProject.roots = packageNames.map(
        (packageName) => `<rootDir>/fuse/src/rep/${packageName}`
      );
      // extend with ui sdk mappings
      clonedProject.moduleNameMapper = {
        ...(clonedProject.moduleNameMapper ?? {}),
        ...mappings,
      };
      const name =
        packageNames.length === 1
          ? packageNames[0]
          : `${packageNames[0]} +${packageNames.length - 1}`;
      clonedProject.displayName = `${name}: ${clonedProject.displayName ?? ''}`;
      expandedTsxProjects.push(clonedProject);
    }
  }
  if (packagesWithProblems.length > 0) {
    const report =
      packagesWithProblems.length > 5
        ? `${packagesWithProblems.slice(0, 5).join(', ')} ... (and ${packagesWithProblems.length - 5} more)`
        : packagesWithProblems.join(', ');
    console.warn(
      `The following packages are missing UI SDK specific jest mappings: ${report}.\nPlease execute > Prepare/Refresh UI SDK for All packages in the workspace`
    );
  }
  return expandedTsxProjects;
}

const expandedTsxProjects = handleTsxProjects();

config.projects = [...projectsWithoutTSX, ...expandedTsxProjects];
// Integrating ui sdks end

// TODO: remove once we adjusted everest.base.test/local/jest/config.uicontroller.js
// fix fuse/node_modules to node_modules
for (const project of config.projects) {
  for (const mapping of Object.entries(project.moduleNameMapper ?? {})) {
    const [key, value] = mapping;
    if (value.startsWith('<rootDir>/fuse/node_modules/')) {
      project.moduleNameMapper[key] = value.replace(
        '<rootDir>/fuse/node_modules/',
        '<rootDir>/node_modules/'
      );
    }
  }
}

// jest.config.js
//
// NOTE: do not add `modulePathIgnorePatterns` here to keep `.everest` out of
// the haste map. Top-level options are not inherited by entries in `projects`,
// so it had no effect, and injecting it into the projects would break them:
// the UI SDK moduleNameMapper entries resolve into `.everest/ui-sdks/`, and
// modulePathIgnorePatterns hides those paths from the module loader.
// The haste map is scoped via `roots` in config.uicontroller.js instead.
module.exports = {
  ...config,
  rootDir: '.',
};
