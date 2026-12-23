import type { ConstantPool } from '../classfile/constantPool';
import { asText } from './textMethods';
import type { Value } from './values';

export interface Bootstrap {
  handle: number;
  arguments: number[];
}

const factory = 'java/lang/invoke/StringConcatFactory';

export function readRecipe(pool: ConstantPool, bootstrap: Bootstrap | undefined): Recipe | null {
  if (!bootstrap) return null;
  const handle = pool.at(bootstrap.handle);
  if (handle?.tag !== 'MethodHandle') return null;
  const { owner, name } = pool.member(handle.reference) ?? {};
  if (owner !== factory) return null;
  const [first, ...constants] = bootstrap.arguments;
  // makeConcat has no recipe and just joins the arguments
  if (name !== 'makeConcatWithConstants' || first === undefined)
    return { text: null, constants: [] };
  const recipe = pool.at(first);
  if (recipe?.tag !== 'String') return null;
  return {
    text: pool.utf8(recipe.value),
    constants: constants.map((index) => {
      const constant = pool.at(index);
      if (constant?.tag === 'String') return pool.utf8(constant.value);
      return constant?.tag === 'Integer' ? String(constant.value) : null;
    }),
  };
}

export interface Recipe {
  text: string | null;
  constants: (string | null)[];
}

/**
 * \u0001 is the next argument, \u0002 the next constant
 * https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/invoke/StringConcatFactory.html
 */
export function concatenate(recipe: Recipe, args: Value[], types: string[]): string | null {
  let arg = 0;
  let constant = 0;
  let joined = '';
  for (const char of recipe.text ?? '\u0001'.repeat(args.length)) {
    let piece: string | null | undefined = char;
    if (char === '\u0001') {
      piece = asText(args[arg], types[arg] ?? '');
      arg += 1;
    } else if (char === '\u0002') {
      piece = recipe.constants[constant];
      constant += 1;
    }
    if (piece === null || piece === undefined || joined.length + piece.length > maxText)
      return null;
    joined += piece;
  }
  return joined;
}

const maxText = 100_000;
