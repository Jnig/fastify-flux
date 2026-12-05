import { generateApi } from 'swagger-typescript-api';
import { log } from '../log.js';

function normalizeNullableTypeArrays(schema: any) {
  if (!schema || typeof schema !== 'object') {
    return;
  }

  if (Array.isArray(schema.type) && schema.type.includes('null')) {
    const nonNullTypes = schema.type.filter((t: any) => t !== 'null');
    if (nonNullTypes.length === 1) {
      schema.type = nonNullTypes[0];
      schema.nullable = true;
    }
  }

  if (schema.properties && typeof schema.properties === 'object') {
    Object.values(schema.properties).forEach(normalizeNullableTypeArrays);
  }

  if (schema.items) {
    if (Array.isArray(schema.items)) {
      schema.items.forEach(normalizeNullableTypeArrays);
    } else {
      normalizeNullableTypeArrays(schema.items);
    }
  }

  for (const key of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(schema[key])) {
      schema[key].forEach(normalizeNullableTypeArrays);
    }
  }
}

export async function generateSdk(sdk: Parameters<typeof generateApi>[0]) {
  const logFunction = console.log;

  let warning = [''] as string[];
  let error = [''] as string[];
  console.log = () => {};
  console.warn = (...message) => {
    warning.push(message.join(' '));
  };
  console.error = (...message) => {
    error.push(message.join(' '));
  };

  const userOnPreParseSchema = sdk.hooks?.onPreParseSchema;
  const sdkWithHooks: Parameters<typeof generateApi>[0] = {
    ...sdk,
    hooks: {
      ...sdk.hooks,
      onPreParseSchema(originalSchema, typeName, schemaType) {
        normalizeNullableTypeArrays(originalSchema);
        return userOnPreParseSchema?.(originalSchema, typeName, schemaType);
      },
    },
  };

  try {
    await generateApi(sdkWithHooks);
  } catch (err: any) {
    console.error(err.message);
  }

  console.log = logFunction;

  if (warning.length > 1) {
    log({
      component: 'cli',
      warning: 'SDK warning',
      details: warning.join('\n'),
    });
  }

  if (error.length > 1) {
    log({ component: 'cli', error: 'SDK error', details: error.join('\n') });
  } else {
    log({
      component: 'cli',
      success: 'SDK written to',
      details: sdk.output as string,
    });
  }
}
