/** "1 version", "3 versions", "the 2 hub versions" style counts for dialogs. */
export function versionsText(n: number, noun: string) {
  return `${n === 1 ? 'its' : `the ${n}`} ${noun}${n === 1 ? '' : 's'}`;
}
