import fg from 'fast-glob';
import { join } from 'node:path';
import pMap from 'p-map';
import { getConfig } from './config.js';
import { getControllerFunctions } from './getControllerFunctions.js';
import { Project, } from 'ts-morph';



let project: Project;
function getProject() {
  if (project) {
    return project;
  }

  const tsConfigFilePath = join(process.cwd(), 'tsconfig.json')
  project = new Project({ tsConfigFilePath });
  const config = project.getCompilerOptions();
  if (!config.strict && !config.strictNullChecks) {
    throw new Error('tsconfig.json must have strict or strictNullChecks enabled.')
  }

  return project;
}

export async function generateMeta(changedFile?: string) {
  const project = getProject()

  if (changedFile) {
    const existing = project.getSourceFiles().find(x => x.getFilePath().endsWith(changedFile));
    if (existing) {
      const absolutePath = existing.getFilePath()
      project.removeSourceFile(existing);
      project.addSourceFileAtPath(absolutePath)
    }
  }

  const config = await getConfig();
  // fast-glob returns files in a varying order. The type checker numbers string literal types in
  // the order it meets them, and mapped types (Partial, Omit, ...) list their keys in that order,
  // so an unsorted list makes the generated schemas and SDK differ between runs.
  const controllers = (
    await fg(join(config.entry, '/**/*[cC]ontroller.ts'), {
      absolute: true,
      markDirectories: true,
    })
  ).sort();

  const results = await pMap(
    controllers,
    async (file) => {
      try {
        const definitions = await getControllerFunctions(file, project);

        return definitions;
      } catch (err: any) {
        err.message = `Error in file ${file}: ${err.message}`
        throw err;
      }
    },
    { concurrency: 2 },
  );

  const functions = [] as any;
  results.forEach((x) => {
    Object.keys(x.functions).forEach((method) =>
      functions.push({
        className: x.className,
        functionName: method,
        params: x.functions[method].params,
        returnType: x.functions[method].returnType,
        returnSchema: x.functions[method].returnSchema,
      }),
    );
  });

  return JSON.stringify(functions, null, 2);
}
