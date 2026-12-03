export type CliOptions =
  | { mode: 'demo' | 'stdin'; open: boolean }
  | { mode: 'tail'; filePath: string; open: boolean }

export const cliUsage = 'Usage: argus (--demo | --stdin | --tail <path>) [--no-open]'

export function parseCliArgs(args: string[]): CliOptions {
  let mode: CliOptions['mode'] | undefined
  let filePath: string | undefined
  let open = true

  const selectMode = (next: CliOptions['mode']) => {
    if (mode && mode !== next) throw new Error('Choose only one input mode')
    mode = next
  }

  for (let index = 0; index < args.length; index++) {
    const argument = args[index]
    if (argument === '--demo' || argument === '--stdin') {
      selectMode(argument === '--demo' ? 'demo' : 'stdin')
    } else if (argument === '--tail') {
      selectMode('tail')
      filePath = args[++index]
      if (!filePath || filePath.startsWith('--')) throw new Error('--tail requires a file path')
    } else if (argument.startsWith('--tail=')) {
      selectMode('tail')
      filePath = argument.slice('--tail='.length)
      if (!filePath) throw new Error('--tail requires a file path')
    } else if (argument === '--no-open') {
      open = false
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }

  if (mode === 'tail' && filePath) return { mode, filePath, open }
  if (mode === 'demo' || mode === 'stdin') return { mode, open }
  throw new Error('Choose an input mode')
}
