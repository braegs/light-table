export function tip(name: string, hint: string, shortcut = ''): string {
  return `${name}|${hint}|${shortcut}`
}
