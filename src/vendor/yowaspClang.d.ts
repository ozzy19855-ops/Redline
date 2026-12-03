// Types for the vendored @yowasp/clang bundle (see scripts/vendor-clang.mjs).
type Tree = { [name: string]: Tree | string | Uint8Array };
interface RunOptions {
  stdout?: ((bytes: Uint8Array | null) => void) | null;
  stderr?: ((bytes: Uint8Array | null) => void) | null;
  decodeASCII?: boolean;
  fetchProgress?: (event: { totalLength: number; doneLength: number }) => void;
}
type Command = (args?: string[] | null, files?: Tree, options?: RunOptions) => Promise<Tree> | Tree | undefined;
export const runLLVM: Command;
export const runClang: Command;
export const version: string;
